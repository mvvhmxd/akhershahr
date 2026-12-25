import Foundation

// Port of src/sim/engine.ts. Keep the order of random() calls and of floating-point operations.

public let BORROW_CARD = "D35"
private func zeroCard(_ st: StatKey) -> String {
    switch st { case .health: "Z_HEALTH"; case .morale: "Z_MORALE"; case .education: "Z_EDU" }
}

// MARK: random

public func random(_ s: inout RunState) -> Double {
    s.rng = s.rng &+ 0x6d2b79f5
    var t = s.rng
    t = (t ^ (t >> 15)) &* (t | 1)
    t ^= t &+ ((t ^ (t >> 7)) &* (t | 61))
    return Double(t ^ (t >> 14)) / 4294967296
}

private func randInt(_ s: inout RunState, _ a: Double, _ b: Double) -> Double {
    a + (random(&s) * (b - a + 1)).rounded(.down)
}

private func pickWeighted<T>(_ s: inout RunState, _ items: [T], _ weight: (T) -> Double) -> T? {
    let total = items.reduce(0.0) { $0 + max(0, weight($1)) }
    if total <= 0 { return nil }
    var r = random(&s) * total
    for t in items {
        r -= max(0, weight(t))
        if r < 0 { return t }
    }
    return items.last
}

/// Accepts a seed from 1 to 999999; anything else is nil.
public func normalizeSeed(_ raw: Double) -> Int? {
    if !raw.isFinite || raw < 1 || raw > 999_999 { return nil }
    return Int(raw.rounded(.down))
}

/// String form, with JavaScript `parseInt` rules (leading number, trailing text ignored).
public func normalizeSeed(_ raw: String) -> Int? {
    var rest = Substring(raw).drop(while: { $0.isWhitespace })
    var sign = 1.0
    if let f = rest.first, f == "+" || f == "-" {
        if f == "-" { sign = -1 }
        rest = rest.dropFirst()
    }
    let digits = rest.prefix(while: { $0.isASCII && $0.isNumber })
    guard !digits.isEmpty, let n = Double(String(digits)) else { return nil }
    return normalizeSeed(sign * n)
}

// MARK: lookup

public func cardById(_ content: Content, _ id: String) throws -> Card {
    guard let card = content.card(id) else { throw GameError.unknownCard(id) }
    return card
}

public func hasCard(_ content: Content, _ id: String) -> Bool { content.card(id) != nil }

// MARK: calendar

/// 0 = Sunday, as JavaScript's `getUTCDay`.
public func weekday(_ content: Content, _ day: Int) -> Int {
    let m = content.config.month
    // Days since 1970-01-01 of the first of the month (proleptic Gregorian).
    let y = m.month <= 2 ? m.year - 1 : m.year
    let era = (y >= 0 ? y : y - 399) / 400
    let yoe = y - era * 400
    let doy = (153 * (m.month > 2 ? m.month - 3 : m.month + 9) + 2) / 5
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
    let epochDay = era * 146097 + doe - 719468 + (day - 1)
    return ((epochDay + 4) % 7 + 7) % 7
}

public func isWorkday(_ content: Content, _ day: Int) -> Bool {
    content.config.month.workdays.contains(weekday(content, day))
}

// MARK: money

public func roundPrice(_ v: Double) -> Double { v < 50 ? jsRound(v) : jsRound(v / 5) * 5 }

public func price(_ content: Content, _ s: RunState, _ key: String) throws -> Double {
    guard let p = content.config.prices[key] else { throw GameError.unknownPrice(key) }
    return roundPrice(p.value * s.mult[p.category])
}

public func resolveCost(_ content: Content, _ s: RunState, _ spec: CostSpec?) throws -> Double {
    guard let spec else { return 0 }
    switch spec {
    case .amount(let n): return n
    case .key(let key):
        if key.hasPrefix("debt:") {
            let parts = key.split(separator: ":", omittingEmptySubsequences: false).map(String.init)
            let owed = DebtSource(rawValue: parts[1]).map { s.debts[$0] } ?? 0
            return parts.count > 2 && parts[2] == "half" ? jsRound(owed / 2 / 50) * 50 : owed
        }
        return try price(content, s, key)
    case let .scaled(key, mult, add):
        return roundPrice(try price(content, s, key) * (mult ?? 1) + (add ?? 0))
    }
}

public func totalDebt(_ s: RunState) -> Double { s.debts.brother + s.debts.grocer + s.debts.gameya }

