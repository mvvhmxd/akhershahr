import CoreGraphics
import Foundation
import QuartzCore
import Testing
@testable import GameStage

/// Prints what every view costs, with the optimisations off and on. These are Mac numbers.
/// Run with STAGE_COSTS=1; it is skipped otherwise.
@MainActor @Suite struct CostTests {
    private struct Row { var build = 0.0, firstFrame = 0.0; var cost: StageCost }

    private func measure(_ id: String, _ options: StageOptions, _ offscreen: Offscreen) async throws -> (Row, StageScene) {
        // A fresh builder each time: a cold load, as after a launch or a memory warning.
        let builder = SceneBuilder(options: options)
        let start = CACurrentMediaTime()
        let stage = if id == StageScene.apartmentID {
            await builder.apartment(day: 12, meterLow: false, time: .morning).value
        } else {
            try await builder.situation(id, who: nil).value
        }
        let built = CACurrentMediaTime()
        _ = offscreen.image(stage, size: CGSize(width: 390, height: 844), insets: StageInsets(top: 150, bottom: 430))
        let shown = CACurrentMediaTime()
        return (Row(build: (built - start) * 1000, firstFrame: (shown - built) * 1000, cost: StageCost(stage)), stage)
    }

    @Test(.enabled(if: ProcessInfo.processInfo.environment["STAGE_COSTS"] != nil)) func report() async throws {
        let offscreen = try #require(Offscreen())
        let ids = [StageScene.apartmentID] + StageContent.table!.scenes.keys.sorted()
        func mb(_ bytes: Int) -> String { String(format: "%.1f", Double(bytes) / 1_048_576) }
        var lines = ["Mac numbers (not iPhone). before -> after: build ms | first frame ms | draw calls (incl. shadow pass) | triangles | texture MB"]
        for id in ids {
            let (a, _) = try await measure(id, .unoptimised, offscreen)
            let (b, _) = try await measure(id, .standard, offscreen)
            lines.append(String(format: "%@: %.0f -> %.0f | %.0f -> %.0f | %d -> %d | %d -> %d | %@ -> %@", id as NSString,
                                a.build, b.build, a.firstFrame, b.firstFrame, a.cost.drawCalls, b.cost.drawCalls,
                                a.cost.triangles, b.cost.triangles, mb(a.cost.textureBytes) as NSString, mb(b.cost.textureBytes) as NSString))
        }
        // Worst case held at once: the apartment and two scenes, from one builder.
        for options in [StageOptions.unoptimised, .standard] {
            let builder = SceneBuilder(options: options)
            var textures = StageCost(await builder.apartment(day: 12, meterLow: false, time: .morning).value).textures
            for id in ["microbus", "repair_shop"] {
                textures.merge(StageCost(try await builder.situation(id, who: nil).value).textures) { a, _ in a }
            }
            lines.append("apartment + microbus + repair_shop resident textures (\(options.share ? "after" : "before")): \(mb(textures.values.reduce(0, +))) MB")
        }
        // The building did not exist before optimising, so only full-size against reduced textures differ.
        for options in [StageOptions.unoptimised, StageOptions.building] {
            let start = CACurrentMediaTime()
            let stage = await SceneBuilder(options: options).building().value
            let built = CACurrentMediaTime()
            stage.apply((1...8).map { BuildingFloor(floor: $0, isLit: true, name: "Family \($0)") })
            stage.freeze()
            _ = offscreen.image(stage, size: CGSize(width: 1920, height: 1080), insets: StageInsets(trailing: 720))
            let shown = CACurrentMediaTime()
            let tick = CACurrentMediaTime()
            for _ in 0..<60 { stage.advance(1 / 30) }
            let perTick = (CACurrentMediaTime() - tick) * 1000 / 60
            let cost = StageCost(stage)
            lines.append(String(format: "building (%@ textures): build %.0f ms | first frame %.0f ms | %d draw calls | %d triangles | %@ MB | %.2f ms CPU per tick",
                                (options.maxTexture == nil ? "full" : "reduced") as NSString, (built - start) * 1000, (shown - built) * 1000,
                                cost.drawCalls, cost.triangles, mb(cost.textureBytes) as NSString, perTick))
        }
        // The two looks, frame by frame: how long a frame takes to move on and draw.
        lines.append("Mac numbers. reduced / high: draw calls (incl. shadow pass) | triangles | texture MB | ms per frame (advance + offscreen draw, 390x844)")
        var reduced = StageOptions.standard
        reduced.high = false
        for id in ids {
            var parts: [(StageCost, Double)] = []
            for options in [reduced, .standard] {
                let (row, stage) = try await measure(id, options, offscreen)
                let start = CACurrentMediaTime()
                for _ in 0..<20 {
                    stage.advance(1 / 30)
                    _ = offscreen.image(stage, size: CGSize(width: 390, height: 844), insets: StageInsets(top: 150, bottom: 430))
                }
                parts.append((row.cost, (CACurrentMediaTime() - start) * 1000 / 20))
            }
            lines.append(String(format: "%@: %d / %d | %d / %d | %@ / %@ | %.1f / %.1f", id as NSString,
                                parts[0].0.drawCalls, parts[1].0.drawCalls, parts[0].0.triangles, parts[1].0.triangles,
                                mb(parts[0].0.textureBytes) as NSString, mb(parts[1].0.textureBytes) as NSString, parts[0].1, parts[1].1))
        }
        print(lines.joined(separator: "\n"))
        try lines.joined(separator: "\n").write(to: shotDirectory.appendingPathComponent("costs.txt"), atomically: true, encoding: .utf8)
    }
}
