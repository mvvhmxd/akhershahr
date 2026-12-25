import SwiftUI
import GameCore

/// `src/content/credits.json`: every CC BY recording by title, author and licence, then the CC0 thanks.
struct Credits: Decodable, Sendable {
    struct Item: Decodable, Sendable, Identifiable {
        var id: String { url }
        let title: String
        let author: String
        let licence: String
        let url: String
    }
    let attributed: [Item]
    let licenceUrls: [String: String]
    let thanks: [String: [String]]

    static func load(bundle: Bundle = .main) throws -> Credits {
        guard let url = bundle.url(forResource: "credits", withExtension: "json") else { throw CocoaError(.fileNoSuchFile) }
        return try JSONDecoder().decode(Credits.self, from: Data(contentsOf: url))
    }
}

struct CreditsView: View {
    let credits: Credits?
    let lang: Lang

    var body: some View {
        List {
            Section {
                ForEach(credits?.attributed ?? []) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        if let url = URL(string: item.url) {
                            Link("“\(item.title)” by \(item.author)", destination: url)
                        }
                        if let link = credits?.licenceUrls[item.licence], let url = URL(string: link) {
                            Link(item.licence, destination: url).font(.footnote)
                        }
                    }
                    .buttonStyle(.borderless)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .environment(\.layoutDirection, .leftToRight)
                }
            }
            Section {
                ForEach(credits?.thanks[lang.rawValue] ?? [], id: \.self) { line in
                    Text(line).font(.footnote)
                }
                // Fonts and the game's own licence.
                Text(verbatim: "Lalezar © The Lalezar Project Authors, SIL Open Font License 1.1")
                    .font(.footnote)
                    .environment(\.layoutDirection, .leftToRight)
            }
        }
        .navigationTitle(UIKey.creditsTitle(lang))
        .inlineTitle()
    }
}