/// Month result: cash plus savings, minus debts, next month's deductions and any sold assets.
public func net(_ s: RunState) -> Double {
    s.money + s.savings - totalDebt(s) - s.deductions - (s.counters["assetSold"] ?? 0)
}

private func brotherAvailable(_ s: RunState) -> Bool { s.debts.brother == 0 && !s.flags.contains("brotherUsed") }
private func grocerRoom(_ content: Content, _ s: RunState) -> Double {
    s.flags.contains("grocerStopped") ? 0 : max(0, content.config.credit.grocerMax - s.debts.grocer)
}
private func ringAvailable(_ s: RunState) -> Bool { !s.flags.contains("ringSold") }

public func creditAvailable(_ content: Content, _ s: RunState) -> Double {
    let c = content.config.credit
    return (brotherAvailable(s) ? c.brotherMax : 0) + grocerRoom(content, s) + (ringAvailable(s) ? c.ringValue : 0)
}

// MARK: conditions

private func statValue(_ s: RunState, _ key: String) -> Double {
    switch key {
    case "money": s.money
    case "debt": totalDebt(s)
    case "loans": s.debts.brother + s.debts.grocer
    case "net": net(s)
    case "day": Double(s.day)
    case "meter": s.meter
    case "gas": s.gas
    case "grocer": s.debts.grocer
    case "brother": s.debts.brother
    default: StatKey(rawValue: key).map { s.stats[$0] } ?? 0
    }
}

private func truthy(_ s: String?) -> String? { (s?.isEmpty ?? true) ? nil : s }

public func check(_ content: Content, _ s: RunState, _ c: Cond?) -> Bool {
    guard let c else { return true }
    if let all = c.all, !all.allSatisfy({ check(content, s, $0) }) { return false }
    if let any = c.any, !any.contains(where: { check(content, s, $0) }) { return false }
    if let not = c.not, check(content, s, not) { return false }
    if let f = truthy(c.flag), !s.flags.contains(f) { return false }
    if let f = truthy(c.notFlag), s.flags.contains(f) { return false }
    if let t = truthy(c.tag), !s.tags.contains(t) { return false }
    if let plan = c.plan, let allowed = c.is, !allowed.values.contains(s.plans[plan]) { return false }
    if let w = c.workday, isWorkday(content, s.day) != w { return false }
    if let days = c.weekday, !days.contains(weekday(content, s.day)) { return false }
    if let id = truthy(c.seen), s.seen[id] == nil { return false }
    if let id = truthy(c.notSeen), s.seen[id] != nil { return false }
    if c.stat != nil || c.counter != nil {
        let v = c.stat.map { statValue(s, $0) } ?? (s.counters[c.counter!] ?? 0)
        if let x = c.lt, !(v < x) { return false }
        if let x = c.lte, !(v <= x) { return false }
        if let x = c.gt, !(v > x) { return false }
        if let x = c.gte, !(v >= x) { return false }
    }
    return true
}

// MARK: run lifecycle

/// Starts a month and begins day 1. `adapt` nil means the config default.
public func createRun(_ content: Content, _ seed: Int, unranked: Bool = false, adapt: Bool? = nil, roomRun: Bool = false) throws -> RunState {
    let c = content.config
    var s = RunState(
        seed: seed, rng: (UInt32(truncatingIfNeeded: seed) &* 2654435761) ^ 0x9e3779b9,
        stats: Stats(health: c.start.health, morale: c.start.morale, education: c.start.education),
        plans: c.defaults, meter: c.start.meter, gas: c.start.gas, bonus: c.rules.bonus,
        unranked: unranked, adapt: adapt ?? c.adapt.enabled, roomRun: roomRun)
    for _ in 0..<3 { _ = random(&s) }
    for card in content.decisions + content.events {
        if let g = card.guaranteed { s.guaranteed[card.id] = Int(randInt(&s, Double(g[0]), Double(g[1]))) }
    }
    try beginDay(content, &s)
    return s
}

private func cardPriority(_ card: Card) -> Int {
    if let p = card.priority { return p }
    if card.critical == true { return 1 }
    switch card.kind {
    case .zero, .borrow: return 0
    case .shock: return 2
    case .good: return 3
    case .decision: return 4
    }
}

private func inWindow(_ card: Card, _ day: Int) -> Bool {
    guard let w = card.window else { return true }
    return day >= w[0] && day <= w[1]
}

private func canShow(_ content: Content, _ s: RunState, _ card: Card) -> Bool {
    (s.seen[card.id] ?? 0) < (card.repeat ?? 1) && check(content, s, card.when)
}

