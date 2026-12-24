import Foundation
import GameCore

/// The content tables and bundled data, decoded once, off the main thread.
struct GameLibrary: Sendable {
    let content: Content
    let voice: FamilyVoice
    let credits: Credits
    /// Card icon → scene id (`situations.json`), used to pick the ambience.
    let sceneIcons: [String: String]

    static func load(bundle: Bundle = .main) throws -> GameLibrary {
        struct Situations: Decodable { let icons: [String: String] }
        guard let url = bundle.url(forResource: "situations", withExtension: "json") else { throw CocoaError(.fileNoSuchFile) }
        return GameLibrary(
            content: try Content.load(),
            voice: FamilyVoice(data: try VoiceData.load(bundle: bundle)),
            credits: try Credits.load(bundle: bundle),
            sceneIcons: try JSONDecoder().decode(Situations.self, from: Data(contentsOf: url)).icons)
    }
}
