import GameCore
import XCTest
@testable import EndOfMonth

/// Loading, the time the system grants in the background, and what the note screen puts on the stage.
@MainActor
final class LifecycleTests: XCTestCase {
    private final class Counter: @unchecked Sendable {
        private let lock = NSLock()
        private var count = 0
        var value: Int { lock.withLock { count } }
        func add() { lock.withLock { count += 1 } }
    }

    private final class FakeTime: BackgroundTimeProviding {
        var begun = 0
        var ended: [Int] = []
        var expire: (@MainActor @Sendable () -> Void)?
        func begin(expired: @escaping @MainActor @Sendable () -> Void) -> Int? {
            begun += 1
            expire = expired
            return begun
        }
        func end(_ token: Int) { ended.append(token) }
    }

    func testTwoStartsLoadOnce() async {
        let loads = Counter()
        let model = GameModel(store: SaveStore(url: Support.saveURL()), sound: SilentSound(), loadLibrary: {
            loads.add()
            Thread.sleep(forTimeInterval: 0.2)
            return try GameLibrary.load(bundle: Support.resources)
        }, tapGuard: .zero)
        async let first: Void = model.start()
        async let second: Void = model.start()
        _ = await (first, second)
        XCTAssertEqual(loads.value, 1)
        XCTAssertEqual(model.page.name, "title", "both callers return once it is loaded")
    }

    private func settle() async throws {
        try await Task.sleep(for: .milliseconds(300))
    }

    private func background(grace: Duration) async -> (GameModel, FakeTime) {
        let model = await Support.model()
        let time = FakeTime()
        model.backgroundTime = time
        model.reportGrace = grace
        // A room client makes the task wait out the grace; nothing is sent.
        model.openJoin("ABCD")
        model.room = RoomUI(code: "ABCD")
        return (model, time)
    }

    func testBackgroundTimeIsEndedOnceWhenTheWorkIsDone() async throws {
        let (model, time) = await background(grace: .milliseconds(50))
        model.scenePhaseChanged(.background)
        try await settle()
        XCTAssertEqual(time.ended, [1])
        time.expire?() // a late expiry has nothing left to end
        model.scenePhaseChanged(.active)
        try await settle()
        XCTAssertEqual(time.ended, [1])
    }

    func testComingBackDuringTheWaitEndsItOnce() async throws {
        let (model, time) = await background(grace: .seconds(3))
        model.scenePhaseChanged(.background)
        try await Task.sleep(for: .milliseconds(50))
        model.scenePhaseChanged(.active)
        XCTAssertEqual(time.ended, [1], "ended on return, not three seconds later")
        try await settle()
        XCTAssertEqual(time.ended, [1])
    }

    func testExpiryEndsItOnce() async throws {
        let (model, time) = await background(grace: .seconds(3))
        model.scenePhaseChanged(.background)
        time.expire?()
        XCTAssertEqual(time.ended, [1])
        try await settle()
        model.scenePhaseChanged(.active)
        XCTAssertEqual(time.ended, [1])
    }

    /// The reaction plays on the person whose card was just answered, on the note screen and straight on the next card.
    func testTheReactionStaysWithWhoeverTheChoiceWasAbout() async throws {
        let content = try GameLibrary.load(bundle: Support.resources).content
        var seen: Set<String> = []
        for seed in 1...60 where seen.count < 2 {
            let model = await Support.model()
            model.start(seed: seed)
            for _ in 0..<300 where model.page.name != "ending" {
                guard case .card = model.page, let current = model.run?.current else {
                    Support.step(model, choice: seed)
                    continue
                }
                let card = try cardById(content, current)
                let before = model.stage.reactionID
                Support.step(model, choice: seed)
                // A shock or good-news card reacts for itself, so only an ordinary next card shows the earlier reaction.
                guard model.stage.reactionID == before + 1, let next = model.run?.current,
                      let chosen = card.who, chosen != .family, card.kind != .borrow else { continue }
                let following = try cardById(content, next)
                guard following.who != chosen, ![.shock, .zero, .good, .borrow].contains(following.kind) else { continue }
                XCTAssertEqual(model.stage.reactionWho, chosen.rawValue)
                if model.page.name == "card" { XCTAssertEqual(model.stage.who, following.who?.rawValue) }
                seen.insert(model.page.name)
            }
        }
        XCTAssertEqual(seen, ["note", "card"])
    }

    func testTheSceneFollowsTheTimeOfDay() async {
        let model = await Support.model()
        model.start(seed: 8)
        XCTAssertEqual(model.stage.timeOfDay, .morning)
        Support.step(model, choice: 0)
        XCTAssertEqual(model.stage.timeOfDay, .day)
        Support.play(model, choice: 0) { $0.name == "evening" }
        XCTAssertEqual(model.stage.timeOfDay, .evening)
        Support.play(model, choice: 0) { $0.name == "ending" }
        XCTAssertEqual(model.stage.timeOfDay, .evening)
    }
}