public func beginDay(_ content: Content, _ s: inout RunState) throws {
    let c = content.config
    s.day += 1
    s.ledger = []
    s.tags = []
    s.moment = nil
    s.lastNote = nil
    s.pending = nil
    // Price changes that were announced earlier land this morning.
    let day = s.day
    let due = s.pendingMults.filter { $0.day <= day }
    s.pendingMults = s.pendingMults.filter { $0.day > day }
    for p in due { applyMult(&s, p.mult) }
    if s.day > 1 && weekday(content, s.day) == 0 {
        s.mult.food *= 1 + c.rules.weeklyCreep
        s.tags.append("creep")
    }
    if s.day == 1 {
        s.money += c.salary.value
        s.ledger.append(LedgerLine(label: c.label("salary"), amount: c.salary.value))
    }
    s.dayStart = RunState.DayStart(money: s.money, net: net(s), debt: totalDebt(s), stats: s.stats)

    // From week 2 the style shifts the random pools' weights.
    let style = truthy(resolveWeekStyle(content, &s))
    func factor(_ card: Card) -> Double { style.map { cardFactor(content, $0, card.id) } ?? 1 }

    // Today's cards: chains and fixed cards first, then at most one random shock, then random decisions.
    var forced: [Card] = []
    func isForced(_ card: Card) -> Bool { forced.contains { $0.id == card.id } }
    func add(_ card: Card, _ s: RunState) { if !isForced(card) && canShow(content, s, card) { forced.append(card) } }
    let scheduledToday = s.scheduled.filter { $0.day <= day }
    s.scheduled = s.scheduled.filter { $0.day > day }
    for x in scheduledToday { add(try cardById(content, x.card), s) }
    for card in content.decisions + content.events {
        if card.days?.contains(s.day) == true || s.guaranteed[card.id] == s.day { add(card, s) }
    }
    if !forced.contains(where: { $0.kind == .shock || $0.kind == .good }) {
        var pool = content.events.filter {
            ($0.chance ?? 0) != 0 && $0.chainOnly != true && $0.guaranteed == nil && inWindow($0, s.day) && canShow(content, s, $0)
        }
        var i = pool.count - 1
        while i > 0 {
            let j = Int((random(&s) * Double(i + 1)).rounded(.down))
            pool.swapAt(i, j)
            i -= 1
        }
        for e in pool {
            if random(&s) < (e.chance ?? 0) * c.rules.shockRate * factor(e) {
                add(e, s)
                break
            }
        }
    }
    let weights = c.rules.cardsPerDay
    let target = (pickWeighted(&s, Array(weights.indices), { weights[$0] }) ?? 1) + 1
    while forced.count < target {
        let pool = content.decisions.filter { d in
            d.kind == .decision && d.chainOnly != true && d.days == nil && d.guaranteed == nil &&
                inWindow(d, s.day) && canShow(content, s, d) && !isForced(d)
        }
        guard let pick = pickWeighted(&s, pool, { ($0.weight ?? 1) * factor($0) }) else { break }
        forced.append(pick)
    }
    // Stable sort, as JavaScript's.
    let sorted = forced.enumerated()
        .sorted { (cardPriority($0.element), $0.offset) < (cardPriority($1.element), $1.offset) }
        .map(\.element)
    var keep: [Card] = []
    for card in sorted {
        if keep.count < c.rules.maxCardsPerDay || card.critical == true || card.kind == .zero { keep.append(card) }
        else { s.scheduled.append(RunState.Scheduled(day: s.day + 1, card: card.id)) }
    }
    s.queue = keep.map(\.id)
    s.current = nil
    s.ticker = try pickTicker(content, &s)
    s.phase = .morning
}

private func pickTicker(_ content: Content, _ s: inout RunState) throws -> LocalizedText? {
    let next = s.day + 1
    if let t = content.events.first(where: { $0.ticker != nil && s.guaranteed[$0.id] == next })?.ticker { return t }
    let queued = try s.queue.map { try cardById(content, $0) }
    if let t = queued.first(where: { $0.ticker != nil && $0.kind != .decision })?.ticker { return t }
    if content.tickers.isEmpty { return nil }
    let last = s.counters["lastTicker"] ?? -1
    var i = Int((random(&s) * Double(content.tickers.count)).rounded(.down))
    if Double(i) == last { i = (i + 1) % content.tickers.count }
    s.counters["lastTicker"] = Double(i)
    return content.tickers[i]
}

/// Leave the morning card and show the first decision card of the day.
public func startCards(_ content: Content, _ s: inout RunState) throws {
    if s.phase != .morning { return }
    s.phase = .cards
    try advance(content, &s)
}

