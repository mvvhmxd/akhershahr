import SwiftUI
import GameCore

/// A money figure that rolls to its new value. The animation stays inside this view, and it flashes
/// an arrow and colour on change so a gain or a loss is visible without relying on colour alone.
struct MoneyText: View {
    let value: Int
    let lang: Lang
    var font: Font
    var color: Color = .money

    private enum Trend { case up, down }
    @State private var trend: Trend?
    @State private var flash = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 4) {
            Text(Format.money(Double(value), lang))
                .font(font)
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .foregroundStyle(trend == .down ? Color.danger : color)
                .contentTransition(reduceMotion ? .opacity : .numericText(value: Double(value)))
                .animation(.snappy(duration: 0.7), value: value)
            if let trend {
                Image(systemName: trend == .down ? "arrow.down" : "arrow.up")
                    .font(.footnote.weight(.bold))
                    .foregroundStyle(trend == .down ? Color.danger : .money)
                    .transition(.opacity)
                    .accessibilityHidden(true)
            }
        }
        .onChange(of: value) { old, new in
            trend = new < old ? .down : .up
            flash += 1
        }
        .task(id: flash) {
            guard trend != nil else { return }
            try? await Task.sleep(for: .seconds(1.4))
            if !Task.isCancelled { withAnimation { trend = nil } }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Format.money(Double(value), lang))
        .accessibilityAddTraits(.updatesFrequently)
    }
}
