import Foundation

/// The content tables. Immutable in normal use: load once (`Content.shared`) and share.
public struct Content: Sendable {
    public var config: Config
    public var decisions: [Card] { didSet { reindex() } }
    public var events: [Card] { didSet { reindex() } }
    public var tickers: [LocalizedText]
    public var moments: [Moment]
    public var endings: [Ending]
    public var facts: [Fact]
    private var index: [String: Card] = [:]

    public init(config: Config, decisions: [Card], events: [Card], tickers: [LocalizedText],
                moments: [Moment], endings: [Ending], facts: [Fact]) {
        self.config = config; self.decisions = decisions; self.events = events; self.tickers = tickers
        self.moments = moments; self.endings = endings; self.facts = facts
        reindex()
    }

    private mutating func reindex() {
        index = Dictionary((decisions + events).map { ($0.id, $0) }, uniquingKeysWith: { _, last in last })
    }
    func card(_ id: String) -> Card? { index[id] }

    /// All game content from the bundled JSON tables, loaded once.
    public static let shared: Content = {
        do { return try load() } catch { fatalError("GameCore content failed to load: \(error)") }
    }()

    public static func load() throws -> Content {
        struct Moments: Decodable { var tickers: [LocalizedText]; var moments: [Moment] }
        struct Endings: Decodable { var endings: [Ending]; var facts: [Fact] }
        let moments: Moments = try resource("moments")
        let endings: Endings = try resource("endings")
        let decisions: [Card] = try resource("decisions")
        let generated: [Card] = try resource("cards.generated")
        return Content(config: try resource("config"), decisions: decisions + generated, events: try resource("events"),
                       tickers: moments.tickers, moments: moments.moments, endings: endings.endings, facts: endings.facts)
    }
}

func resource<T: Decodable>(_ name: String) throws -> T {
    guard let url = Bundle.module.url(forResource: name, withExtension: "json") else {
        throw GameError.missingResource(name)
    }
    return try JSONDecoder().decode(T.self, from: Data(contentsOf: url))
}

/// The scripted family lines (`fallbackLines.json`).
public struct FallbackLines: Codable, Sendable {
    /// Lines to pick from, by language.
    public typealias Lines = [String: [String]]
    /// The parts the end-of-month letter is put together from: one sentence per language.
    public struct Letter: Codable, Sendable {
        public var open: [String: [String: String]]
        public var debt: [String: String]
        public var saved: [String: String]
        public var hit: [String: String]
        public var style: [String: [String: String]]
        public var close: [String: String]
    }
    public var reaction: [String: Lines]
    public var evening: [String: Lines]
    public var letter: Letter

    public static func load() throws -> FallbackLines { try resource("fallbackLines") }
}
