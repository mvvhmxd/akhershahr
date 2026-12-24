import GameCore
import XCTest
@testable import EndOfMonth

@MainActor
final class MonthTests: XCTestCase {
    func testFullMonthsThroughEveryScreen() async throws {
        var seen: Set<String> = []
        var kinds: Set<String> = []
        for (index, seed) in [1, 7, 42, 1234, 5150, 90001].enumerated() {
            let model = await Support.model()
            model.start(seed: seed)
            var finished = false
            for _ in 0..<600 {
                seen.insert(model.page.name)
                XCTAssertEqual(model.page.name, String(describing: model.screen), "seed \(seed)")
                switch model.page {
                case .card(let page):
                    kinds.insert(page.kind)
                    XCTAssertFalse(page.title.contains("{"), page.title)
                    XCTAssertFalse(page.text.contains("{"), page.text)
                    XCTAssertFalse(page.options.isEmpty)
                    XCTAssertTrue(page.options.contains(where: \.enabled), "stuck on \(page.cardID)")
                    for option in page.options { XCTAssertFalse(option.label.contains("{"), option.label) }
                    XCTAssertEqual(model.stage.cardID == nil, model.run?.current == nil)
                    XCTAssertNotNil(model.hud)
                case .ending(let page):
                    finished = true
                    XCTAssertNil(model.hud)
                    XCTAssertFalse(page.letter.text.isEmpty)
                    XCTAssertFalse(page.letter.text.contains("{"), page.letter.text)
                    XCTAssertEqual(page.facts.count, 4)
                    XCTAssertFalse(page.scoreRows.isEmpty)
                    XCTAssertEqual(model.run?.phase, .ended)
                default:
                    break
                }
                if finished { break }
                Support.step(model, choice: index)
            }
            XCTAssertTrue(finished, "seed \(seed) never reached the ending")
            XCTAssertNotNil(model.save.best)
        }
        XCTAssertEqual(seen, ["morning", "card", "note", "evening", "ending"])
        XCTAssertTrue(kinds.contains("decision"))
    }

    func testBorrowingIsReachableAndReturnsToTheCard() async throws {
        for seed in 1...60 {
            let model = await Support.model()
            model.start(seed: seed)
            for _ in 0..<600 {
                if case .card(let page) = model.page,
                   let dear = page.options.first(where: { $0.needsBorrow && $0.enabled && $0.id != "__end" }) {
                    model.pick(dear.id)
                    guard case .card(let borrow) = model.page else { return XCTFail("no borrow card") }
                    XCTAssertEqual(borrow.kind, "borrow")
                    XCTAssertNotNil(model.run?.pending)
                    return
                }
                if case .ending = model.page { break }
                // The dearest choices run the wallet down.
                if case .card(let page) = model.page,
                   let option = page.options.last(where: { $0.enabled && $0.money?.kind == .cost }) {
                    model.pick(option.id)
                } else {
                    Support.step(model, choice: 0)
                }
            }
        }
        XCTFail("no seed needed to borrow")
    }

    func testSaveAndResumeInEveryPhase() async throws {
        for target in ["morning", "card", "note", "evening", "ending"] {
            let url = Support.saveURL()
            let first = await Support.model(url: url)
            first.start(seed: 42)
            // A few days in, then stop on the wanted screen.
            XCTAssertTrue(Support.play(first, choice: 1) { $0.name == target && (target == "ending" || (first.run?.day ?? 0) >= 3) }, target)
            await first.store.flush()

            let second = await Support.model(url: url)
            XCTAssertEqual(second.run, first.run, target)
            guard case .title(let title) = second.page else { return XCTFail("launches on the title") }
            XCTAssertEqual(title.continueDay != nil, target != "ending")
            second.continueMonth()
            if target == "note" {
                // As on the web, the result note is not kept: the next card or the evening comes up.
                XCTAssertTrue(["card", "evening", "ending"].contains(second.page.name), second.page.name)
            } else {
                XCTAssertEqual(second.page.name, target)
            }
            if target == "card" {
                XCTAssertEqual(second.run?.current, first.run?.current)
            }
        }
    }

    func testEveryChoiceIsSavedAsSoonAsItIsMade() async throws {
        let url = Support.saveURL()
        let model = await Support.model(url: url)
        model.start(seed: 9)
        for _ in 0..<40 {
            Support.step(model, choice: 2)
            await model.store.flush()
            XCTAssertEqual(SaveStore(url: url).load(), model.save)
        }
    }