private func advance(_ content: Content, _ s: inout RunState) throws {
    s.current = s.queue.isEmpty ? nil : s.queue.removeFirst()
    s.shownApplied = false
    guard let current = s.current else { return }
    let card = try cardById(content, current)
    s.seen[card.id, default: 0] += 1
    if let onShow = card.onShow { try applyEffects(content, &s, onShow, card.title) }
    s.shownApplied = true
    zeroChecks(&s, evening: false)
}

// MARK: card views

// Plan keys are visited in PlanKey order; today no option changes more than one plan.
private func planDaily(_ content: Content, _ e: Effects?, _ stat: StatKey) -> Double {
    guard let plan = e?.plan else { return 0 }
    var v = 0.0
    for key in PlanKey.allCases {
        guard let value = plan[key.rawValue] else { continue }
        v += (content.config.plans[key][value]?[stat] ?? 0) * 7
    }
    return v
}

private func hasHidden(_ content: Content, _ o: Option) -> Bool {
    let e = o.effects ?? Effects()
    let shown = Set(o.show ?? [])
    if STATS.contains(where: { !shown.contains($0) && ((e[$0] ?? 0) != 0 || planDaily(content, e, $0) != 0) }) { return true }
    if !(o.outcomes?.isEmpty ?? true) { return true }
    if let plan = e.plan, plan.contains(where: { k, v in (PlanKey(rawValue: k).flatMap { content.config.plans[$0][v]?.late } ?? 0) > 0.05 }) {
        return true
    }
    let deducts: Bool = switch e.deduction { case nil: false; case .day: true; case .amount(let n): n != 0 }
    return !(e.schedule?.isEmpty ?? true) || !(e.set?.isEmpty ?? true) || deducts
        || (e.busy ?? 0) != 0 || (e.away ?? 0) != 0 || e.mult != nil || e.delayedMult != nil || e.debt != nil
}

private func optionView(_ content: Content, _ s: RunState, _ o: Option, _ credit: Double) throws -> OptionView {
    let cost = try resolveCost(content, s, o.cost)
    var arrows: [StatKey: Double] = [:]
    for st in o.show ?? [] {
        let v = (o.effects?[st] ?? 0) + planDaily(content, o.effects, st)
        if v != 0 { arrows[st] = v }
    }
    return OptionView(id: o.id, label: o.label, cost: cost, income: o.effects?.income ?? 0,
                      affordable: cost <= s.money + credit, needsBorrow: cost > s.money,
                      arrows: arrows, hidden: hasHidden(content, o))
}

private struct BorrowAmounts {
    var brother: Double
    var grocer: Double
    var ring: Double
    subscript(id: String) -> Double {
        switch id { case "brother": brother; case "grocer": grocer; case "ring": ring; default: 0 }
    }
}

private func borrowAmounts(_ content: Content, _ s: RunState) throws -> BorrowAmounts {
    let c = content.config.credit
    let short = max(0, try pendingCost(content, s) - s.money)
    return BorrowAmounts(
        brother: brotherAvailable(s) ? min(c.brotherMax, max(500, (short / 500).rounded(.up) * 500)) : 0,
        grocer: min(short, grocerRoom(content, s)),
        ring: ringAvailable(s) ? c.ringValue : 0)
}

private func pendingCost(_ content: Content, _ s: RunState) throws -> Double {
    guard let pending = s.pending else { return 0 }
    let card = try cardById(content, pending.card)
    return try resolveCost(content, s, card.options.first { $0.id == pending.option }?.cost)
}

public func currentView(_ content: Content, _ s: RunState) throws -> CardView? {
    guard let current = s.current else { return nil }
    let card = try cardById(content, current)
    let who = card.who ?? .family
    if card.kind == .borrow {
        let amounts = try borrowAmounts(content, s)
        let short = max(0, try pendingCost(content, s) - s.money)
        var options: [OptionView] = []
        for o in card.options {
            var view: OptionView
            if o.id == "back" {
                view = try optionView(content, s, o, 0)
            } else {
                let amount = amounts[o.id]
                if amount <= 0 { continue }
                view = try optionView(content, s, o, 0)
                view.income = amount
            }
            view.cost = 0
            view.affordable = true
            view.needsBorrow = false
            options.append(view)
        }
        return CardView(id: card.id, kind: card.kind, icon: card.icon, who: who, title: card.title, text: card.text, options: options,
                        vars: ["short": short, "brother": amounts.brother, "grocer": amounts.grocer, "ring": amounts.ring])
    }
    let credit = creditAvailable(content, s)
    var options = try card.options.filter { check(content, s, $0.when) }.map { try optionView(content, s, $0, credit) }
    if !options.contains(where: \.affordable) {
        let critical = card.critical == true
        options.append(OptionView(
            id: critical ? "__end" : "__skip", label: content.config.label(critical ? "noWay" : "cantAfford"),
            cost: 0, income: 0, affordable: true, needsBorrow: false,
            arrows: critical ? [:] : [.health: -4, .morale: -4], hidden: false))
    }
    return CardView(id: card.id, kind: card.kind, icon: card.icon, who: who, title: card.title, text: card.text, options: options,
                    vars: [:], aiGenerated: card.aiGenerated == true ? true : nil)
}

