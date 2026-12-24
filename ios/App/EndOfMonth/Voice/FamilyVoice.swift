import Foundation
import GameCore

/// `src/content/fallbackLines.json` plus the `ai` rules of `config.json` that pick among them.
struct VoiceData: Decodable, Sendable {
    typealias Pool = [String: [String]]
    struct Letter: Decodable, Sendable {
        let open: [String: [String: String]]
        let debt: [String: String]
        let saved: [String: String]
        let hit: [String: String]
        let style: [String: [String: String]]
        let close: [String: String]
    }
    struct Rules: Decodable, Sendable {
        struct Hard: Decodable, Sendable { let minSpend: Double; let minStatDrop: Double; let perDay: Int }
        let hard: Hard
        let keywords: [String: String]
    }

    let reaction: [String: Pool]
    let evening: [String: Pool]
    let letter: Letter
    var rules: Rules?

    enum CodingKeys: String, CodingKey { case reaction, evening, letter }

    static func load(bundle: Bundle = .main) throws -> VoiceData {
        struct ConfigFile: Decodable { let ai: Rules }
        func data(_ name: String) throws -> Data {
            guard let url = bundle.url(forResource: name, withExtension: "json") else { throw CocoaError(.fileNoSuchFile) }
            return try Data(contentsOf: url)
        }
        var voice = try JSONDecoder().decode(VoiceData.self, from: data("fallbackLines"))
        voice.rules = try JSONDecoder().decode(ConfigFile.self, from: data("config")).ai
        return voice
    }
}

/// The scripted family lines, chosen by the same rules as `src/ai/familyVoice.ts`. No network.
struct FamilyVoice: Sendable {
    let data: VoiceData

    static let eveningSpeakers = ["hanan", "mahmoud", "youssef", "teta", "mariam"]

    var reactionsPerDay: Int { data.rules?.hard.perDay ?? 1 }

    /// A choice is "hard" when it cost at least `minSpend` or dropped a family stat by `minStatDrop`.
    func isHardChoice(spent: Double, drops: [Double]) -> Bool {
        guard let hard = data.rules?.hard else { return false }
        return spent >= hard.minSpend || drops.contains { $0 <= -hard.minStatDrop }
    }

    static func eveningSpeaker(day: Int) -> String { eveningSpeakers[abs(day) % eveningSpeakers.count] }

    private func pick(_ pool: VoiceData.Pool?, _ lang: Lang, _ day: Int) -> String {
        guard let lines = pool?[lang.rawValue], !lines.isEmpty else { return "" }
        return lines[abs(day) % lines.count]
    }

    /// A pool by what the choice was about (medicine, school, food, else generic), picked by day.
    func reaction(title: String, label: String, day: Int, lang: Lang) -> String {
        let haystack = "\(title) \(label)".lowercased()
        let type = ["medicine", "school", "food"].first { key in
            guard let pattern = data.rules?.keywords[key] else { return false }
            return haystack.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil
        } ?? "generic"
        return pick(data.reaction[type], lang, day)
    }

    func evening(speaker: String, day: Int, lang: Lang) -> String {
        pick(data.evening[speaker] ?? data.evening["hanan"], lang, day)
    }

    /// The end-of-month letter, assembled from the final numbers.
    func letter(net: Double, debt: Double, stats: [(key: String, name: String, value: Double, zeroed: Bool)],
                style: String?, tone: String, lang: Lang) -> String {
        let letter = data.letter
        let l = lang.rawValue
        let joiner = lang == .ar ? " و" : ", "
        let kept = stats.filter { $0.value >= 50 && !$0.zeroed }.map(\.name)
        let zeroed = stats.filter(\.zeroed).map(\.name)
        var parts = [Format.fill(letter.open[tone]?[l] ?? "", ["net": Format.money(net, lang, signed: true)])]
        if debt > 0 { parts.append(Format.fill(letter.debt[l] ?? "", ["debt": Format.money(debt, lang)])) }
        if !kept.isEmpty { parts.append(Format.fill(letter.saved[l] ?? "", ["stats": kept.joined(separator: joiner)])) }
        if !zeroed.isEmpty { parts.append(Format.fill(letter.hit[l] ?? "", ["stats": zeroed.joined(separator: joiner)])) }
        if let style, let line = letter.style[style]?[l] { parts.append(line) }
        parts.append(letter.close[l] ?? "")
        return parts.joined(separator: " ")
    }
}
