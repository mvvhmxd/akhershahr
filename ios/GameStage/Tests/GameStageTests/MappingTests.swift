import CoreGraphics
import simd
import Testing
@testable import GameStage

@Suite struct MappingTests {
    let table = StageContent.table!

    static let icons: [String: String] = [
        "microbus": "microbus", "fuel": "microbus", "food": "market", "ration": "bread_line", "pill": "clinic",
        "fever": "clinic", "heart": "clinic", "school": "school", "book": "school", "notebook": "school",
        "meter": "bills", "bolt": "bills", "gas": "gas_cart", "water": "bills", "wifi": "bills", "briefcase": "office",
        "coin": "stairwell", "phone": "kiosk", "people": "ahwa", "shirt": "clothes", "shoe": "clothes",
        "house": "stairwell", "clock": "office", "wedding": "wedding", "cake": "wedding", "washer": "repair_shop",
        "tv": "repair_shop", "ball": "street_football", "boat": "nile_felucca",
    ]
    static let cards: [String: String] = [
        "D07": "apartment", "D31": "microbus", "D37": "apartment", "Z_MORALE": "apartment", "D45": "ahwa",
        "D27": "apartment", "D28": "stairwell", "S15": "stairwell", "D26": "kiosk", "D35": "apartment", "D36": "kiosk",
        "D39": "repair_shop", "D41": "apartment", "D40": "apartment", "S18": "apartment", "S19": "apartment",
        "S05": "market", "D42": "apartment", "S40H": "apartment", "S40P": "apartment", "D44": "apartment",
    ]

    @Test func tableIsComplete() {
        #expect(table.scenes.count == 16)
        #expect(table.problems().isEmpty)
        #expect(table.icons == Self.icons)
        #expect(table.cards == Self.cards)
    }

    @Test(arguments: icons.sorted { $0.key < $1.key }) func icon(entry: (key: String, value: String)) {
        #expect(table.sceneID(icon: entry.key, cardID: nil) == entry.value)
        #expect(table.sceneID(icon: entry.key, cardID: "no-such-card") == entry.value)
    }

    @Test(arguments: cards.sorted { $0.key < $1.key }) func cardOverride(entry: (key: String, value: String)) {
        let expected = entry.value == "apartment" ? nil : entry.value
        #expect(table.sceneID(icon: "boat", cardID: entry.key) == expected)
        #expect(table.sceneID(icon: nil, cardID: entry.key) == expected)
    }

    @Test func unknownIsHome() {
        #expect(table.sceneID(icon: nil, cardID: nil) == nil)
        #expect(table.sceneID(icon: "unicorn", cardID: nil) == nil)
    }

    @Test func actorFollowsTheCard() {
        #expect(SceneBuilder.actorName("teta", default: "hanan") == "teta")
        #expect(SceneBuilder.actorName("family", default: "hanan") == "hanan")
        #expect(SceneBuilder.actorName(nil, default: "hanan") == "hanan")
    }

    @Test func insetsLeaveTheFreeArea() {
        var insets = StageInsets(top: 150, bottom: 430)
        #expect(insets.freeRect(in: CGSize(width: 390, height: 844)) == CGRect(x: 0, y: 150, width: 390, height: 264))
        insets = StageInsets(trailing: 400)
        #expect(insets.freeRect(in: CGSize(width: 844, height: 390)) == CGRect(x: 0, y: 0, width: 444, height: 390))
        insets.rightToLeft = true
        #expect(insets.freeRect(in: CGSize(width: 844, height: 390)) == CGRect(x: 400, y: 0, width: 444, height: 390))
    }

    @Test func signsStayInViewWhenTheFloorAllows() {
        let size = CGSize(width: 1366, height: 1024)
        let free = StageInsets(top: 90, trailing: 440).freeRect(in: size)
        var framing = Framing(target: SIMD3(0.2, 1.25, -1.4), from: SIMD3(0.9, 2.5, 5.6), fit: SIMD2(6.2, 3), fitTall: 4.5, maxDistance: 13, minDistance: 3.5)
        func signY() -> CGFloat {
            let solved = framing.solve(size: size, free: free, time: 0)
            let clip = solved.projection * solved.camera.inverse * SIMD4(0, 4.1, -3.17, 1)
            return CGFloat((1 - clip.y / clip.w) / 2) * size.height
        }
        let before = signY()
        framing.headline = 4.1
        #expect(signY() >= before)
        #expect(signY() > free.minY)
    }

    /// The point the camera looks at must land in the middle of the free area, whatever the shape.
    @Test(arguments: [(390, 844, 150, 430, 0), (844, 390, 0, 0, 400), (1024, 1366, 120, 560, 0), (1366, 1024, 80, 0, 440), (1920, 1080, 0, 0, 0), (320, 1024, 100, 400, 0)])
    func targetIsCentredInFreeArea(shape: (Int, Int, Int, Int, Int)) {
        let size = CGSize(width: shape.0, height: shape.1)
        let free = StageInsets(top: CGFloat(shape.2), bottom: CGFloat(shape.3), trailing: CGFloat(shape.4)).freeRect(in: size)
        let framing = Framing(target: SIMD3(-0.35, 0.92, -0.45), from: SIMD3(1.85, 2.2, 5.4), fit: SIMD2(5.4, 2.3), fitTall: 4.7, maxDistance: 10.5, minDistance: 3.5)
        let solved = framing.solve(size: size, free: free, time: 0)
        let clip = solved.projection * solved.camera.inverse * SIMD4(framing.target, 1)
        let x = CGFloat((clip.x / clip.w + 1) / 2) * size.width
        let y = CGFloat((1 - clip.y / clip.w) / 2) * size.height
        #expect(abs(x - free.midX) < 0.5)
        #expect(abs(y - free.midY) < 0.5)
    }
}