// MARK: choices

private struct Before { var money: Double; var stats: Stats }

private func choiceResult(_ s: RunState, _ before: Before, _ note: LocalizedText?, borrow: Bool, ended: Bool) -> ChoiceResult {
    ChoiceResult(note: note, borrow: borrow, ended: ended,
                 spent: max(0, before.money - s.money), gained: max(0, s.money - before.money),
                 deltas: Stats(health: s.stats.health - before.stats.health, morale: s.stats.morale - before.stats.morale,
                               education: s.stats.education - before.stats.education))
}

@discardableResult
public func choose(_ content: Content, _ s: inout RunState, _ optionId: String) throws -> ChoiceResult {
    let before = Before(money: s.money, stats: s.stats)
    func result(_ s: RunState, _ note: LocalizedText?, borrow: Bool = false) -> ChoiceResult {
        choiceResult(s, before, note, borrow: borrow, ended: s.phase == .ended || s.endReason != nil)
    }
    guard s.phase == .cards, let current = s.current else { throw GameError.noCardToChoose }
    let card = try cardById(content, current)
    if card.kind == .borrow { return try chooseBorrow(content, &s, card, optionId, before) }
    if optionId == "__skip" {
        try applyEffects(content, &s, Effects(health: -4, morale: -4, tags: ["short"]), card.title)
        s.log.append(.init(day: s.day, card: card.id, option: optionId))
        let skipped = content.config.label("skipped")
        s.lastNote = skipped
        try finishChoice(content, &s)
        return result(s, skipped)
    }
    if optionId == "__end" {
        s.flags.append("rentFailed")
        s.endReason = .rent
        s.log.append(.init(day: s.day, card: card.id, option: optionId))
        finish(content, &s)
        return result(s, nil)
    }
    guard let o = card.options.first(where: { $0.id == optionId }), check(content, s, o.when) else {
        throw GameError.optionNotAvailable(option: optionId, card: card.id)
    }
    let cost = try resolveCost(content, s, o.cost)
    if cost > s.money {
        if cost > s.money + creditAvailable(content, s) { throw GameError.notAffordable(option: optionId) }
        s.pending = RunState.Pending(card: card.id, option: o.id)
        s.current = BORROW_CARD
        s.seen[BORROW_CARD, default: 0] += 1
        return result(s, nil, borrow: true)
    }
    let credit = creditAvailable(content, s)
    let peers = try card.options.filter { check(content, s, $0.when) }
        .map { try resolveCost(content, s, $0.cost) }
        .filter { $0 <= s.money + credit }
    s.money -= cost
    if cost > 0 { s.ledger.append(LedgerLine(label: card.title, amount: -cost)) }
    try applyEffects(content, &s, o.effects, card.title)
    var note = o.note
    if let outcomes = o.outcomes, !outcomes.isEmpty {
        var r = random(&s)
        for out in outcomes {
            r -= out.chance
            if r < 0 {
                try applyEffects(content, &s, out.effects, card.title)
                note = out.note ?? note
                break
            }
        }
    }
    recordChoice(content, &s, card.id, o, cost, peers)
    s.choices += 1
    s.log.append(.init(day: s.day, card: card.id, option: o.id))
    s.lastNote = note
    if s.endReason != nil {
        finish(content, &s)
        return result(s, note)
    }
    try finishChoice(content, &s)
    return result(s, note)
}

