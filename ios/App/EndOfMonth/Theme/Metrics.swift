import SwiftUI

enum Metrics {
    static let margin: CGFloat = 16
    static let spacing: CGFloat = 12
    static let tight: CGFloat = 8
    static let radius: CGFloat = 16
    static let panelRadius: CGFloat = 28
    static let target: CGFloat = 44
    /// The widest the panel and HUD grow on a large screen.
    static let readingWidth: CGFloat = 640
    /// The largest text size the layout is built for.
    static let maxTextSize: DynamicTypeSize = .accessibility2
    /// Extra leading so Arabic diacritics and descenders are never cramped.
    static let arabicLineSpacing: CGFloat = 4
}

extension Animation {
    /// The one spring used between screens and for the panel; interruptible by nature.
    static let game = Animation.spring(response: 0.34, dampingFraction: 0.86)
}
