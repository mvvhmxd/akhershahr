// Content and state enums plus the content tables. Names follow src/sim/types.ts, with one
// exception: TypeScript's `Text` is `LocalizedText` here so it does not clash with SwiftUI.Text.

public enum Lang: String, Codable, Sendable, CaseIterable { case ar, en }

public struct LocalizedText: Codable, Sendable, Hashable {
    public var ar: String
    public var en: String
    public init(ar: String, en: String) { self.ar = ar; self.en = en }
    public subscript(lang: Lang) -> String { lang == .ar ? ar : en }
}

public enum StatKey: String, Codable, Sendable, CaseIterable, CodingKeyRepresentable { case health, morale, education }
public let STATS: [StatKey] = [.health, .morale, .education]
public enum PriceCategory: String, Codable, Sendable, CaseIterable, CodingKeyRepresentable { case food, transport, energy, gas, medicine, other, fixed }
public let CATEGORIES: [PriceCategory] = PriceCategory.allCases
public enum DebtSource: String, Codable, Sendable, CaseIterable, CodingKeyRepresentable { case brother, grocer, gameya }
public enum Member: String, Codable, Sendable, CaseIterable { case mahmoud, hanan, youssef, mariam, teta, family }
public enum PlanKey: String, Codable, Sendable, CaseIterable, CodingKeyRepresentable { case commute, food, tutoring }
public enum AdaptGroup: String, Codable, Sendable { case family, debt }
public enum CardKind: String, Codable, Sendable { case decision, shock, good, zero, borrow }
public enum EndReason: String, Codable, Sendable { case rent, month }
public enum Tone: String, Codable, Sendable { case good, mixed, hard }

/// One number per family stat (`Record<StatKey, number>`).
public struct Stats: Codable, Sendable, Hashable {
    public var health: Double
    public var morale: Double
    public var education: Double
    public init(health: Double = 0, morale: Double = 0, education: Double = 0) {
        self.health = health; self.morale = morale; self.education = education
    }
    public subscript(key: StatKey) -> Double {
        get { switch key { case .health: health; case .morale: morale; case .education: education } }
        set { switch key { case .health: health = newValue; case .morale: morale = newValue; case .education: education = newValue } }
    }
}

public struct Price: Codable, Sendable, Hashable {
    public var value: Double
    public var unit: String
    public var category: PriceCategory
    public var source: String
}

public struct PlanEffect: Codable, Sendable, Hashable {
    public var price: String?
    public var health: Double?
    public var morale: Double?
    public var education: Double?
    public var late: Double?
    public init(price: String? = nil, health: Double? = nil, morale: Double? = nil, education: Double? = nil, late: Double? = nil) {
        self.price = price; self.health = health; self.morale = morale; self.education = education; self.late = late
    }
    public subscript(key: StatKey) -> Double? {
        switch key { case .health: health; case .morale: morale; case .education: education }
    }
}

/// `Record<PlanKey, string>`: the standing plan chosen for each of the three kinds.
public struct Plans: Codable, Sendable, Hashable {
    public var commute: String
    public var food: String
    public var tutoring: String
    public subscript(key: PlanKey) -> String {
        get { switch key { case .commute: commute; case .food: food; case .tutoring: tutoring } }
        set { switch key { case .commute: commute = newValue; case .food: food = newValue; case .tutoring: tutoring = newValue } }
    }
}

public struct PlanTables: Codable, Sendable {
    public var commute: [String: PlanEffect]
    public var food: [String: PlanEffect]
    public var tutoring: [String: PlanEffect]
    public subscript(key: PlanKey) -> [String: PlanEffect] {
        switch key { case .commute: commute; case .food: food; case .tutoring: tutoring }
    }
}

