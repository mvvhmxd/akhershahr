// Port of src/sim/bots.ts: headless players used by the balance tests.

public enum BotName: String, Codable, Sendable, CaseIterable { case careful, typical, comfortable, borrower }
public let BOTS: [BotName] = [.careful, .typical, .comfortable]
public let STYLE_BOTS: [BotName] = [.careful, .typical, .comfortable, .borrower]

private func planImpact(_ content: Content, _ s: RunState, _ e: Effects?, _ st: StatKey, _ days: Double) -> Double {
    var v = 0.0
    for key in PlanKey.allCases {
        guard let val = e?.plan?[key.rawValue] else { continue }
        // Tutoring is chosen once for the month; commute and food are re-decided weekly.
        let span = key == .tutoring ? Double(content.config.month.days - s.day + 1) : days
        v += (content.config.plans[key][val]?[st] ?? 0) * span
    }
    return v
}

private func horizon(_ content: Content, _ s: RunState) -> Double {
    Double(max(1, min(7, content.config.month.days - s.day + 1)))
}

public func expectedDeltas(_ content: Content, _ s: RunState, _ o: Option, withPlans: Bool = true) -> Stats {
    let days = horizon(content, s)
    var d = Stats()
    for st in STATS {
        d[st] = (o.effects?[st] ?? 0) + (withPlans ? planImpact(content, s, o.effects, st, days) : 0)
        for out in o.outcomes ?? [] { d[st] += out.chance * (out.effects?[st] ?? 0) }
        if let v = o.effects?.setStat?[st.rawValue] { d[st] += v - s.stats[st] }
    }
    // Deferred penalties the bots know about from playing before.
    if o.effects?.schedule?.contains(where: { $0.card == "S08" }) == true { d.health -= 4 }
    if o.effects?.schedule?.contains(where: { $0.card == "D22W" }) == true { d.health -= 2 }
    return d
}

private func deducts(_ d: Deduction?) -> Bool { d != nil && d != .amount(0) }

private func expectedMoney(_ content: Content, _ s: RunState, _ o: Option, _ cost: Double) -> Double {
    let days = horizon(content, s)
    var m = -cost + (o.effects?.income ?? 0)
    for out in o.outcomes ?? [] { m += out.chance * (out.effects?.income ?? 0) }
    if let d = o.effects?.deduction, deducts(d) {
        switch d {
        case .day: m -= content.config.dayPay.value
        case .amount(let n): m -= n
        }
    }
    for out in o.outcomes ?? [] where deducts(out.effects?.deduction) { m -= out.chance * content.config.dayPay.value }
    if let debt = o.effects?.debt { m -= debt.values.reduce(0, +) }
    if let commute = o.effects?.plan?["commute"], !commute.isEmpty {
        if let p = content.config.plans.commute[commute]?.price, !p.isEmpty, let price = content.config.prices[p] {
            m -= price.value * s.mult.transport * days * (5.0 / 7.0)
        }
    }
    return m
}

private func trendWith(_ content: Content, _ plans: Plans) -> Stats {
    let c = content.config
    var out = Stats()
    for st in STATS {
        let food = c.plans.food[plans.food]?[st] ?? 0
        let tutoring = c.plans.tutoring[plans.tutoring]?[st] ?? 0
        let commute = c.plans.commute[plans.commute]?[st] ?? 0
        out[st] = c.rules.drift[st] + food + tutoring + commute * (22.0 / 30.0)
    }
    return out
}

private let CAREFUL_LINE = 30.0
private let CAREFUL_PENALTY = 200.0

private func carefulScore(_ content: Content, _ s: RunState, _ o: Option, _ cost: Double, _ needsBorrow: Bool) -> Double {
    let remaining = Double(content.config.month.days - s.day)
    var plans = s.plans
    for (k, v) in o.effects?.plan ?? [:] { if let key = PlanKey(rawValue: k) { plans[key] = v } }
    let trend = trendWith(content, plans)
    let d = expectedDeltas(content, s, o, withPlans: false)
    var score = expectedMoney(content, s, o, cost) - (needsBorrow ? 400 : 0)
    for st in STATS {
        let now = s.stats[st] + d[st]
        let projected = now + trend[st] * remaining
        score -= max(0, CAREFUL_LINE - projected) * CAREFUL_PENALTY
        if now < 20 { score -= (20 - now) * CAREFUL_PENALTY }
    }
    return score
}

