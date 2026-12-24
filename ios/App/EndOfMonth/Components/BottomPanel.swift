import SwiftUI
import GameCore

enum PanelDetent: Int, CaseIterable, Sendable {
    case folded, medium, large
}

/// A bottom panel that behaves like a sheet: grabber, detents, and a drag that follows the finger.
/// Only the header drags, so scrolling or folding can never press a choice. Content that is shorter
/// than the detent keeps the panel short; the footer stays pinned above the home indicator.
struct BottomPanel<Content: View, Footer: View>: View {
    @Binding var detent: PanelDetent
    let foldable: Bool
    let lang: Lang
    /// The space the panel may use, from the bottom of the HUD to the bottom safe area.
    let available: CGFloat
    /// Changes when a new screen is shown, to scroll back to the top.
    let pageID: Int
    var mediumFraction: CGFloat = 0.6
    /// A full-height column beside the scene: no detents, nothing to fold.
    var side = false
    var onHeight: (CGFloat) -> Void = { _ in }
    @ViewBuilder let content: () -> Content
    @ViewBuilder let footer: () -> Footer

    @State private var contentHeight: CGFloat = 0
    @State private var footerHeight: CGFloat = 0
    @State private var headerHeight: CGFloat = 28
    @GestureState(resetTransaction: Transaction(animation: .game)) private var drag: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private func height(_ detent: PanelDetent) -> CGFloat {
        let natural = headerHeight + contentHeight + footerHeight
        switch detent {
        case .folded: return headerHeight + 8
        case .medium: return min(natural, available * mediumFraction)
        case .large: return min(natural, available)
        }
    }

    private var folded: Bool { !side && foldable && detent == .folded }

    private var height: CGFloat {
        if side { return available }
        let base = height(foldable ? detent : (detent == .folded ? .medium : detent))
        let low = foldable ? height(.folded) : height(.medium)
        return min(max(base - drag, low), height(.large))
    }

    var body: some View {
        VStack(spacing: 0) {
            if side { Color.clear.frame(height: Metrics.tight) } else { header }
            ScrollViewReader { proxy in
                ScrollView {
                    content()
                        .padding(.horizontal, Metrics.margin)
                        .padding(.bottom, Metrics.spacing)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .onHeightChange { contentHeight = $0 }
                        .id("top")
                }
                .scrollBounceBehavior(.basedOnSize)
                .onChange(of: pageID) { proxy.scrollTo("top", anchor: .top) }
            }
            .opacity(folded && drag == 0 ? 0 : 1)
            .accessibilityHidden(folded)
            .allowsHitTesting(!folded && drag == 0)
            // A hidden card must not answer to the keyboard either.
            .disabled(folded)
            footer()
                .padding(.horizontal, Metrics.margin)
                .padding(.vertical, Metrics.tight)
                .frame(maxWidth: .infinity)
                .onHeightChange { footerHeight = $0 }
                .opacity(folded ? 0 : 1)
                .accessibilityHidden(folded)
                .disabled(folded)
                .frame(height: folded ? 0 : nil)
                .clipped()
        }
        .frame(height: height, alignment: .top)
        .background {
            UnevenRoundedRectangle(topLeadingRadius: side ? 0 : Metrics.panelRadius,
                                   bottomTrailingRadius: side ? Metrics.panelRadius : 0,
                                   topTrailingRadius: Metrics.panelRadius, style: .continuous)
                .fill(Color.paper)
                .shadow(color: .black.opacity(0.2), radius: 12, y: -2)
                .ignoresSafeArea(edges: side ? [.vertical, .leading] : .bottom)
        }
        .animation(reduceMotion ? nil : .game, value: detent)
        .animation(reduceMotion ? nil : .game, value: contentHeight)
        .onChange(of: height) { _, new in if drag == 0 { onHeight(new) } }
        .onChange(of: side) { onHeight(height) }
        .onAppear { onHeight(height) }
    }

    private var header: some View {
        VStack(spacing: 4) {
            Capsule().fill(Color.inkSoft.opacity(0.55)).frame(width: 40, height: 5)
            if foldable {
                Text(detent == .folded ? UIKey.peekShow(lang) : UIKey.peekHide(lang))
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Color.inkSoft)
            }
        }
        .frame(maxWidth: .infinity, minHeight: foldable ? Metrics.target : 20)
        .contentShape(Rectangle())
        .onHeightChange { headerHeight = $0 }
        .onTapGesture { if foldable { detent = detent == .folded ? .medium : .folded } }
        .gesture(dragGesture)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(foldable ? (detent == .folded ? UIKey.peekShow(lang) : UIKey.peekHide(lang)) : "")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { if foldable { detent = detent == .folded ? .medium : .folded } }
        .accessibilityHidden(!foldable)
    }

    private var dragGesture: some Gesture {
        DragGesture(minimumDistance: 6, coordinateSpace: .global)
            .updating($drag) { value, state, _ in state = value.translation.height }
            .onEnded { value in
                let target = height(detent) - value.predictedEndTranslation.height
                let options: [PanelDetent] = foldable ? PanelDetent.allCases : [.medium, .large]
                detent = options.min { abs(height($0) - target) < abs(height($1) - target) } ?? .medium
            }
    }
}

extension View {
    func onHeightChange(_ action: @escaping (CGFloat) -> Void) -> some View {
        onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: action)
    }
}