public struct Config: Codable, Sendable {
    public struct Month: Codable, Sendable {
        public var year: Int
        public var month: Int
        public var days: Int
        public var workdays: [Int]
        public var source: String
    }
    public struct Amount: Codable, Sendable {
        public var value: Double
        public var source: String
    }
    public struct Start: Codable, Sendable {
        public var health: Double
        public var morale: Double
        public var education: Double
        public var meter: Double
        public var gas: Double
    }
    public struct Rules: Codable, Sendable {
        public var drift: Stats
        public var cardsPerDay: [Double]
        public var shockRate: Double
        public var maxCardsPerDay: Int
        public var orderChance: Double
        public var orderProfit: [Double]
        public var bonusDay: Int
        public var bonus: Double
        public var meterDaily: Double
        public var zeroReset: Stats
        public var passiveShortfallPenalty: Double
        public var awayTakeaway: Double
        public var weeklyCreep: Double
    }
    public struct Credit: Codable, Sendable {
        public var brotherMax: Double
        public var grocerMax: Double
        public var ringValue: Double
        public var source: String
    }
    public struct ScoreWeights: Codable, Sendable {
        public var money: Double
        public var stats: Stats
        public var zeroPenalty: Double
        public var source: String
    }
    public struct Adapt: Codable, Sendable {
        public struct Groups: Codable, Sendable {
            public var family: [String]
            public var debt: [String]
        }
        public struct Multiplier: Codable, Sendable {
            public var family: Double
            public var debt: Double
        }
        public var enabled: Bool
        public var startWeek: Int
        public var weekDays: Int
        public var minChoices: Int
        public var minConfidence: Double
        public var groups: Groups
        public var debtOptions: [String]
        public var multipliers: [String: Multiplier]
        public var source: String
    }

    public var month: Month
    public var salary: Amount
    public var dayPay: Amount
    public var start: Start
    public var rules: Rules
    public var credit: Credit
    public var score: ScoreWeights
    public var adapt: Adapt
    public var plans: PlanTables
    public var defaults: Plans
    public var prices: [String: Price]
    public var labels: [String: LocalizedText]

    func label(_ key: String) -> LocalizedText { labels[key] ?? LocalizedText(ar: key, en: key) }
}

/// `number | string | { price, mult?, add? }`
public enum CostSpec: Codable, Sendable, Hashable {
    case amount(Double)
    case key(String)
    case scaled(price: String, mult: Double?, add: Double?)

    private struct Scaled: Codable { var price: String; var mult: Double?; var add: Double? }
    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let n = try? c.decode(Double.self) { self = .amount(n) }
        else if let s = try? c.decode(String.self) { self = .key(s) }
        else { let o = try c.decode(Scaled.self); self = .scaled(price: o.price, mult: o.mult, add: o.add) }
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .amount(let n): try c.encode(n)
        case .key(let s): try c.encode(s)
        case let .scaled(price, mult, add): try c.encode(Scaled(price: price, mult: mult, add: add))
        }
    }
}

/// `string | string[]`
public struct StringList: Codable, Sendable, Hashable {
    public var values: [String]
    public init(_ values: [String]) { self.values = values }
    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let s = try? c.decode(String.self) { values = [s] } else { values = try c.decode([String].self) }
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        if values.count == 1 { try c.encode(values[0]) } else { try c.encode(values) }
    }
}

public final class Cond: Codable, Sendable {
    public let flag: String?
    public let notFlag: String?
    public let tag: String?
    public let plan: PlanKey?
    public let `is`: StringList?
    /// A stat key or one of money, debt, loans, net, day, meter, gas, grocer, brother.
    public let stat: String?
    public let counter: String?
    public let lt: Double?
    public let lte: Double?
    public let gt: Double?
    public let gte: Double?
    public let workday: Bool?
    public let weekday: [Int]?
    public let seen: String?
    public let notSeen: String?
    public let all: [Cond]?
    public let any: [Cond]?
    public let not: Cond?
}

public struct Schedule: Codable, Sendable, Hashable {
    public var card: String
    public var `in`: [Int]
    public var chance: Double?
}

