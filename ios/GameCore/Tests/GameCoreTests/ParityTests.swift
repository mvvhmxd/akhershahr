import Foundation
import Testing
@testable import GameCore

// Compares the Swift port with fixtures written by scripts/ios-fixtures.mjs from the original
// TypeScript. Integers, strings and booleans must match exactly; non-integers within 1e-9.

enum JSON: Decodable, Equatable {
    case null, bool(Bool), number(Double), string(String), array([JSON]), object([String: JSON])

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let v = try? c.decode(Bool.self) { self = .bool(v) }
        else if let v = try? c.decode(Double.self) { self = .number(v) }
        else if let v = try? c.decode(String.self) { self = .string(v) }
        else if let v = try? c.decode([JSON].self) { self = .array(v) }
        else { self = .object(try c.decode([String: JSON].self)) }
    }

    static func of<T: Encodable>(_ value: T) throws -> JSON {
        try JSONDecoder().decode(JSON.self, from: JSONEncoder().encode(value))
    }
    static func opt(_ s: String?) -> JSON { s.map(JSON.string) ?? .null }
    static func opt(_ d: Double?) -> JSON { d.map(JSON.number) ?? .null }

    subscript(key: String) -> JSON { if case .object(let o) = self { o[key] ?? .null } else { .null } }
    var list: [JSON] { if case .array(let a) = self { a } else { [] } }
    var str: String? { if case .string(let s) = self { s } else { nil } }
    var num: Double? { if case .number(let n) = self { n } else { nil } }
    var flag: Bool { self == .bool(true) }
}

/// The first place `swift` differs from `ts`, or nil. A missing key equals an explicit null.
func firstDifference(_ ts: JSON, _ swift: JSON, _ path: String = "$") -> String? {
    switch (ts, swift) {
    case let (.number(a), .number(b)):
        let same = a == a.rounded() ? a == b : abs(a - b) <= 1e-9
        return same ? nil : "\(path): TypeScript \(a), Swift \(b)"
    case let (.array(a), .array(b)):
        if a.count != b.count { return "\(path): TypeScript has \(a.count) items, Swift \(b.count)" }
        for i in a.indices { if let d = firstDifference(a[i], b[i], "\(path)[\(i)]") { return d } }
        return nil
    case let (.object(a), .object(b)):
        for key in Set(a.keys).union(b.keys).sorted() {
            if let d = firstDifference(a[key] ?? .null, b[key] ?? .null, "\(path).\(key)") { return d }
        }
        return nil
    default:
        return ts == swift ? nil : "\(path): TypeScript \(ts), Swift \(swift)"
    }
}

func fixture(_ name: String) throws -> JSON {
    let url = try #require(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures"))
    return try JSONDecoder().decode(JSON.self, from: Data(contentsOf: url))
}

/// The first day on which the history or choice log of two states disagree.
func firstDifferingDay(_ ts: JSON, _ swift: JSON) -> Int? {
    var days: [Int] = []
    for key in ["history", "log"] {
        let a = ts[key].list, b = swift[key].list
        for i in 0..<max(a.count, b.count) {
            let x = i < a.count ? a[i] : .null, y = i < b.count ? b[i] : .null
            if firstDifference(x, y) != nil {
                if let d = (x == .null ? y : x)["day"].num { days.append(Int(d)) }
                break
            }
        }
    }
    return days.min()
}

@Test func wholeMonthsMatchTypeScript() throws {
    let runs = try fixture("runs").list
    var adaptOff = Content.shared
    adaptOff.config.adapt.enabled = false
    var compared: [String: Int] = [:]
    var failures: [String] = []
    for run in runs {
        let seed = Int(run["seed"].num!), bot = BotName(rawValue: run["bot"].str!)!, adapt = run["adapt"].flag
        let content = adapt ? Content.shared : adaptOff
        let s = try playRun(content, seed, bot)
        compared["\(bot) adapt=\(adapt)", default: 0] += 1
        let state = try JSON.of(s)
        let diff = try firstDifference(run["state"], state, "state")
            ?? firstDifference(run["net"], .number(net(s)), "net")
            ?? firstDifference(run["totalDebt"], .number(totalDebt(s)), "totalDebt")
            ?? firstDifference(run["score"], try JSON.of(scoreRun(content, s)), "score")
            ?? firstDifference(run["classification"], try JSON.of(classify(s.profile)), "classification")
        if let diff {
            let day = firstDifferingDay(run["state"], state).map(String.init) ?? "none (final state only)"
            failures.append("seed \(seed), bot \(bot), adapt \(adapt), first differing day \(day): \(diff)")
        }
    }
    for bot in STYLE_BOTS {
        #expect(compared["\(bot) adapt=true"] == 100)
        #expect(compared["\(bot) adapt=false"] == 25)
    }
    #expect(failures.isEmpty, "\(failures.count) of \(runs.count) runs differ:\n\(failures.prefix(10).joined(separator: "\n"))")
    print("parity: \(runs.count) whole months compared, \(failures.count) differ")
}

private func stats3(_ h: Double?, _ m: Double?, _ e: Double?) -> JSON { .array([.opt(h), .opt(m), .opt(e)]) }

