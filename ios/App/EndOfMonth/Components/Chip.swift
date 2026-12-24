import SwiftUI

/// A small labelled value. The icon or sign carries the meaning along with the colour.
struct Chip: View {
    enum Tone {
        case cost, gain, neutral, warn, deduct

        var foreground: Color {
            switch self {
            case .cost: .danger
            case .gain: .money
            case .neutral: .inkSoft
            case .warn: .warn
            case .deduct: .deduct
            }
        }
    }

    let text: String
    var symbol: String?
    var tone: Tone = .neutral

    var body: some View {
        HStack(spacing: 4) {
            if let symbol { Image(systemName: symbol).imageScale(.small) }
            Text(text).monospacedDigit()
        }
        .font(.footnote.weight(.semibold))
        .foregroundStyle(tone.foreground)
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(tone.foreground.opacity(0.12), in: Capsule())
        .fixedSize(horizontal: false, vertical: true)
    }
}
