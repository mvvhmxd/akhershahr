import Foundation

public enum GameError: Error, Equatable, Sendable {
    case missingResource(String)
    case unknownCard(String)
    case unknownPrice(String)
    case noCardToChoose
    case optionNotAvailable(option: String, card: String)
    case notAffordable(option: String)
    case noPendingChoice
    case unknownBorrowOption(String)
    case borrowSourceUnavailable(String)
    case cardsStillPending
    case noViewForCurrentCard
    case runDidNotFinish(seed: Int, bot: BotName)
}

/// Running totals of how a player has chosen so far. Missing keys decode as 0 (old saves).
public struct Profile: Codable, Sendable, Hashable {
    public var n = 0.0
    public var multi = 0.0
    public var cheapest = 0.0
    public var priciest = 0.0
    public var spent = 0.0
    public var familySpent = 0.0
    public var borrows = 0.0
    public var debtOptions = 0.0
    public var statSum = 0.0
    public var moneySum = 0.0
    public var debtSum = 0.0

    public init() {}
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func get(_ k: CodingKeys) throws -> Double { try c.decodeIfPresent(Double.self, forKey: k) ?? 0 }
        n = try get(.n); multi = try get(.multi); cheapest = try get(.cheapest); priciest = try get(.priciest)
        spent = try get(.spent); familySpent = try get(.familySpent); borrows = try get(.borrows)
        debtOptions = try get(.debtOptions); statSum = try get(.statSum); moneySum = try get(.moneySum); debtSum = try get(.debtSum)
    }
}

public struct Debts: Codable, Sendable, Hashable {
    public var brother: Double
    public var grocer: Double
    public var gameya: Double
    public init(brother: Double = 0, grocer: Double = 0, gameya: Double = 0) {
        self.brother = brother; self.grocer = grocer; self.gameya = gameya
    }
    public subscript(key: DebtSource) -> Double {
        get { switch key { case .brother: brother; case .grocer: grocer; case .gameya: gameya } }
        set { switch key { case .brother: brother = newValue; case .grocer: grocer = newValue; case .gameya: gameya = newValue } }
    }
}

public struct Multipliers: Codable, Sendable, Hashable {
    public var food = 1.0
    public var transport = 1.0
    public var energy = 1.0
    public var gas = 1.0
    public var medicine = 1.0
    public var other = 1.0
    public var fixed = 1.0
    public init() {}
    public subscript(key: PriceCategory) -> Double {
        get {
            switch key {
            case .food: food; case .transport: transport; case .energy: energy; case .gas: gas
            case .medicine: medicine; case .other: other; case .fixed: fixed
            }
        }
        set {
            switch key {
            case .food: food = newValue; case .transport: transport = newValue; case .energy: energy = newValue
            case .gas: gas = newValue; case .medicine: medicine = newValue; case .other: other = newValue; case .fixed: fixed = newValue
            }
        }
    }
}

public struct ZeroCount: Codable, Sendable, Hashable {
    public var health = 0
    public var morale = 0
    public var education = 0
    public init() {}
    public subscript(key: StatKey) -> Int {
        get { switch key { case .health: health; case .morale: morale; case .education: education } }
        set { switch key { case .health: health = newValue; case .morale: morale = newValue; case .education: education = newValue } }
    }
}

public struct LedgerLine: Codable, Sendable, Hashable {
    public enum Note: String, Codable, Sendable { case notebook, short, deduction }
    public var label: LocalizedText
    public var amount: Double
    public var note: Note?
    public init(label: LocalizedText, amount: Double, note: Note? = nil) {
        self.label = label; self.amount = amount; self.note = note
    }
}

public struct DaySnapshot: Codable, Sendable, Hashable {
    public var day: Int
    public var money: Double
    public var net: Double
    public var debt: Double
    public var health: Double
    public var morale: Double
    public var education: Double
}

