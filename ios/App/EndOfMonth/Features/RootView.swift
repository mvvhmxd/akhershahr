import SwiftUI
import GameCore
import GameStage

struct RootView: View {
    let model: GameModel
    @Environment(\.scenePhase) private var scenePhase
    @State private var stageReady = false

    var body: some View {
        GeometryReader { geometry in
            // Wide: the panel stands beside the scene. Tall: it sits along the bottom.
            let wide = geometry.size.width > geometry.size.height && geometry.size.width >= 600
            let side = wide ? min(440, max(320, geometry.size.width * 0.46)) : 0
            let hudHeight = model.hud == nil ? 0 : model.hudHeight
            ZStack {
                // One 3D view at a time: the building on the room screens, the apartment everywhere else.
                if stageReady, !model.lobbyVisible {
                    StageBackdrop(model: model, safe: geometry.safeAreaInsets, side: side)
                }
                if model.lobbyVisible {
                    BuildingBackdrop(floors: model.lobbyFloors,
                                     topInset: geometry.safeAreaInsets.top,
                                     bottomInset: wide ? geometry.safeAreaInsets.bottom : geometry.safeAreaInsets.bottom + model.panelHeight,
                                     leadingInset: wide ? geometry.safeAreaInsets.leading + side : 0)
                        .ignoresSafeArea()
                }
                HUDView(model: model)
                    .onHeightChange { model.hudHeight = $0 }
                    .frame(maxWidth: wide ? max(0, geometry.size.width - side) : Metrics.readingWidth)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: wide ? .topTrailing : .top)
                // One view in both layouts, so turning the device keeps what was typed and scrolled.
                PanelHost(model: model, side: wide, topInset: wide ? 0 : hudHeight)
                    .frame(width: wide ? side : nil)
                    .frame(maxWidth: wide ? nil : Metrics.readingWidth)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: wide ? .leading : .bottom)
            }
        }
        .background(Color.paper2.ignoresSafeArea())
        .modifier(AppEnvironment(lang: model.lang))
        .sheet(item: Bindable(model).sheet) { sheet in
            Group {
                switch sheet {
                case .menu: MenuView(model: model, path: [])
                case .credits: MenuView(model: model, path: [.credits])
                case .share(let items): ShareSheet(items: items).presentationDetents([.medium, .large])
                }
            }
            .modifier(AppEnvironment(lang: model.lang))
        }
        .fullScreenCoverIfAvailable(isPresented: Bindable(model).hosting) {
            if let host = HostCenter.shared.host {
                HostView(host: host, controlsOnly: HostCenter.shared.secondScreens > 0) { model.hosting = false }
                    .modifier(AppEnvironment(lang: model.lang))
            }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: model.tapCount)
        .task {
            // The first frame is on screen before content, 3D or audio are touched.
            await Task.yield()
            await model.start()
            stageReady = true
        }
        .onOpenURL { url in if let link = GameLink(url: url) { model.open(link) } }
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
            if let url = activity.webpageURL, let link = GameLink(url: url) { model.open(link) }
        }
        .onChange(of: scenePhase) { _, phase in model.scenePhaseChanged(phase) }
    }
}

/// Language direction, locale and the text-size ceiling, also applied to presented sheets.
struct AppEnvironment: ViewModifier {
    let lang: Lang

    func body(content: _ViewModifier_Content<AppEnvironment>) -> some View {
        content
            .environment(\.layoutDirection, lang == .ar ? .rightToLeft : .leftToRight)
            .environment(\.locale, Locale(identifier: lang == .ar ? "ar_EG" : "en_US"))
            .dynamicTypeSize(...Metrics.maxTextSize)
    }
}

/// The 3D scene. Its own view so only stage or inset changes redraw it.
private struct StageBackdrop: View {
    let model: GameModel
    let safe: EdgeInsets
    /// Width of the panel beside the scene, or zero when it is at the bottom.
    let side: CGFloat

    var body: some View {
        StageView(state: model.stage,
                  topInset: safe.top + (model.hud == nil ? 0 : model.hudHeight),
                  bottomInset: safe.bottom + (side > 0 ? 0 : model.panelHeight),
                  leadingInset: side > 0 ? safe.leading + side : 0)
            .ignoresSafeArea()
            .accessibilityHidden(true)
    }
}

extension View {
    func fullScreenCoverIfAvailable<Cover: View>(isPresented: Binding<Bool>, @ViewBuilder content: @escaping () -> Cover) -> some View {
        #if os(iOS)
        fullScreenCover(isPresented: isPresented, content: content)
        #else
        sheet(isPresented: isPresented, content: content)
        #endif
    }
}