    func testAnOlderSaveNeverReplacesANewerOne() async throws {
        let url = Support.saveURL()
        let writer = SaveWriter(url: url)
        var newer = SaveData()
        newer.played = 2
        var older = SaveData()
        older.played = 1
        await writer.write(newer, sequence: 2)
        await writer.write(older, sequence: 1)
        XCTAssertEqual(SaveStore(url: url).load().played, 2)
    }

    func testCorruptSavesFallBackToAFreshStart() async throws {
        let cases = [
            "", "not json", "[1,2,3]", "{\"v\":1,\"run\":{\"v\":1", "{\"run\":5,\"lang\":7}",
            "{\"lang\":\"en\",\"muted\":true,\"run\":{\"v\":1,\"seed\":\"x\"}}",
        ]
        for text in cases {
            let url = Support.saveURL()
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try Data(text.utf8).write(to: url)
            let model = await Support.model(url: url)
            XCTAssertNil(model.run, text)
            XCTAssertEqual(model.page.name, "title", text)
        }
        let url = Support.saveURL()
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("{\"lang\":\"en\",\"muted\":true,\"run\":{}}".utf8).write(to: url)
        let model = await Support.model(url: url)
        XCTAssertEqual(model.lang, .en, "settings survive a bad run")
        XCTAssertTrue(model.muted)
    }

    func testSavedRunWithUnknownCardsIsDropped() async throws {
        let url = Support.saveURL()
        let first = await Support.model(url: url)
        first.start(seed: 3)
        first.save.run?.queue = ["NOPE"]
        first.store.save(first.save)
        await first.store.flush()
        let second = await Support.model(url: url)
        XCTAssertNil(second.run)
        XCTAssertEqual(second.page.name, "title")
    }

    func testAnEngineErrorNeverLosesTheSave() async throws {
        let url = Support.saveURL()
        let model = await Support.model(url: url)
        model.start(seed: 3)
        model.save.run?.queue = ["NOPE"]
        let damaged = model.save.run
        model.startDay()
        for _ in 0..<5 where model.page.name != "title" { Support.step(model, choice: 0) }
        XCTAssertEqual(model.page.name, "title")
        XCTAssertNotNil(model.run, "kept, not dropped")
        XCTAssertEqual(model.run?.seed, damaged?.seed)
        await model.store.flush()
        XCTAssertNotNil(SaveStore(url: url).load().run)
    }

    func testDoubleTapCannotChooseTwice() async throws {
        let model = GameModel(store: SaveStore(url: Support.saveURL()), sound: SilentSound(),
                              loadLibrary: { try GameLibrary.load(bundle: Support.resources) }, tapGuard: .seconds(60))
        await model.start()
        model.start(seed: 5)
        let day = model.run
        model.startDay()
        XCTAssertEqual(model.run, day, "a tap right after the screen changed is ignored")
    }

    func testFirstCardTeachesTheArrowsOnce() async throws {
        let model = await Support.model()
        model.start(seed: 11)
        model.startDay()
        guard case .card(let first) = model.page else { return XCTFail("expected a card") }
        XCTAssertTrue(first.showHint)
        model.dismissHint()
        guard case .card(let same) = model.page else { return XCTFail("expected a card") }
        XCTAssertFalse(same.showHint)
        XCTAssertTrue(model.save.seenHint)
    }

    func testLanguageSwitchKeepsTheScreen() async throws {
        let url = Support.saveURL()
        let model = await Support.model(url: url)
        XCTAssertEqual(model.lang, .ar, "Arabic by default")
        model.start(seed: 21)
        model.startDay()
        guard case .card(let arabic) = model.page else { return XCTFail("expected a card") }
        model.toggleLanguage()
        guard case .card(let english) = model.page else { return XCTFail("expected a card") }
        XCTAssertEqual(english.cardID, arabic.cardID)
        XCTAssertNotEqual(english.title, arabic.title)
        XCTAssertTrue(arabic.day.contains { "٠١٢٣٤٥٦٧٨٩".contains($0) })
        XCTAssertFalse(english.day.contains { "٠١٢٣٤٥٦٧٨٩".contains($0) })
        await model.store.flush()
        XCTAssertEqual(SaveStore(url: url).load().lang, .en)
    }
}
