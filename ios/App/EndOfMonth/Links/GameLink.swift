import Foundation
import GameCore
import GameNet

/// A shared month or a room, read from a web link, the app's own scheme, or typed text.
enum GameLink: Equatable, Sendable {
    case seed(Int)
    case room(String)

    /// `https://<site>/?seed=N`, `?room=CODE`, `akhershahr://seed/N` or `akhershahr://room/CODE`.
    @MainActor
    init?(url: URL) {
        let parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
        switch parts?.scheme?.lowercased() {
        case "akhershahr":
            let value = url.lastPathComponent
            switch parts?.host?.lowercased() {
            case "seed": guard let seed = normalizeSeed(value) else { return nil }; self = .seed(seed)
            case "room": guard let code = RoomClient.normalizedCode(value) else { return nil }; self = .room(code)
            default: return nil
            }
        case "https", "http":
            guard parts?.host?.lowercased() == AppConfig.siteURL.host() else { return nil }
            let items = parts?.queryItems ?? []
            if let raw = items.first(where: { $0.name == "room" })?.value, let code = RoomClient.normalizedCode(raw) {
                self = .room(code)
            } else if let raw = items.first(where: { $0.name == "seed" })?.value, let seed = normalizeSeed(raw) {
                self = .seed(seed)
            } else {
                return nil
            }
        default:
            return nil
        }
    }

    /// What someone types or pastes: a month number, or a message with a game link in it.
    @MainActor
    init?(text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        for word in trimmed.split(whereSeparator: \.isWhitespace) {
            if word.contains("://"), let url = URL(string: String(word)), let link = GameLink(url: url) {
                self = link
                return
            }
        }
        // Arabic-Indic digits are what an Arabic keyboard types.
        let latin = String(trimmed.map { c in c.wholeNumberValue.map { Character(String($0)) } ?? c })
        guard !latin.isEmpty, latin.allSatisfy(\.isNumber), let seed = normalizeSeed(latin) else { return nil }
        self = .seed(seed)
    }
}