/// `number | 'day'`
public enum Deduction: Codable, Sendable, Hashable {
    case amount(Double)
    case day
    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let n = try? c.decode(Double.self) { self = .amount(n); return }
        guard try c.decode(String.self) == "day" else { throw DecodingError.dataCorruptedError(in: c, debugDescription: "bad deduction") }
        self = .day
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self { case .amount(let n): try c.encode(n); case .day: try c.encode("day") }
    }
}

/// `number | 'all' | 'half'`
public enum RepayAmount: Codable, Sendable, Hashable {
    case amount(Double)
    case all
    case half
    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let n = try? c.decode(Double.self) { self = .amount(n); return }
        switch try c.decode(String.self) {
        case "all": self = .all
        case "half": self = .half
        default: throw DecodingError.dataCorruptedError(in: c, debugDescription: "bad repay amount")
        }
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self { case .amount(let n): try c.encode(n); case .all: try c.encode("all"); case .half: try c.encode("half") }
    }
}

public struct DelayedMult: Codable, Sendable, Hashable {
    public var `in`: Int
    public var mult: [String: Double]
}

/// Maps with `String` keys are the partial records of the TypeScript types (keys are the enum raw values).
public struct Effects: Codable, Sendable, Hashable {
    public var health: Double?
    public var morale: Double?
    public var education: Double?
    public var setStat: [String: Double]?
    public var income: Double?
    public var debt: [String: Double]?
    public var repay: [String: RepayAmount]?
    public var savings: Double?
    public var deduction: Deduction?
    public var set: [String]?
    public var clear: [String]?
    public var tags: [String]?
    public var plan: [String: String]?
    public var schedule: [Schedule]?
    public var mult: [String: Double]?
    public var delayedMult: DelayedMult?
    public var counter: [String: Double]?
    public var meter: Double?
    public var meterSet: Double?
    public var gas: Double?
    public var busy: Double?
    public var away: Double?
    public var orderBonus: Double?
    public var orders: Double?
    public var bonus: Double?
    public var ring: Bool?
    public var end: EndReason?

    public init(health: Double? = nil, morale: Double? = nil, tags: [String]? = nil) {
        self.health = health; self.morale = morale; self.tags = tags
    }
    public subscript(key: StatKey) -> Double? {
        switch key { case .health: health; case .morale: morale; case .education: education }
    }
}

public struct Outcome: Codable, Sendable, Hashable {
    public var chance: Double
    public var effects: Effects?
    public var note: LocalizedText?
}

public struct Option: Codable, Sendable, Identifiable {
    public var id: String
    public var label: LocalizedText
    public var note: LocalizedText?
    public var cost: CostSpec?
    public var effects: Effects?
    public var show: [StatKey]?
    public var when: Cond?
    public var outcomes: [Outcome]?
}

public struct Card: Codable, Sendable, Identifiable {
    public var id: String
    public var kind: CardKind
    public var icon: String
    public var who: Member?
    public var title: LocalizedText
    public var text: LocalizedText
    public var options: [Option]
    public var when: Cond?
    public var days: [Int]?
    public var window: [Int]?
    public var guaranteed: [Int]?
    public var weight: Double?
    public var chance: Double?
    public var `repeat`: Int?
    public var chainOnly: Bool?
    public var critical: Bool?
    public var ticker: LocalizedText?
    public var onShow: Effects?
    public var priority: Int?
    public var aiGenerated: Bool?
}

public struct Moment: Codable, Sendable, Identifiable {
    public var id: String
    public var text: LocalizedText
    public var when: Cond?
    public var weight: Double?
}

public struct Ending: Codable, Sendable, Identifiable {
    public var id: String
    public var title: LocalizedText
    public var text: LocalizedText
    public var when: Cond?
    public var tone: Tone
}

public struct Fact: Codable, Sendable, Identifiable {
    public var id: String
    public var text: LocalizedText
    public var source: String
    public var url: String
}
