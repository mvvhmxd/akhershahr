import Foundation

// Port of src/sim/profile.ts. Pure: no randomness, no clock.

public struct Classification: Codable, Sendable, Hashable {
    public var style: String
    public var confidence: Double
    public var scores: [String: Double]
}

struct StyleModel: Decodable, Sendable {
    var labels: [String]
    var mean: [Double]
    var std: [Double]
    var weights: [[Double]]
    var bias: [Double]

    static let shared: StyleModel = {
        do { return try resource("styleModel") } catch { fatalError("GameCore style model failed to load: \(error)") }
    }()
}

public func emptyProfile() -> Profile { Profile() }

public func takesDebt(_ content: Content, _ cardId: String, _ o: Option) -> Bool {
    o.effects?.debt != nil || content.config.adapt.debtOptions.contains("\(cardId):\(o.id)")
}

/// Records one finished decision. Call after its effects are applied.
public func recordChoice(_ content: Content, _ s: inout RunState, _ cardId: String, _ o: Option, _ cost: Double, _ peers: [Double]) {
    var p = s.profile
    p.n += 1
    if peers.count > 1 {
        p.multi += 1
        if cost <= peers.min()! { p.cheapest += 1 }
        if cost >= peers.max()! { p.priciest += 1 }
    }
    p.spent += cost
    if content.config.adapt.groups.family.contains(cardId) { p.familySpent += cost }
    if takesDebt(content, cardId, o) { p.debtOptions += 1 }
    p.statSum += (s.stats.health + s.stats.morale + s.stats.education) / 3
    p.moneySum += s.money
    p.debtSum += s.debts.brother + s.debts.grocer + s.debts.gameya
    s.profile = p
}

public func recordBorrow(_ p: inout Profile) { p.borrows += 1 }

public let FEATURE_NAMES = ["cheapestShare", "priciestShare", "familySpendShare", "borrowsPerChoice", "debtOptionsPerChoice", "avgStat", "avgMoney", "avgDebt", "spentPerChoice"]

public func features(_ p: Profile) -> [Double] {
    let n = max(1, p.n)
    let multi = max(1, p.multi)
    return [p.cheapest / multi, p.priciest / multi, p.familySpent / max(1, p.spent), p.borrows / n, p.debtOptions / n,
            p.statSum / n, p.moneySum / n, p.debtSum / n, p.spent / n]
}

private func round6(_ v: Double) -> Double { jsRound(v * 1e6) / 1e6 }

public func classifyFeatures(_ f: [Double]) -> Classification {
    let model = StyleModel.shared
    let z = f.enumerated().map { i, v in (v - model.mean[i]) / (model.std[i] == 0 ? 1 : model.std[i]) }
    let logits = model.weights.enumerated().map { k, w in
        w.enumerated().reduce(model.bias[k]) { n, x in n + x.element * z[x.offset] }
    }
    let top = logits.max()!
    let e = logits.map { exp($0 - top) }
    let sum = e.reduce(0, +)
    var scores: [String: Double] = [:]
    var best = 0
    for (k, label) in model.labels.enumerated() {
        scores[label] = round6(e[k] / sum)
        if e[k] > e[best] { best = k }
    }
    return Classification(style: model.labels[best], confidence: round6(e[best] / sum), scores: scores)
}

public func classify(_ p: Profile) -> Classification { classifyFeatures(features(p)) }

/// Averages the players' feature vectors and classifies the mean. Empty room: neutral.
public func classifyRoom(_ profiles: [Profile]) -> Classification {
    let rows = profiles.filter { $0.n > 0 }.map(features)
    if rows.isEmpty { return classifyFeatures(features(emptyProfile())) }
    return classifyFeatures(rows[0].indices.map { i in rows.reduce(0) { $0 + $1[i] } / Double(rows.count) })
}

public func adaptStyle(_ content: Content, _ p: Profile, _ c: Classification? = nil) -> String {
    let a = content.config.adapt
    let c = c ?? classify(p)
    return p.n >= Double(a.minChoices) && c.confidence >= a.minConfidence ? c.style : "balanced"
}

public func weekOf(_ content: Content, _ day: Int) -> Int {
    Int((Double(day - 1) / Double(content.config.adapt.weekDays)).rounded(.down)) + 1
}

/// Sets the style a week will use, before that week's first `beginDay`.
public func setWeekStyle(_ s: inout RunState, _ week: Int, _ style: String) {
    s.styleByWeek[week] = style
}

/// The style in force today, or nil when this run does not adapt or the week is before `startWeek`.
public func resolveWeekStyle(_ content: Content, _ s: inout RunState) -> String? {
    let a = content.config.adapt
    let week = weekOf(content, s.day)
    if !s.adapt || week < a.startWeek { return nil }
    if s.roomRun { return s.styleByWeek[week] ?? "balanced" }
    if let style = s.styleByWeek[week] { return style }
    let style = adaptStyle(content, s.profile)
    s.styleByWeek[week] = style
    return style
}

public func cardFactor(_ content: Content, _ style: String, _ cardId: String) -> Double {
    let a = content.config.adapt
    guard let m = a.multipliers[style] ?? a.multipliers["balanced"] else { return 1 }
    if a.groups.family.contains(cardId) { return m.family }
    if a.groups.debt.contains(cardId) { return m.debt }
    return 1
}