private func slim(_ v: CardView) -> JSON {
    .array([.string(v.id), .string(v.kind.rawValue), .string(v.icon), .string(v.who.rawValue),
            .object(v.vars.mapValues(JSON.number)), .bool(v.aiGenerated == true),
            .array(v.options.map { o in
                .array([.string(o.id), .string(o.label.en), .number(o.cost), .number(o.income), .bool(o.affordable),
                        .bool(o.needsBorrow), .bool(o.hidden), stats3(o.arrows[.health], o.arrows[.morale], o.arrows[.education])])
            })])
}
private func slim(_ r: ChoiceResult) -> JSON {
    .array([.opt(r.note?.en), .bool(r.borrow), .bool(r.ended), .number(r.spent), .number(r.gained),
            stats3(r.deltas.health, r.deltas.morale, r.deltas.education)])
}
private func slim(_ r: DayResult) -> JSON {
    .array([.array(r.ledger.map { .array([.string($0.label.en), .number($0.amount), .opt($0.note?.rawValue)]) }),
            .number(r.income), .number(r.spent), stats3(r.deltas.health, r.deltas.morale, r.deltas.education),
            .number(r.debtDelta), .opt(r.moment?.en), .bool(r.ended)])
}

/// Replays one traced month step by step; returns the first mismatch.
private func replay(_ trace: JSON) throws -> String? {
    var content = Content.shared
    if case .object = trace["tweak"] {
        let t = trace["tweak"]
        content.config.salary.value = t["salary"].num!
        if let h = t["health"].num { content.config.start.health = h }
        if t["noCredit"].flag {
            content.config.credit.brotherMax = 0
            content.config.credit.grocerMax = 0
            content.config.credit.ringValue = 0
        }
    }
    let driver = trace["driver"].str!
    var s = try createRun(content, Int(trace["seed"].num!), unranked: trace["unranked"].flag,
                          adapt: trace["adapt"].flag, roomRun: trace["roomRun"].flag)
    for (i, style) in trace["styles"].list.enumerated() { setWeekStyle(&s, i + 2, style.str!) }
    for (n, step) in trace["steps"].list.enumerated() {
        let row = step.list
        func at(_ d: String?) -> String? { d.map { "step \(n), day \(s.day): \($0)" } }
        switch row[0].str! {
        case "start":
            if let d = at(firstDifference(row[2], .opt(s.ticker?.en), "ticker")) { return d }
            try startCards(content, &s)
        case "choose":
            let view = try #require(try currentView(content, s))
            if let d = at(firstDifference(row[2], slim(view), "view")) { return d }
            var option = row[3].str!
            if let bot = BotName(rawValue: driver) {
                let picked = try pick(bot, content, &s, view)
                if let d = at(firstDifference(row[3], .string(picked), "pick")) { return d }
                option = picked
            }
            let result = try choose(content, &s, option)
            if let d = at(firstDifference(row[4], slim(result), "choice")) { return d }
        case "end":
            let result = try endDay(content, &s)
            if let d = at(firstDifference(row[2], slim(result), "dayResult")) { return d }
        default:
            try nextDay(content, &s)
        }
        if let d = at(firstDifference(row[1], .number(Double(s.rng)), "rng")) { return d }
    }
    if s.phase != .ended { return "month not ended" }
    return try firstDifference(trace["state"], JSON.of(s), "state")
        ?? firstDifference(trace["score"], try JSON.of(scoreRun(content, s)), "score")
}

@Test func stepByStepTracesMatchTypeScript() throws {
    let traces = try fixture("traces")["traces"].list
    #expect(traces.count == 44)
    var failures: [String] = []
    for trace in traces {
        if let d = try replay(trace) {
            failures.append("seed \(trace["seed"].num!), driver \(trace["driver"].str!): \(d)")
        }
    }
    #expect(failures.isEmpty, "\(failures.joined(separator: "\n"))")
    print("parity: \(traces.count) step-by-step traces compared, \(failures.count) differ")
}

@Test func pureFunctionsMatchTypeScript() throws {
    let misc = try fixture("traces")["misc"]
    let content = Content.shared
    let days = misc["weekdays"].list
    #expect(days.count == content.config.month.days + 5)
    for (i, d) in days.enumerated() { #expect(Double(weekday(content, i + 1)) == d.num) }
    let fresh = try createRun(content, 7)
    for key in content.config.prices.keys { #expect(try price(content, fresh, key) == misc["prices"][key].num) }
    for row in misc["seeds"].list {
        let out = normalizeSeed(row["raw"].str!)
        #expect(out.map(Double.init) == row["out"].num, "seed \(row["raw"])")
    }
    let profiles = try JSONDecoder().decode([Profile].self, from: JSONEncoder().encode(Reencoded(misc["profiles"])))
    #expect(!profiles.isEmpty)
    for (p, expected) in zip(profiles, misc["classifications"].list) {
        #expect(firstDifference(expected, try JSON.of(classify(p))) == nil)
    }
    #expect(firstDifference(misc["room"], try JSON.of(classifyRoom(profiles))) == nil)
    #expect(firstDifference(misc["emptyRoom"], try JSON.of(classifyRoom([]))) == nil)
}

/// Re-encodes a parsed fixture value.
private struct Reencoded: Encodable {
    let value: JSON
    init(_ value: JSON) { self.value = value }
    func encode(to encoder: any Encoder) throws {
        var c = encoder.singleValueContainer()
        switch value {
        case .null: try c.encodeNil()
        case .bool(let v): try c.encode(v)
        case .number(let v): try c.encode(v)
        case .string(let v): try c.encode(v)
        case .array(let v): try c.encode(v.map(Reencoded.init))
        case .object(let v): try c.encode(v.mapValues(Reencoded.init))
        }
    }
}