private func chooseBorrow(_ content: Content, _ s: inout RunState, _ card: Card, _ optionId: String, _ before: Before) throws -> ChoiceResult {
    guard let pending = s.pending else { throw GameError.noPendingChoice }
    guard let o = card.options.first(where: { $0.id == optionId }) else { throw GameError.unknownBorrowOption(optionId) }
    let amounts = try borrowAmounts(content, s)
    func done(_ s: RunState, _ note: LocalizedText?) -> ChoiceResult {
        choiceResult(s, before, note, borrow: false, ended: s.endReason != nil)
    }
    if optionId == "back" {
        s.current = pending.card
        s.pending = nil
        return done(s, nil)
    }
    let amount = amounts[optionId]
    if amount <= 0 { throw GameError.borrowSourceUnavailable(optionId) }
    s.money += amount
    recordBorrow(&s.profile)
    if optionId == "brother" { s.debts.brother += amount; s.flags.append("brotherUsed") }
    if optionId == "grocer" { s.debts.grocer += amount }
    if optionId == "ring" { s.flags.append("ringSold"); s.counters["assetSold"] = (s.counters["assetSold"] ?? 0) + amount }
    s.ledger.append(LedgerLine(label: o.label, amount: amount))
    try applyEffects(content, &s, o.effects, card.title)
    s.log.append(.init(day: s.day, card: card.id, option: optionId))
    let need = try pendingCost(content, s)
    if s.money >= need {
        s.current = pending.card
        s.pending = nil
        let r = try choose(content, &s, pending.option)
        return choiceResult(s, before, r.note, borrow: r.borrow, ended: r.ended)
    }
    let left = try borrowAmounts(content, s)
    if left.brother + left.grocer + left.ring <= 0 {
        s.current = pending.card
        s.pending = nil
    }
    return done(s, o.note ?? content.config.label("borrowed"))
}

private func finishChoice(_ content: Content, _ s: inout RunState) throws {
    zeroChecks(&s, evening: false)
    try advance(content, &s)
}

private func zeroChecks(_ s: inout RunState, evening: Bool) {
    for st in STATS {
        if s.stats[st] > 0 || s.zeroCount[st] >= 2 { continue }
        let id = zeroCard(st)
        if s.current == id || s.queue.contains(id) || s.scheduled.contains(where: { $0.card == id }) { continue }
        s.zeroCount[st] += 1
        if evening { s.scheduled.append(.init(day: s.day + 1, card: id)) }
        else { s.queue.insert(id, at: 0) }
    }
}

private func applyMult(_ s: inout RunState, _ mult: [String: Double]) {
    for (k, v) in mult {
        if let category = PriceCategory(rawValue: k) { s.mult[category] *= v }
    }
}

private func clampStat(_ v: Double) -> Double { max(0, min(100, jsRound(v * 10) / 10)) }

public func applyEffects(_ content: Content, _ s: inout RunState, _ e: Effects?, _ label: LocalizedText) throws {
    guard let e else { return }
    for st in STATS { if let d = e[st], d != 0 { s.stats[st] = clampStat(s.stats[st] + d) } }
    if let setStat = e.setStat {
        for (k, v) in setStat { if let st = StatKey(rawValue: k) { s.stats[st] = clampStat(v) } }
    }
    if let income = e.income, income != 0 {
        s.money += income
        s.ledger.append(LedgerLine(label: label, amount: income))
    }
    if let debt = e.debt {
        for (k, v) in debt { if let src = DebtSource(rawValue: k) { s.debts[src] += v } }
    }
    if let repay = e.repay {
        for (k, v) in repay {
            guard let src = DebtSource(rawValue: k) else { continue }
            let amount: Double = switch v {
            case .all: s.debts[src]
            case .half: jsRound(s.debts[src] / 2 / 50) * 50
            case .amount(let n): n
            }
            s.debts[src] = max(0, s.debts[src] - amount)
        }
    }
    if let savings = e.savings, savings != 0 { s.savings += savings }
    if let deduction = e.deduction, deduction != .amount(0) {
        let amount: Double = switch deduction {
        case .day: content.config.dayPay.value
        case .amount(let n): n
        }
        s.deductions += amount
        s.ledger.append(LedgerLine(label: content.config.label("deduction"), amount: -amount, note: .deduction))
        s.counters["deductedDays"] = (s.counters["deductedDays"] ?? 0) + (deduction == .day ? 1 : 0)
    }
    for f in e.set ?? [] where !s.flags.contains(f) { s.flags.append(f) }
    if let clear = e.clear { s.flags = s.flags.filter { !clear.contains($0) } }
    for t in e.tags ?? [] where !s.tags.contains(t) { s.tags.append(t) }
    if let plan = e.plan {
        for (k, v) in plan { if let key = PlanKey(rawValue: k) { s.plans[key] = v } }
    }
    for x in e.schedule ?? [] {
        if let chance = x.chance, random(&s) >= chance { continue }
        let day = s.day + Int(randInt(&s, Double(x.in[0]), Double(x.in[1])))
        // A same-day chain joins today's queue; later ones wait for their morning.
        if day <= s.day && s.phase == .cards {
            let card = try cardById(content, x.card)
            if !s.queue.contains(card.id) && canShow(content, s, card) { s.queue.insert(card.id, at: 0) }
        } else {
            s.scheduled.append(.init(day: max(day, s.day + 1), card: x.card))
        }
    }
    if let mult = e.mult { applyMult(&s, mult) }
    if let d = e.delayedMult { s.pendingMults.append(.init(day: s.day + d.in, mult: d.mult)) }
    if let counter = e.counter {
        for (k, v) in counter { s.counters[k] = (s.counters[k] ?? 0) + v }
    }
    if let v = e.meter, v != 0 { s.meter += v }
    if let v = e.meterSet { s.meter = min(s.meter, v) }
    if let v = e.gas, v != 0 { s.gas = max(0, s.gas) + v }
    if let v = e.busy, v != 0 { s.busy = max(s.busy, v) }
    if let v = e.away, v != 0 { s.away = max(s.away, v) }
    if let v = e.orderBonus, v != 0 { s.orderBonus += v }
    if let v = e.orders, v != 0 { s.extraOrders += v }
    if let v = e.bonus { s.bonus = min(s.bonus, v) }
    if let end = e.end {
        s.flags.append("rentFailed")
        s.endReason = end
    }
}