public struct RunState: Codable, Sendable, Equatable {
    public enum Phase: String, Codable, Sendable { case morning, cards, evening, ended }
    public struct PendingMult: Codable, Sendable, Hashable { public var day: Int; public var mult: [String: Double] }
    public struct Scheduled: Codable, Sendable, Hashable { public var day: Int; public var card: String }
    public struct Pending: Codable, Sendable, Hashable { public var card: String; public var option: String }
    public struct DayStart: Codable, Sendable, Hashable {
        public var money: Double
        public var net: Double
        public var debt: Double
        public var stats: Stats
    }
    public struct LogEntry: Codable, Sendable, Hashable { public var day: Int; public var card: String; public var option: String }

    public var v: Int = 1
    public var seed: Int
    public var rng: UInt32
    public var day: Int = 0
    public var phase: Phase = .morning
    public var money: Double = 0
    public var savings: Double = 0
    public var deductions: Double = 0
    public var debts = Debts()
    public var stats: Stats
    public var flags: [String] = []
    public var counters: [String: Double] = [:]
    public var plans: Plans
    public var mult = Multipliers()
    public var pendingMults: [PendingMult] = []
    public var scheduled: [Scheduled] = []
    public var guaranteed: [String: Int] = [:]
    public var seen: [String: Int] = [:]
    public var queue: [String] = []
    public var current: String? = nil
    public var shownApplied = false
    public var pending: Pending? = nil
    public var meter: Double
    public var gas: Double
    public var busy: Double = 0
    public var away: Double = 0
    public var orderBonus: Double = 0
    public var extraOrders: Double = 0
    public var bonus: Double
    public var zeroCount = ZeroCount()
    public var ledger: [LedgerLine] = []
    public var dayStart: DayStart
    public var history: [DaySnapshot] = []
    public var ticker: LocalizedText? = nil
    public var momentsUsed: [String] = []
    public var moment: LocalizedText? = nil
    public var tags: [String] = []
    public var lastNote: LocalizedText? = nil
    public var endReason: EndReason? = nil
    public var ending: String? = nil
    public var choices: Int = 0
    public var unranked: Bool
    public var log: [LogEntry] = []
    public var profile = Profile()
    public var adapt: Bool
    public var roomRun: Bool
    /// Keyed by week number.
    public var styleByWeek: [Int: String] = [:]

    init(seed: Int, rng: UInt32, stats: Stats, plans: Plans, meter: Double, gas: Double, bonus: Double,
         unranked: Bool, adapt: Bool, roomRun: Bool) {
        self.seed = seed; self.rng = rng; self.stats = stats; self.plans = plans
        self.meter = meter; self.gas = gas; self.bonus = bonus
        self.unranked = unranked; self.adapt = adapt; self.roomRun = roomRun
        self.dayStart = DayStart(money: 0, net: 0, debt: 0, stats: stats)
    }

