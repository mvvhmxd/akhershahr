import SwiftUI
import GameCore

/// One family stat: icon, bar and number. Low values add a warning mark as well as turning red.
struct StatMeter: View {
    let icon: String
    let name: String
    let value: Int
    let lang: Lang
    var showsName = false

    @State private var change = 0
    @State private var changeID = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var color: Color { value < 25 ? .danger : value < 50 ? .amber : .money }

    var body: some View {
        HStack(spacing: 4) {
            GameIcon(name: icon)
                .foregroundStyle(color)
                .symbolEffect(.bounce, value: reduceMotion ? 0 : changeID)
            if showsName { Text(name).font(.subheadline).frame(minWidth: 80, alignment: .leading) }
            GeometryReader { proxy in
                Capsule().fill(Color.primary.opacity(0.12))
                    .overlay(alignment: .leading) {
                        Capsule().fill(color)
                            .frame(width: proxy.size.width * CGFloat(max(2, min(100, value))) / 100)
                    }
                    .animation(reduceMotion ? nil : .game, value: value)
            }
            .frame(height: 7)
            .frame(minWidth: 16)
            HStack(spacing: 1) {
                if value < 25 { Image(systemName: "exclamationmark").font(.caption2.weight(.black)) }
                Text(Format.num(value, lang)).monospacedDigit()
                    .contentTransition(reduceMotion ? .opacity : .numericText(value: Double(value)))
                    .animation(.snappy, value: value)
            }
            .font(.footnote.weight(.semibold))
            .foregroundStyle(value < 25 ? Color.danger : .primary)
            .fixedSize()
        }
        .overlay(alignment: .bottom) {
            if change != 0 {
                Text(Format.signed(Double(change), lang))
                    .font(.caption.weight(.bold))
                    .foregroundStyle(change > 0 ? Color.money : .danger)
                    .padding(.horizontal, 6)
                    .background(Color.card, in: Capsule())
                    .offset(y: 16)
                    .transition(.opacity)
                    .accessibilityHidden(true)
            }
        }
        .onChange(of: value) { old, new in
            withAnimation { change = new - old }
            changeID += 1
        }
        .task(id: changeID) {
            guard change != 0 else { return }
            try? await Task.sleep(for: .seconds(1.6))
            if !Task.isCancelled { withAnimation { change = 0 } }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(name)
        .accessibilityValue(Format.num(value, lang))
    }
}
