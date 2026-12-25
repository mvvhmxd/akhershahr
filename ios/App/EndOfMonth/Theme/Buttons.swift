import SwiftUI

/// Full-width prominent button for the one main action of a screen.
struct PrimaryButton<Label: View>: View {
    let action: () -> Void
    @ViewBuilder let label: () -> Label

    var body: some View {
        Button(action: action) {
            label()
                .font(.headline)
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity, minHeight: 36)
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.roundedRectangle(radius: Metrics.radius))
        .controlSize(.large)
        .tint(.moneyFill)
        .keyboardShortcut(.defaultAction)
    }
}

/// Full-width secondary action.
struct SecondaryButton<Label: View>: View {
    let action: () -> Void
    @ViewBuilder let label: () -> Label

    var body: some View {
        Button(action: action) {
            label()
                .font(.headline)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity, minHeight: 36)
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.roundedRectangle(radius: Metrics.radius))
        .controlSize(.large)
        .tint(.money)
    }
}

/// An option row: a card that dims and shrinks a touch while pressed. Scrolling cancels the press.
struct OptionButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .surface(configuration.isPressed ? .paper2 : .card)
            .overlay {
                RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous)
                    .strokeBorder(Color.primary.opacity(isEnabled ? 0.14 : 0.08), lineWidth: 1)
            }
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.975 : 1)
            .animation(.snappy(duration: 0.15), value: configuration.isPressed)
    }
}
