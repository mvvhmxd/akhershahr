import GameCore
import GameNet
import XCTest
@testable import EndOfMonth

private actor FakeLines: FamilyLineProviding {
    private(set) var kinds: [FamilyLineKind] = []
    let reply: String?
    let delay: Duration

    init(reply: String?, delay: Duration = .zero) {
        self.reply = reply
        self.delay = delay
    }

    func line(kind: FamilyLineKind, language: String, context: FamilyLineContext) async -> String? {
        kinds.append(kind)
        try? await Task.sleep(for: delay)
        return reply
    }
}

@MainActor
final class LinkAndLineTests: XCTestCase {
    func testLinksAndPastedText() {
        let site = "https://a5er-elshahr.up.railway.app/"
        XCTAssertEqual(GameLink(url: URL(string: site + "?seed=42")!), .seed(42))
        XCTAssertEqual(GameLink(url: URL(string: site + "?room=kqrt")!), .room("KQRT"))
        XCTAssertEqual(GameLink(url: URL(string: "akhershahr://seed/7")!), .seed(7))
        XCTAssertEqual(GameLink(url: URL(string: "akhershahr://room/abcd")!), .room("ABCD"))
        XCTAssertNil(GameLink(url: URL(string: "https://example.com/?seed=42")!))
        XCTAssertNil(GameLink(url: URL(string: "akhershahr://room/AB1")!))
        XCTAssertEqual(GameLink(text: " 42 "), .seed(42))
        XCTAssertEqual(GameLink(text: "٤٢"), .seed(42))
        XCTAssertEqual(GameLink(text: "العب دي \(site)?seed=9"), .seed(9))
        XCTAssertNil(GameLink(text: "hello"))
        XCTAssertNil(GameLink(text: "0"))
    }

    func testALinkAsksBeforeReplacingAMonthInProgress() async throws {
        let model = await Support.model()
        model.open(.seed(5))
        XCTAssertEqual(model.run?.seed, 5, "nothing to lose")
        model.open(.seed(6))
        XCTAssertEqual(model.run?.seed, 5)
        XCTAssertEqual(model.pendingLink, .seed(6))
        model.pendingLink = nil
        model.open(.seed(5))
        XCTAssertNil(model.pendingLink, "the same month just carries on")
        model.open(.seed(6))
        model.follow(.seed(6))
        XCTAssertEqual(model.run?.seed, 6)
    }

    func testARoomLinkOpensTheNameScreenAndKeepsTheSoloMonth() async throws {
        let model = await Support.model()
        model.start(seed: 5)
        let run = model.save.run
        model.open(.room("KQRT"))
        guard case .join(let page) = model.page else { return XCTFail("expected the join screen") }
        XCTAssertEqual(page.code, "KQRT")
        XCTAssertEqual(model.save.run, run)
    }

    func testALinkThatArrivesBeforeContentIsKept() async throws {
        let model = GameModel(store: SaveStore(url: Support.saveURL()), sound: SilentSound(),
                              loadLibrary: { try GameLibrary.load(bundle: Support.resources) }, tapGuard: .zero)
        model.open(.seed(12))
        await model.start()
        XCTAssertEqual(model.run?.seed, 12)
    }

    func testSharedMonthEntry() async throws {
        let model = await Support.model()
        model.openShared()
        model.submitShared("nonsense")
        guard model.page.name == "shared" else { return XCTFail("stays") }
        XCTAssertTrue(model.sharedError)
        model.submitShared("31")
        XCTAssertEqual(model.run?.seed, 31)
    }

    private func evening(_ lines: FakeLines) async -> GameModel {
        let model = await Support.model()
        model.lineSource = lines
        model.start(seed: 8)
        Support.play(model, choice: 0) { $0.name == "evening" }
        return model
    }

    func testScriptedLineShowsAtOnceAndTheLiveOneReplacesIt() async throws {
        let lines = FakeLines(reply: "live!", delay: .milliseconds(100))
        let model = await evening(lines)
        guard case .evening(let first) = model.page else { return XCTFail("no evening") }
        XCTAssertFalse(first.line.ai)
        XCTAssertFalse(first.line.text.isEmpty)
        let id = model.pageID
        try await Task.sleep(for: .milliseconds(400))
        guard case .evening(let later) = model.page else { return XCTFail("no evening") }
        XCTAssertEqual(later.line.text, "live!")
        XCTAssertTrue(later.line.ai)
        XCTAssertEqual(model.pageID, id, "same screen, only the words change")
    }

    func testRepliesForAnOlderMonthAreDroppedAndTheSwitchTurnsThemOff() async throws {
        let lines = FakeLines(reply: "old", delay: .milliseconds(200))
        let model = await evening(lines)
        model.start(seed: 9)
        try await Task.sleep(for: .milliseconds(500))
        XCTAssertTrue(model.lines.values.isEmpty || !model.asked.isEmpty)
        XCTAssertFalse(model.lines.keys.contains { $0.hasPrefix("evening:8:") })

        let quiet = FakeLines(reply: "x")
        let off = await Support.model()
        off.lineSource = quiet
        off.toggleLiveLines()
        off.start(seed: 8)
        Support.play(off, choice: 0) { $0.name == "ending" }
        try await Task.sleep(for: .milliseconds(100))
        let kinds = await quiet.kinds
        XCTAssertTrue(kinds.isEmpty)
    }

    func testEveryKindIsAskedOverAMonthAndAFailureKeepsTheScript() async throws {
        let lines = FakeLines(reply: nil)
        let model = await Support.model()
        model.lineSource = lines
        model.start(seed: 8)
        Support.play(model, choice: 0) { $0.name == "ending" }
        try await Task.sleep(for: .milliseconds(200))
        let kinds = Set(await lines.kinds)
        XCTAssertEqual(kinds, [.reaction, .evening, .ticker, .moment, .letter])
        guard case .ending(let page) = model.page else { return XCTFail("no ending") }
        XCTAssertFalse(page.letter.ai)
        XCTAssertFalse(page.letter.text.isEmpty)
    }
}
