import Foundation

// Live family lines, with the rules of src/ai/familyVoice.ts. The server holds the AI key.

public enum FamilyLineKind: String, Codable, Sendable {
    case reaction, evening, ticker, moment, letter

    /// src/content/config.json `ai.maxLen`, counted as the web client counts (UTF-16 units).
    var maxLength: Int {
        switch self {
        case .reaction, .evening: 240
        case .ticker: 150
        case .moment: 280
        case .letter: 800
        }
    }
}

/// Facts about the moment. There is deliberately no player name or room code here.
public struct FamilyLineContext: Codable, Equatable, Sendable {
    public var day: Int?
    public var speaker: String?
    public var choiceTitle: String?
    public var choiceLabel: String?
    public var shocks: [String]?
    public var events: [String]?
    public var money: Double?
    public var debt: Double?
    public var stats: RoomStats?
    public var ending: String?
    public var style: String?
    public var hard: Bool?

    public init(day: Int? = nil, speaker: String? = nil, choiceTitle: String? = nil, choiceLabel: String? = nil,
                shocks: [String]? = nil, events: [String]? = nil, money: Double? = nil, debt: Double? = nil,
                stats: RoomStats? = nil, ending: String? = nil, style: String? = nil, hard: Bool? = nil) {
        self.day = day
        self.speaker = speaker
        self.choiceTitle = choiceTitle
        self.choiceLabel = choiceLabel
        self.shocks = shocks
        self.events = events
        self.money = money
        self.debt = debt
        self.stats = stats
        self.ending = ending
        self.style = style
        self.hard = hard
    }

    /// Strings cut to 200, arrays to 6, non-finite numbers dropped, so the server never refuses for size.
    var sanitized: FamilyLineContext {
        func clip(_ s: String) -> String {
            guard s.utf16.count > 200 else { return s }
            var kept = String.UnicodeScalarView()
            var units = 0
            for scalar in s.unicodeScalars {
                units += scalar.utf16.count
                if units > 199 { break }
                kept.append(scalar)
            }
            return String(kept) + "…"
        }
        func finite(_ n: Double?) -> Double? { n.flatMap { $0.isFinite ? $0 : nil } }
        var out = self
        out.speaker = speaker.map(clip)
        out.choiceTitle = choiceTitle.map(clip)
        out.choiceLabel = choiceLabel.map(clip)
        out.shocks = shocks.map { $0.prefix(6).map(clip) }
        out.events = events.map { $0.prefix(6).map(clip) }
        out.money = finite(money)
        out.debt = finite(debt)
        if let s = stats, !(s.health.isFinite && s.morale.isFinite && s.education.isFinite) { out.stats = nil }
        out.ending = ending.map(clip)
        out.style = style.map(clip)
        return out
    }
}

/// Fetches one line of live text. Any failure is nil, so the caller keeps its scripted line.
public actor FamilyLineClient {
    private let http: HTTP
    private let timeout: Duration
    private let recheck: Duration
    private var enabled: Bool?
    private var statusFailedAt: ContinuousClock.Instant?
    private var statusCheck: Task<Bool, Never>?

    public init(baseURL: URL, timeout: Duration = .seconds(3)) {
        self.init(baseURL: baseURL, timeout: timeout, recheck: .seconds(30))
    }

    init(baseURL: URL, timeout: Duration, recheck: Duration) {
        http = HTTP(base: baseURL)
        self.timeout = timeout
        self.recheck = recheck
    }

    deinit { http.session.finishTasksAndInvalidate() }

    /// `language` is "ar" or "en". One deadline covers the status check and the request; no retry.
    public func line(kind: FamilyLineKind, language: String, context: FamilyLineContext) async -> String? {
        let work = Task { await fetch(kind: kind, language: language, context: context) }
        let deadline = Task { [timeout] in
            try await Task.sleep(for: timeout)
            work.cancel()
        }
        defer { deadline.cancel() }
        return await withTaskCancellationHandler { await work.value } onCancel: { work.cancel() }
    }

    private var seconds: TimeInterval { timeout / .seconds(1) }

    private func fetch(kind: FamilyLineKind, language: String, context: FamilyLineContext) async -> String? {
        struct Body: Encodable { var kind: FamilyLineKind; var lang: String; var context: FamilyLineContext }
        struct Answer: Decodable { var text: String; var source: String }
        guard await isEnabled(), !Task.isCancelled,
              let body = try? JSONEncoder().encode(Body(kind: kind, lang: language, context: context.sanitized)),
              let data = try? await http.data(http.request("api/ai/line", body: body, timeout: seconds)),
              !Task.isCancelled,
              let answer = try? JSONDecoder().decode(Answer.self, from: data), answer.source == "ai"
        else { return nil }
        let text = answer.text.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty || text.utf16.count > kind.maxLength ? nil : text
    }

    /// Only a 200 answer is cached. A failure is checked again at most once per `recheck`.
    private func isEnabled() async -> Bool {
        if let enabled { return enabled }
        if let statusCheck { return await statusCheck.value }
        if let statusFailedAt, ContinuousClock.now - statusFailedAt < recheck { return false }
        // Its own task: one caller giving up must not fail the check for the others.
        let request = http.request("api/ai/status", timeout: seconds)
        let check = Task { () -> Bool in
            struct Status: Decodable { var enabled: Bool }
            let load = Task { [http] () -> Bool? in
                guard let data = try? await http.data(request) else { return nil }
                return (try? JSONDecoder().decode(Status.self, from: data))?.enabled
            }
            let deadline = Task { [timeout] in
                try await Task.sleep(for: timeout)
                load.cancel()
            }
            defer { deadline.cancel() }
            return self.settle(await load.value)
        }
        statusCheck = check
        return await check.value
    }

    private func settle(_ answer: Bool?) -> Bool {
        statusCheck = nil
        if let answer { enabled = answer } else { statusFailedAt = .now }
        return answer ?? false
    }
}
