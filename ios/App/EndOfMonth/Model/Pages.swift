import Foundation

/// What each screen shows, already localised. Views read these and never touch the run itself.
enum Page: Equatable, Sendable {
    case title(TitlePage)
    case morning(MorningPage)
    case card(CardPage)
    case note(NotePage)
    case evening(EveningPage)
    case ending(EndingPage)
    case multi(MultiPage)
    case join(JoinPage)
    case wait(WaitPage)
    case shared(SharedPage)

    var name: String {
        switch self {
        case .title: "title"
        case .morning: "morning"
        case .card: "card"
        case .note: "note"
        case .evening: "evening"
        case .ending: "ending"
        case .multi: "multi"
        case .join: "join"
        case .wait: "wait"
        case .shared: "shared"
        }
    }

    /// In-run screens fold away so the whole scene shows.
    var foldable: Bool {
        switch self {
        case .morning, .card, .note, .evening: true
        case .title, .ending, .multi, .join, .wait, .shared: false
        }
    }
}

struct TitlePage: Equatable, Sendable {
    /// "Day 4 of 30" when a month is in progress.
    var continueDay: String?
    var intro: String
    var best: String?
    /// False until the game content has loaded.
    var ready: Bool
}

struct FamilyLine: Equatable, Sendable {
    var who: String?
    var text: String
    /// Written live by the server's model; scripted lines carry no tag.
    var ai = false
    /// Live lines are on, so room is kept for a reply and its tag.
    var live = false
}

struct MultiPage: Equatable, Sendable {
    var error: String?
    var busy: Bool
}

struct JoinPage: Equatable, Sendable {
    var code: String
    var error: String?
    var busy: Bool
}

struct RosterRow: Equatable, Sendable, Identifiable {
    var id: String
    var name: String
    var floor: String
    var isMe: Bool
    var connected: Bool
}

struct WaitPage: Equatable, Sendable {
    var code: String
    var name: String
    var floor: String?
    var roster: [RosterRow]
    var count: String
    /// "Waiting for the host", "You opened this room", "Connecting"…
    var message: String
    var canStart: Bool
    var busy: Bool
    var error: String?
    var retry: Bool
    /// The room finished without this player, who may still play.
    var canPlay: Bool
}

struct SharedPage: Equatable, Sendable {
    var error: String?
}

struct BoardRow: Equatable, Sendable, Identifiable {
    var id: String
    var rank: String
    var name: String
    var status: String
    var points: String
    var isMe: Bool
    var ranked: Bool
    var rentUnpaid: Bool
    var first: Bool
}

struct Board: Equatable, Sendable {
    var title: String
    var rows: [BoardRow]
    var note: String?
}

struct MorningPage: Equatable, Sendable {
    var title: String
    var date: String
    var wallet: String
    var ticker: FamilyLine?
}

struct ArrowHint: Equatable, Sendable, Identifiable {
    var id: String { icon }
    var icon: String
    var name: String
    var up: Bool
    var strong: Bool
}

struct MoneyHint: Equatable, Sendable {
    enum Kind: Sendable { case cost, gain, free, daily }
    var kind: Kind
    var text: String
}

struct OptionRow: Equatable, Sendable, Identifiable {
    var id: String
    var number: String
    var label: String
    var money: MoneyHint?
    var arrows: [ArrowHint]
    var hidden: Bool
    var needsBorrow: Bool
    var enabled: Bool
}

struct CardPage: Equatable, Sendable {
    var cardID: String
    var kind: String
    var kindLabel: String?
    var who: String
    var day: String
    var dayTitle: String
    var icon: String
    var title: String
    var text: String
    var aiGenerated: Bool
    var reaction: FamilyLine?
    var options: [OptionRow]
    /// Teach the arrows and "?" on the first card only.
    var showHint: Bool
}

struct Delta: Equatable, Sendable, Identifiable {
    var id: String { icon }
    var icon: String
    var name: String
    var text: String
    var good: Bool
}

struct NotePage: Equatable, Sendable {
    var title: String
    var choice: String?
    var note: String?
    var deltas: [Delta]
    var button: String
    var reaction: FamilyLine?
}

struct LedgerRow: Equatable, Sendable, Identifiable {
    enum Kind: Sendable { case income, spend, notebook, short, deduction }
    var id: Int
    var label: String
    var tag: String?
    var amount: String
    var kind: Kind
}

struct EveningPage: Equatable, Sendable {
    var title: String
    var income: String
    var spent: String
    var rows: [LedgerRow]
    var deltas: [Delta]
    var moment: FamilyLine?
    var reaction: FamilyLine?
    var line: FamilyLine
    var button: String
    /// The room's weekly reading is being fetched.
    var reading: String?
}

struct SumRow: Equatable, Sendable, Identifiable {
    var id: Int
    var label: String
    var value: String
    var penalty = false
}

struct StatLine: Equatable, Sendable, Identifiable {
    var id: String { icon }
    var icon: String
    var name: String
    var value: Int
}

struct FactRow: Equatable, Sendable, Identifiable {
    var id: String
    var text: String
    var source: String
    var url: URL?
}

struct EndingPage: Equatable, Sendable {
    var tone: String
    var eyebrow: String
    var title: String
    var text: String
    var letter: FamilyLine
    var reading: String?
    var net: String
    var netNegative: Bool
    var rows: [SumRow]
    var stats: [StatLine]
    var scoreTotal: String
    var scoreRows: [SumRow]
    var scoreNotes: [String]
    var rentUnpaid: Bool
    var facts: [FactRow]
    var seedLine: String
    var board: Board?
}

struct HUDState: Equatable, Sendable {
    var dayTitle: String
    var date: String
    var money: Int
    var stats: [StatLine]
    var debt: Int
    var room: RoomChip?
}

struct RoomChip: Equatable, Sendable {
    var text: String
    var linked: Bool
    var offline: String
    /// Set once the room has closed, in place of the room line.
    var closed: String?
}