// MARK: evening

private func ensureScheduled(_ content: Content, _ s: inout RunState, _ id: String, _ inDays: Int) throws {
    let card = try cardById(content, id)
    let day = s.day + inDays
    if s.scheduled.contains(where: { $0.card == id && $0.day <= day }) || s.queue.contains(id) { return }
    if (s.seen[id] ?? 0) >= (card.repeat ?? 1) { return }
    s.scheduled.append(.init(day: day, card: id))
}

private func payPassive(_ content: Content, _ s: inout RunState, _ amount: Double, _ label: LocalizedText) {
    if amount <= 0 { return }
    let c = content.config
    if s.money >= amount {
        s.money -= amount
        s.ledger.append(LedgerLine(label: label, amount: -amount))
        return
    }
    let paid = s.money
    let short = amount - paid
    s.money = 0
    if paid > 0 { s.ledger.append(LedgerLine(label: label, amount: -paid)) }
    let room = grocerRoom(content, s)
    let onNote = min(room, short)
    if onNote > 0 {
        s.debts.grocer += onNote
        s.ledger.append(LedgerLine(label: label, amount: -onNote, note: .notebook))
        if !s.flags.contains("grocerChain") {
            s.flags.append("grocerChain")
            let day = s.day + Int(randInt(&s, 4, 7))
            s.scheduled.append(.init(day: day, card: "D36"))
        }
    }
    if onNote < short {
        let p = c.rules.passiveShortfallPenalty
        s.stats.health = clampStat(s.stats.health - p)
        s.stats.morale = clampStat(s.stats.morale - p)
        if !s.tags.contains("short") { s.tags.append("short") }
        s.ledger.append(LedgerLine(label: label, amount: 0, note: .short))
    }
}