private func statWeight(_ bot: BotName, _ value: Double) -> Double {
    if bot == .comfortable || bot == .borrower { return 30 }
    if value < 22 { return 60 }
    if value < 35 { return 14 }
    if value < 50 { return 3 }
    return 0.8
}

private func pickBorrow(_ bot: BotName, _ s: inout RunState, _ view: CardView) -> String {
    let ids = view.options.map(\.id).filter { $0 != "back" }
    let order: [String]? = switch bot {
    case .comfortable, .borrower: ["brother", "grocer", "ring"]
    case .careful: ["grocer", "brother", "ring"]
    case .typical: nil
    }
    if let order { return order.first { ids.contains($0) } ?? ids.first ?? "back" }
    // A person facing the ring as the only source usually goes back and picks something cheaper.
    if ids.count == 1 && ids[0] == "ring" && view.options.contains(where: { $0.id == "back" }) && random(&s) < 0.75 { return "back" }
    let weight = ["grocer": 0.5, "brother": 0.4, "ring": 0.1]
    var r = random(&s) * ids.reduce(0) { $0 + (weight[$1] ?? 0.1) }
    for id in ids {
        r -= weight[id] ?? 0.1
        if r < 0 { return id }
    }
    return ids.last ?? "back"
}

/// The option a bot takes. `typical` draws from the run's random generator.
public func pick(_ bot: BotName, _ content: Content, _ s: inout RunState, _ view: CardView) throws -> String {
    if view.kind == .borrow { return pickBorrow(bot, &s, view) }
    let card = try cardById(content, view.id)
    let choices = view.options.filter(\.affordable)
    if choices.count == 1 { return choices[0].id }
    if bot == .typical {
        let weights: [Double] = choices.indices.map { i in
            choices.count == 3 ? [0.3, 0.45, 0.25][i] : choices.count == 2 ? 0.5 : 1 / Double(choices.count)
        }
        var r = random(&s) * weights.reduce(0, +)
        for i in choices.indices {
            r -= weights[i]
            if r < 0 { return choices[i].id }
        }
        return choices[choices.count - 1].id
    }
    if bot == .borrower {
        if let debt = choices.first(where: { v in
            card.options.first { $0.id == v.id }.map { takesDebt(content, card.id, $0) } ?? false
        }) { return debt.id }
    }
    var best = choices[0].id
    var bestScore = -Double.infinity
    for v in choices {
        guard let o = card.options.first(where: { $0.id == v.id }) else { continue }
        if bot == .careful {
            let score = carefulScore(content, s, o, v.cost, v.needsBorrow)
            if score > bestScore { bestScore = score; best = v.id }
            continue
        }
        let d = expectedDeltas(content, s, o)
        var score = expectedMoney(content, s, o, v.cost) * (bot == .comfortable ? 0.35 : bot == .borrower ? 0.15 : 1)
        if v.needsBorrow { score += bot == .borrower ? 250 : -150 }
        for st in STATS { score += d[st] * statWeight(bot, s.stats[st] + min(0, d[st])) }
        if score > bestScore { bestScore = score; best = v.id }
    }
    return best
}

/// Plays one full month with a bot and returns the final state.
public func playRun(_ content: Content, _ seed: Int, _ bot: BotName) throws -> RunState {
    var s = try createRun(content, seed)
    var guardCount = 0
    while s.phase != .ended {
        guardCount += 1
        if guardCount > 5000 { throw GameError.runDidNotFinish(seed: seed, bot: bot) }
        if s.phase == .morning {
            try startCards(content, &s)
        } else if s.phase == .cards {
            if s.current != nil {
                guard let view = try currentView(content, s) else { throw GameError.noViewForCurrentCard }
                let option = try pick(bot, content, &s, view)
                try choose(content, &s, option)
            } else {
                _ = try endDay(content, &s)
            }
        } else if s.phase == .evening {
            try nextDay(content, &s)
        }
    }
    return s
}
