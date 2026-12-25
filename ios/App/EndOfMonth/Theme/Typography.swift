import CoreText
import SwiftUI
import GameCore

/// Lalezar (Arabic title, headings and big money figure); everything else uses system text styles.
enum Typography {
    static let lalezar = "Lalezar-Regular"

    /// Registers the bundled font. Safe to call more than once.
    static func register(bundle: Bundle = .main) {
        guard let url = bundle.url(forResource: "Lalezar-Regular", withExtension: "woff2") else { return }
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }

    /// A heading face that scales with Dynamic Type: Lalezar in Arabic, heavy rounded SF in English.
    static func display(_ size: CGFloat, relativeTo style: Font.TextStyle, lang: Lang) -> Font {
        lang == .ar
            ? .custom(lalezar, size: size, relativeTo: style)
            : .system(style, design: .rounded, weight: .heavy)
    }
}