public func endDay(_ content: Content, _ s: inout RunState) throws -> DayResult {
    if s.phase != .cards || s.current != nil { throw GameError.cardsStillPending }
    let c = content.config
    let r = c.rules
    let work = isWorkday(content, s.day) && !s.tags.contains("noWork")
    payPassive(content, &s, try price(content, s, "staples"), c.label("staples"))
    if s.flags.contains("rationOff") { payPassive(content, &s, try price(content, s, "breadMarketDaily"), c.label("bread")) }
    if s.away > 0 { payPassive(content, &s, r.awayTakeaway, c.label("takeaway")) }
    let commute = c.plans.commute[s.plans.commute] ?? c.plans.commute[c.defaults.commute] ?? PlanEffect()
    if work, let key = truthy(commute.price) { payPassive(content, &s, try price(content, s, key), c.label("commute")) }
    if s.day == r.bonusDay {
        if s.bonus > 0 {
            s.money += s.bonus
            s.ledger.append(LedgerLine(label: c.label("bonus"), amount: s.bonus))
        }
        s.tags.append(s.bonus >= r.bonus ? "bonus" : "bonusCut")
    }
    // Hanan's home cooking orders.
    if s.busy <= 0 && s.away <= 0 && s.gas > 0 && !s.tags.contains("hananBusy") {
        var order = false
        if s.extraOrders > 0 {
            s.extraOrders -= 1
            order = true
        } else if random(&s) < r.orderChance + s.orderBonus {
            order = true
        }
        if order {
            let profit = randInt(&s, r.orderProfit[0] / 10, r.orderProfit[1] / 10) * 10
            s.money += profit
            s.ledger.append(LedgerLine(label: c.label("order"), amount: profit))
            s.gas -= 0.5
            s.tags.append("order")
            s.counters["orders"] = (s.counters["orders"] ?? 0) + 1
        }
    }
    // Prepaid electricity meter.
    let use = r.meterDaily * s.mult.energy * (s.flags.contains("heaterOff") ? 0.85 : 1)
    s.meter -= use
    if s.meter <= 0 {
        s.meter = 0
        s.stats.morale = clampStat(s.stats.morale - 2)
        s.stats.education = clampStat(s.stats.education - 1.5)
        s.tags.append("dark")
        try ensureScheduled(content, &s, "D24", 1)
    } else if s.meter < use * 2.5 {
        try ensureScheduled(content, &s, "D24", 1)
    }
    // Butagaz cylinder.
    s.gas -= 1 + (s.flags.contains("boilWater") ? 0.5 : 0)
    if s.gas <= 0 {
        s.gas = 0
        s.tags.append("noGas")
        try ensureScheduled(content, &s, "D25", 1)
    }
    // Traffic and walking make Mahmoud late.
    if work && random(&s) < (commute.late ?? 0) { try ensureScheduled(content, &s, "D04", 1) }
    // Daily drift from standing plans.
    let food = c.plans.food[s.plans.food] ?? PlanEffect()
    let tutoring = c.plans.tutoring[s.plans.tutoring] ?? PlanEffect()
    for st in STATS {
        let delta = r.drift[st] + (food[st] ?? 0) + (tutoring[st] ?? 0) + (work ? commute[st] ?? 0 : 0)
        s.stats[st] = clampStat(s.stats[st] + delta)
    }
    s.busy = max(0, s.busy - 1)
    s.away = max(0, s.away - 1)
    zeroChecks(&s, evening: true)
    s.moment = pickMoment(content, &s)
    s.history.append(snapshot(s))
    s.phase = .evening
    let totals = ledgerTotals(s.ledger)
    return DayResult(
        ledger: s.ledger, income: totals.income, spent: totals.spent,
        deltas: Stats(health: s.stats.health - s.dayStart.stats.health, morale: s.stats.morale - s.dayStart.stats.morale,
                      education: s.stats.education - s.dayStart.stats.education),
        debtDelta: totalDebt(s) - s.dayStart.debt, moment: s.moment,
        ended: s.day >= c.month.days || s.endReason != nil)
}

private func snapshot(_ s: RunState) -> DaySnapshot {
    DaySnapshot(day: s.day, money: s.money, net: net(s), debt: totalDebt(s),
                health: s.stats.health, morale: s.stats.morale, education: s.stats.education)
}

private func pickMoment(_ content: Content, _ s: inout RunState) -> LocalizedText? {
    let eligible = content.moments.filter { !s.momentsUsed.contains($0.id) && check(content, s, $0.when) }
    let specific = eligible.filter { $0.when != nil }
    let pool = specific.isEmpty ? eligible : specific
    guard let m = pickWeighted(&s, pool, { $0.weight ?? 1 }) else { return nil }
    s.momentsUsed.append(m.id)
    return m.text
}

/// Move to the next morning, or end the month after day 30.
public func nextDay(_ content: Content, _ s: inout RunState) throws {
    if s.phase != .evening { return }
    if s.day >= content.config.month.days || s.endReason != nil {
        finish(content, &s)
        return
    }
    try beginDay(content, &s)
}

public func finish(_ content: Content, _ s: inout RunState) {
    s.phase = .ended
    if s.endReason == nil { s.endReason = .month }
    s.current = nil
    s.queue = []
    if s.history.last?.day != s.day { s.history.append(snapshot(s)) }
    s.ending = (content.endings.first { check(content, s, $0.when) } ?? content.endings[content.endings.count - 1]).id
}

/// Today's ledger as shown on the evening card.
public func ledgerTotals(_ lines: [LedgerLine]) -> (income: Double, spent: Double) {
    (income: lines.filter { $0.amount > 0 }.reduce(0) { $0 + $1.amount },
     spent: lines.filter { $0.amount < 0 && $0.note == nil }.reduce(0) { $0 - $1.amount })
}
