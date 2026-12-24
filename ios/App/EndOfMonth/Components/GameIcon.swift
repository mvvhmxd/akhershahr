import SwiftUI

/// The icon names used by the content tables and the HUD, drawn with SF Symbols where one fits.
enum GameIconCatalog {
    static let symbols: [String: String] = [
        "microbus": "bus.fill", "food": "fork.knife", "coin": "banknote.fill", "pill": "pills.fill",
        "fever": "medical.thermometer.fill", "house": "house.fill", "ration": "basket.fill",
        "meter": "gauge.with.dots.needle.bottom.50percent", "bolt": "bolt.fill", "gas": "flame.fill",
        "school": "graduationcap.fill", "book": "book.fill", "notebook": "list.clipboard.fill",
        "briefcase": "briefcase.fill", "phone": "iphone", "people": "person.2.fill", "water": "drop.fill",
        "heart": "heart.fill", "wifi": "wifi", "tv": "tv.fill", "ball": "soccerball", "boat": "sailboat.fill",
        "cake": "birthday.cake.fill", "clock": "clock.fill", "fuel": "fuelpump.fill", "shirt": "tshirt.fill",
        "shoe": "shoe.fill", "washer": "washer.fill", "zero": "exclamationmark.triangle.fill",
        "health": "heart.fill", "morale": "face.smiling.inverse", "education": "book.fill",
        "debt": "creditcard.fill", "sun": "sun.max.fill", "moon": "moon.stars.fill",
    ]
    /// Game icons with no matching symbol, kept as template vectors in the asset catalog.
    static let vectors: Set<String> = ["wedding", "ring"]

    static func covers(_ name: String) -> Bool { symbols[name] != nil || vectors.contains(name) }
}

/// A game icon, sized by the surrounding font and tinted by the foreground style. Unknown names show the coin.
struct GameIcon: View {
    let name: String
    @ScaledMetric(relativeTo: .body) private var vectorSide: CGFloat = 20

    var body: some View {
        if GameIconCatalog.vectors.contains(name) {
            Image("Icons/\(name)").resizable().scaledToFit().frame(width: vectorSide, height: vectorSide)
        } else {
            Image(systemName: GameIconCatalog.symbols[name] ?? "banknote.fill")
                .symbolRenderingMode(.hierarchical)
        }
    }
}