    /// Old saves lack `profile`, `styleByWeek`, `adapt` and `roomRun`; they get the same defaults
    /// as TypeScript's `migrateRun`. The adapt default comes from `userInfo[.adaptDefault]`.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        v = try c.decode(Int.self, forKey: .v)
        seed = try c.decode(Int.self, forKey: .seed)
        rng = try c.decode(UInt32.self, forKey: .rng)
        day = try c.decode(Int.self, forKey: .day)
        phase = try c.decode(Phase.self, forKey: .phase)
        money = try c.decode(Double.self, forKey: .money)
        savings = try c.decode(Double.self, forKey: .savings)
        deductions = try c.decode(Double.self, forKey: .deductions)
        debts = try c.decode(Debts.self, forKey: .debts)
        stats = try c.decode(Stats.self, forKey: .stats)
        flags = try c.decode([String].self, forKey: .flags)
        counters = try c.decode([String: Double].self, forKey: .counters)
        plans = try c.decode(Plans.self, forKey: .plans)
        mult = try c.decode(Multipliers.self, forKey: .mult)
        pendingMults = try c.decode([PendingMult].self, forKey: .pendingMults)
        scheduled = try c.decode([Scheduled].self, forKey: .scheduled)
        guaranteed = try c.decode([String: Int].self, forKey: .guaranteed)
        seen = try c.decode([String: Int].self, forKey: .seen)
        queue = try c.decode([String].self, forKey: .queue)
        current = try c.decodeIfPresent(String.self, forKey: .current)
        shownApplied = try c.decode(Bool.self, forKey: .shownApplied)
        pending = try c.decodeIfPresent(Pending.self, forKey: .pending)
        meter = try c.decode(Double.self, forKey: .meter)
        gas = try c.decode(Double.self, forKey: .gas)
        busy = try c.decode(Double.self, forKey: .busy)
        away = try c.decode(Double.self, forKey: .away)
        orderBonus = try c.decode(Double.self, forKey: .orderBonus)
        extraOrders = try c.decode(Double.self, forKey: .extraOrders)
        bonus = try c.decode(Double.self, forKey: .bonus)
        zeroCount = try c.decode(ZeroCount.self, forKey: .zeroCount)
        ledger = try c.decode([LedgerLine].self, forKey: .ledger)
        dayStart = try c.decode(DayStart.self, forKey: .dayStart)
        history = try c.decode([DaySnapshot].self, forKey: .history)
        ticker = try c.decodeIfPresent(LocalizedText.self, forKey: .ticker)
        momentsUsed = try c.decode([String].self, forKey: .momentsUsed)
        moment = try c.decodeIfPresent(LocalizedText.self, forKey: .moment)
        tags = try c.decode([String].self, forKey: .tags)
        lastNote = try c.decodeIfPresent(LocalizedText.self, forKey: .lastNote)
        endReason = try c.decodeIfPresent(EndReason.self, forKey: .endReason)
        ending = try c.decodeIfPresent(String.self, forKey: .ending)
        choices = try c.decode(Int.self, forKey: .choices)
        unranked = try c.decode(Bool.self, forKey: .unranked)
        log = try c.decode([LogEntry].self, forKey: .log)
        profile = try c.decodeIfPresent(Profile.self, forKey: .profile) ?? Profile()
        adapt = try c.decodeIfPresent(Bool.self, forKey: .adapt) ?? (decoder.userInfo[.adaptDefault] as? Bool ?? true)
        roomRun = try c.decodeIfPresent(Bool.self, forKey: .roomRun) ?? false
        styleByWeek = try c.decodeIfPresent([Int: String].self, forKey: .styleByWeek) ?? [:]
    }
}

extension CodingUserInfoKey {
    public static let adaptDefault = CodingUserInfoKey(rawValue: "GameCore.adaptDefault")!
}

public struct OptionView: Codable, Sendable, Hashable, Identifiable {
    public var id: String
    public var label: LocalizedText
    public var cost: Double
    public var income: Double
    public var affordable: Bool
    public var needsBorrow: Bool
    public var arrows: [StatKey: Double]
    public var hidden: Bool
}

public struct CardView: Codable, Sendable, Hashable, Identifiable {
    public var id: String
    public var kind: CardKind
    public var icon: String
    public var who: Member
    public var title: LocalizedText
    public var text: LocalizedText
    public var options: [OptionView]
    public var vars: [String: Double]
    public var aiGenerated: Bool?
}

public struct ChoiceResult: Codable, Sendable, Hashable {
    public var note: LocalizedText?
    public var borrow: Bool
    public var ended: Bool
    public var spent: Double
    public var gained: Double
    public var deltas: Stats
}

public struct DayResult: Codable, Sendable, Hashable {
    public var ledger: [LedgerLine]
    public var income: Double
    public var spent: Double
    public var deltas: Stats
    public var debtDelta: Double
    public var moment: LocalizedText?
    public var ended: Bool
}
