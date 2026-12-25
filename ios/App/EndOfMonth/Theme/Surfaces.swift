import SwiftUI

extension View {
    func inlineTitle() -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }

    /// A solid reading surface with continuous corners (never glass: card text needs a calm background).
    func surface(_ fill: Color = .card, radius: CGFloat = Metrics.radius) -> some View {
        modifier(Surface(fill: fill, radius: radius))
    }

    /// Liquid Glass on iOS 26+, system material before that, solid with Reduce Transparency. For HUD and floating controls.
    func floatingChrome<S: InsettableShape>(_ shape: S) -> some View {
        modifier(FloatingChrome(shape: shape))
    }

    /// The glass button style on iOS 26+, a bordered one before.
    @ViewBuilder
    func floatingButtonStyle() -> some View {
        if #available(iOS 26.0, macOS 26.0, *) {
            buttonStyle(.glass)
        } else {
            buttonStyle(.bordered).background(.regularMaterial, in: Capsule())
        }
    }
}

private struct Surface: ViewModifier {
    let fill: Color
    let radius: CGFloat
    @Environment(\.colorSchemeContrast) private var contrast

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        content
            .background(fill, in: shape)
            .overlay {
                if contrast == .increased { shape.strokeBorder(Color.primary.opacity(0.7), lineWidth: 1) }
            }
    }
}

private struct FloatingChrome<S: InsettableShape>: ViewModifier {
    let shape: S
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var contrast

    func body(content: Content) -> some View {
        Group {
            if reduceTransparency || contrast == .increased {
                content.background(Color.card, in: shape)
            } else if #available(iOS 26.0, macOS 26.0, *) {
                // Tinted so the HUD stays readable over bright, moving scenes in light and dark.
                content.glassEffect(.regular.tint(Color.card.opacity(0.65)), in: shape)
            } else {
                content.background(Color.card.opacity(0.65), in: shape).background(.regularMaterial, in: shape)
            }
        }
        .overlay {
            if contrast == .increased { shape.strokeBorder(Color.primary.opacity(0.7), lineWidth: 1) }
        }
    }
}
