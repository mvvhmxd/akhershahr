import Foundation
import Testing
@testable import GameCore

// Port of tests/sim.test.ts and tests/balance.test.ts, plus checks for the Swift-only surface.

private let content = Content.shared
private func sortedJSON<T: Encodable>(_ v: T) throws -> Data {
    let e = JSONEncoder()
    e.outputFormatting = .sortedKeys
    return try e.encode(v)
}

// validateContent (src/sim/validate.ts) is a build-time validator and is not ported; this checks
// only that the cross-references the engine follows resolve.
@Test func contentReferencesResolve() throws {
    for card in content.decisions + content.events {
        for o in card.options {
            let effects = [o.effects, card.onShow] + (o.outcomes ?? []).map(\.effects)
            for x in effects.compactMap(\.self).flatMap({ $0.schedule ?? [] }) { #expect(hasCard(content, x.card)) }
            for (k, v) in o.effects?.plan ?? [:] {
                #expect(PlanKey(rawValue: k).map { content.config.plans[$0][v] != nil } == true)
            }
            if case .key(let key) = o.cost, !key.hasPrefix("debt:") { #expect(content.config.prices[key] != nil) }
        }
    }
}

@Test func contentMeetsTheMinimums() {
    let decisions = content.decisions.filter { $0.kind == .decision && $0.id.wholeMatch(of: /D\d+/) != nil }
    let events = content.events.filter { $0.id.wholeMatch(of: /S\d+/) != nil }
    #expect(decisions.count >= 40)
    #expect(events.count >= 15)
    #expect(content.endings.count >= 6)
    #expect(content.facts.count >= 3)
}

@Test func november2026Has22Workdays() {
    #expect((1...30).filter { isWorkday(content, $0) }.count == 22)
}

@Test func sameSeedAndChoicesReplayTheSameMonth() throws {
    let a = try playRun(content, 4821, .typical)
    let b = try playRun(content, 4821, .typical)
    #expect(try sortedJSON(a) == sortedJSON(b))
    let c = try playRun(content, 4822, .typical)
    #expect(c.log != a.log)
}

@Test func paysSalaryOnDay1AndShowsGuaranteedShocks() throws {
    for seed in [1, 2, 3, 77, 500] {
        let s = try playRun(content, seed, .careful)
        #expect(s.history[0].day == 1)
        for id in ["S01", "S02", "S03"] { #expect((s.seen[id] ?? 0) >= 1) }
        #expect((s.endReason == .month ? s.day : 30) == 30)
        #expect(s.ending != nil)
    }
}

@Test func survivesAJSONSaveRoundTripMidMonth() throws {
    var s = try createRun(content, 99)
    try startCards(content, &s)
    while s.current != nil {
        let view = try #require(try currentView(content, s))
        try choose(content, &s, view.options.first(where: \.affordable)!.id)
    }
    _ = try endDay(content, &s)
    var copy = try #require(loadRun(content, try JSONEncoder().encode(s)))
    #expect(copy == s)
    try nextDay(content, &s)
    try nextDay(content, &copy)
    #expect(try sortedJSON(copy) == sortedJSON(s))
}

@Test func fuelShockRaisesTransportThenFoodPrices() throws {
    let s = try playRun(content, 12, .careful)
    #expect(s.mult.transport > 1.16)
    #expect(s.mult.food > 1.05)
    let fresh = try createRun(content, 12)
    #expect(try price(content, fresh, "microbusLong") == 12)
}

@Test func statsStayInRangeAndAnEndingIsAlwaysPicked() throws {
    for bot in BOTS {
        for seed in 1...60 {
            let s = try playRun(content, seed, bot)
            for st in STATS { #expect(s.stats[st] >= 0 && s.stats[st] <= 100) }
            #expect(s.money >= 0)
            #expect(content.endings.contains { $0.id == s.ending })
            #expect(net(s).isFinite)
        }
    }
}

@Test func balanceTargets() throws {
    let runs = 400
    func nets(_ bot: BotName) throws -> [Double] { try (1...runs).map { net(try playRun(content, $0, bot)) }.sorted() }
    let careful = try nets(.careful)
    let median = careful[Int(jsRound(0.5 * Double(runs - 1)))]
    #expect(abs(median) <= 300)
    let typical = try nets(.typical)
    let inDebt = Double(typical.filter { $0 < 0 }.count) / Double(runs)
    #expect(inDebt >= 0.65)
    print("balance: careful median \(median), typical in debt \(inDebt)")
}

@Test func roundingGoesTowardPositiveInfinity() {
    #expect(jsRound(2.5) == 3)
    #expect(jsRound(-2.5) == -2)
    #expect(jsRound(-2.6) == -3)
    #expect(jsRound(0.49999999999999994) == 0)
}

@Test func invalidMovesThrow() throws {
    var s = try createRun(content, 1)
    #expect(throws: GameError.noCardToChoose) { try choose(content, &s, "x") }
    #expect(throws: GameError.cardsStillPending) { try endDay(content, &s) }
    try startCards(content, &s)
    let id = try #require(s.current)
    #expect(throws: GameError.optionNotAvailable(option: "nope", card: id)) { try choose(content, &s, "nope") }
    #expect(throws: GameError.unknownCard("nope")) { try cardById(content, "nope") }
    #expect(throws: GameError.unknownPrice("nope")) { try price(content, s, "nope") }
}

@Test func savesAreCheckedAndMigratedOnLoad() throws {
    let s = try playRun(content, 5, .careful)
    var object = try #require(try JSONSerialization.jsonObject(with: JSONEncoder().encode(s)) as? [String: Any])
    for key in ["profile", "styleByWeek", "adapt", "roomRun"] { object[key] = nil }
    let old = try JSONSerialization.data(withJSONObject: object)
    let loaded = try #require(loadRun(content, old))
    #expect(loaded.profile == emptyProfile())
    #expect(loaded.styleByWeek.isEmpty && loaded.adapt == content.config.adapt.enabled && !loaded.roomRun)

    var bad = s
    bad.queue = ["GONE"]
    #expect(!validRun(content, bad))
    #expect(loadRun(content, try JSONEncoder().encode(bad)) == nil)
    bad = s
    bad.v = 2
    #expect(!validRun(content, bad))
    #expect(loadRun(content, Data("{}".utf8)) == nil)
}
