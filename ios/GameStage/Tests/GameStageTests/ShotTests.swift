import CoreGraphics
import Foundation
import ImageIO
import QuartzCore
import Testing
import UniformTypeIdentifiers
@testable import GameStage

let shotDirectory: URL = {
    let url = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("stage-shots")
    try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
    return url
}()

func writePNG(_ image: CGImage, _ name: String) {
    let url = shotDirectory.appendingPathComponent("\(name).png")
    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else { return }
    CGImageDestinationAddImage(dest, image, nil)
    CGImageDestinationFinalize(dest)
}

/// Share of pixels that differ noticeably from the top-left one; near zero means nothing was drawn.
func coverage(_ image: CGImage) -> Double {
    let w = 64, h = 64
    var bytes = [UInt8](repeating: 0, count: w * h * 4)
    let context = CGContext(data: &bytes, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                            space: sRGBSpace, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    let different = stride(from: 0, to: bytes.count, by: 4).filter { i in (0..<3).contains { abs(Int(bytes[i + $0]) - Int(bytes[$0])) > 12 } }
    return Double(different.count) / Double(w * h)
}

private let shapes: [(suffix: String, size: CGSize, insets: StageInsets)] = [
    ("", CGSize(width: 390, height: 844), StageInsets(top: 150, bottom: 430)),
    ("-landscape", CGSize(width: 844, height: 390), StageInsets(trailing: 400)),
    ("-pad-portrait", CGSize(width: 1024, height: 1366), StageInsets(top: 130, bottom: 540)),
    ("-pad-landscape", CGSize(width: 1366, height: 1024), StageInsets(top: 90, trailing: 440)),
    ("-pad-split", CGSize(width: 507, height: 1024), StageInsets(top: 130, bottom: 420)),
    ("-tv", CGSize(width: 1920, height: 1080), StageInsets(trailing: 720)),
]

@MainActor @Suite(.serialized) struct ShotTests {
    private func shoot(_ stage: StageScene, _ name: String, _ offscreen: Offscreen) throws {
        // Portrait phone for every scene; the other shapes too, unless only that one is wanted.
        let wide = ProcessInfo.processInfo.environment["STAGE_SHAPES"] != "phone"
        for shape in shapes.prefix(wide ? shapes.count : 1) {
            let image = try #require(offscreen.image(stage, size: shape.size, insets: shape.insets))
            writePNG(image, name + shape.suffix)
            #expect(coverage(image) > 0.15, "\(name)\(shape.suffix) looks empty")
        }
    }

    @Test func apartment() async throws {
        let offscreen = try #require(Offscreen())
        let builder = SceneBuilder()
        let stage = await builder.apartment(day: 12, meterLow: false, time: .morning).value
        #expect(stage.characters.count == 5)
        stage.apartment?.focus = "mahmoud"
        stage.advance(1)
        try shoot(stage, "00-apartment", offscreen)
        for c in stage.characters { c.play(Family.member(c.name)!.good) }
        for _ in 0..<20 { stage.advance(0.05) }
        #expect(stage.isBusy)
        try shoot(stage, "00-apartment-reaction", offscreen)
        for _ in 0..<600 { stage.advance(0.05) }
        #expect(!stage.isBusy)
    }

    @Test func everyScene() async throws {
        let offscreen = try #require(Offscreen())
        let builder = SceneBuilder()
        let ids = StageContent.table!.scenes.keys.sorted()
        #expect(ids.count == 16)
        for id in ids {
            let stage = try await builder.situation(id, who: nil).value
            #expect(stage.characters.count == 1, "\(id) has no actor")
            try shoot(stage, id, offscreen)
        }
    }

    @Test func unknownSceneThrows() async {
        await #expect(throws: (any Error).self) { _ = try await SceneBuilder().situation("nowhere", who: nil) }
    }
}

@MainActor @Suite(.serialized) struct BuildingShotTests {
    private static let names = ["أم كريم", "عيلة حسن", "Nadia", "الحاج سيد", "منى", "عبد الرحمن", "Omar", "بيت فاطمة"]

    private func floors(_ lit: [Int], winner: Int? = nil) -> [BuildingFloor] {
        (1...8).map { f in
            BuildingFloor(floor: f, isLit: lit.contains(f), name: lit.contains(f) ? Self.names[f - 1] : nil,
                          isWinner: f == winner, isOffline: f == 2)
        }
    }

    private func run(_ stage: BuildingScene, _ seconds: Float) {
        for _ in 0..<Int(seconds / 0.05) { stage.advance(0.05) }
    }

    @Test func buildingStates() async throws {
        let offscreen = try #require(Offscreen())
        let builder = SceneBuilder(options: .building)
        let screens: [(String, CGSize, StageInsets)] = [
            ("tv", CGSize(width: 1920, height: 1080), StageInsets(trailing: 720)),
            ("phone", CGSize(width: 390, height: 844), StageInsets(top: 150, bottom: 430)),
            ("landscape", CGSize(width: 844, height: 390), StageInsets(trailing: 400)),
            ("pad-portrait", CGSize(width: 1024, height: 1366), StageInsets(top: 130, bottom: 540)),
            ("pad-landscape", CGSize(width: 1366, height: 1024), StageInsets(top: 90, trailing: 440)),
        ]
        for (label, size, insets) in screens {
            func shoot(_ stage: BuildingScene, _ state: String) throws {
                let image = try #require(offscreen.image(stage, size: size, insets: insets))
                #expect(coverage(image) > 0.1)
                writePNG(image, "building-\(label)-\(state)")
            }
            let empty = await builder.building().value
            empty.apply(floors([]))
            try shoot(empty, "empty")
            // A family moves in: the camera visits the floor, then comes back.
            empty.apply(floors([3]))
            #expect(empty.isBusy)
            run(empty, 1.9)
            try shoot(empty, "move-in")
            run(empty, 4)
            #expect(!empty.isBusy)

            let three = await builder.building().value
            three.apply(floors([1, 2, 5]))
            run(three, 1)
            try shoot(three, "three")

            let full = await builder.building().value
            full.apply(floors(Array(1...8)))
            run(full, 1)
            try shoot(full, "full")
            full.apply(floors(Array(1...8), winner: 6))
            run(full, 2)
            try shoot(full, "winner-zoom")
            run(full, 6)
            #expect(!full.isBusy)
            try shoot(full, "winner")
        }
        // The phone lobby: no names, the player's own floor in the money colour.
        let lobby = await builder.building().value
        lobby.apply([BuildingFloor(floor: 2, isLit: true), BuildingFloor(floor: 4, isLit: true, isMine: true), BuildingFloor(floor: 7, isLit: true)])
        run(lobby, 2)
        writePNG(try #require(offscreen.image(lobby, size: CGSize(width: 390, height: 844), insets: StageInsets(top: 100, bottom: 300))), "building-lobby")
    }

    @Test func reduceMotionSettlesAtOnce() async {
        let stage = await SceneBuilder(options: .building).building().value
        stage.apply(floors([]))
        stage.apply(floors([1, 2, 3]))
        stage.freeze()
        #expect(!stage.isBusy)
    }

    @Test func oddFloorsAreIgnored() async {
        let stage = await SceneBuilder(options: .building).building().value
        stage.apply([BuildingFloor(floor: 0, isLit: true), BuildingFloor(floor: 9, isLit: true), BuildingFloor(floor: 3, isLit: false), BuildingFloor(floor: 3, isLit: true)])
        #expect(stage.data.keys.sorted() == [3])
    }
}

@MainActor @Suite struct MoodShotTests {
    @Test func theFlatThroughTheDay() async throws {
        let offscreen = try #require(Offscreen())
        let builder = SceneBuilder()
        for (label, time, low) in [("morning", StageTime.morning, false), ("day", .day, false), ("evening", .evening, false), ("low", .day, true)] {
            let stage = await builder.apartment(day: 12, meterLow: low, time: time).value
            for c in stage.characters { c.advance(0.8) }
            stage.effects?.advance(3)
            let image = try #require(offscreen.image(stage, size: CGSize(width: 390, height: 844), insets: StageInsets(top: 150, bottom: 430)))
            #expect(coverage(image) > 0.1)
            writePNG(image, "flat-\(label)")
        }
    }
}
