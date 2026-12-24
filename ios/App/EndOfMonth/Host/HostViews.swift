import SwiftUI
import GameCore

/// The host screen on this device: what to show the room, and the buttons that run it.
struct HostView: View {
    let host: HostModel
    /// The board is already on a second screen, so this device only shows the controls.
    var controlsOnly = false
    let close: () -> Void
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        NavigationStack {
            GeometryReader { geometry in
                let wide = geometry.size.width > geometry.size.height
                let layout = wide ? AnyLayout(HStackLayout(spacing: Metrics.margin)) : AnyLayout(VStackLayout(spacing: Metrics.spacing))
                layout {
                    if !controlsOnly, host.stage != .idle {
                        BuildingBackdrop(floors: host.floors)
                            .frame(maxWidth: .infinity, maxHeight: wide ? .infinity : geometry.size.height * 0.34)
                            .clipShape(RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
                    }
                    VStack(spacing: Metrics.spacing) {
                        ScrollView {
                            HostBoard(host: host)
                                .frame(maxWidth: 640)
                                .frame(maxWidth: .infinity)
                        }
                        .scrollBounceBehavior(.basedOnSize)
                        controls
                            .frame(maxWidth: 480)
                    }
                    .frame(maxWidth: .infinity)
                }
                .padding(Metrics.margin)
            }
            .background(Color.paper.ignoresSafeArea())
            .navigationTitle(UIKey.title(host.lang))
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UIKey.done(host.lang), action: close)
                }
            }
        }
        .task { await host.restore() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { host.suspend() } else if phase == .active { host.resume() }
        }
        .keepsScreenAwake()
    }

    @ViewBuilder
    private var controls: some View {
        switch host.stage {
        case .idle:
            PrimaryButton { Task { await host.open() } } label: { Text(UIKey.hostOpen(host.lang)) }
                .disabled(host.busy)
                .accessibilityIdentifier("host-open")
        case .connecting:
            SecondaryButton { host.newRoom() } label: { Text(UIKey.hostNewRoom(host.lang)) }
        case .lobby:
            PrimaryButton { Task { await host.start() } } label: { Text(UIKey.hostStart(host.lang)) }
                .disabled(host.busy || (host.state?.players.isEmpty ?? true))
                .accessibilityIdentifier("host-start")
        case .running:
            SecondaryButton { Task { await host.finish() } } label: {
                Text(host.armed ? UIKey.hostSure(host.lang) : UIKey.hostFinish(host.lang))
                    .foregroundStyle(host.armed ? Color.danger : .money)
            }
            .disabled(host.busy)
            .accessibilityIdentifier("host-finish")
        case .finished:
            SecondaryButton { host.newRoom() } label: { Text(UIKey.hostNewRoom(host.lang)) }
        }
    }
}

/// Code and families before the start, standings during and after. Shared by the device and the second screen.
struct HostBoard: View {
    let host: HostModel
    /// Scales the headline type for a television.
    var big = false

    var body: some View {
        let lang = host.lang
        VStack(spacing: Metrics.spacing) {
            if let code = host.code, host.stage != .idle {
                Text(UIKey.roomEyebrow(lang, ["code": code])).font(.headline).foregroundStyle(Color.inkSoft)
            }
            if !host.linked, host.stage != .idle {
                Label(UIKey.connecting(lang), systemImage: "wifi.slash").font(.callout).foregroundStyle(Color.warn)
            }
            switch host.stage {
            case .idle:
                Text(UIKey.hostIntro(lang)).font(.title3).multilineTextAlignment(.center)
            case .connecting:
                ProgressView()
            case .lobby:
                lobby(lang)
            case .running:
                standings(UIKey.hostStandings(lang), lang)
            case .finished:
                if let winner = host.winner {
                    VStack(spacing: 2) {
                        Text(UIKey.hostTop(lang)).font(.headline)
                        Text(verbatim: winner.name).font(Typography.display(big ? 90 : 48, relativeTo: .largeTitle, lang: lang))
                        Text(winner.points).font(.title2.weight(.bold)).monospacedDigit()
                    }
                    .foregroundStyle(Color.warn)
                    .accessibilityElement(children: .combine)
                }
                if host.revealDone { standings(UIKey.hostFinal(lang), lang) }
            }
            ErrorLine(text: host.error.map { $0(lang) })
        }
        .frame(maxWidth: .infinity)
        .multilineTextAlignment(.center)
    }

    @ViewBuilder
    private func lobby(_ lang: Lang) -> some View {
        Text(UIKey.hostScan(lang)).font(big ? .largeTitle : .title3)
        if let code = host.code {
            Text(verbatim: code)
                .font(.system(size: big ? 180 : 84, weight: .heavy, design: .monospaced))
                .lineLimit(1)
                .minimumScaleFactor(0.4)
                .environment(\.layoutDirection, .leftToRight)
                .accessibilityLabel(code.map(String.init).joined(separator: " "))
                .accessibilityIdentifier("room-code")
            Text(verbatim: "\(UIKey.hostOrOpen(lang)) \(AppConfig.siteURL.host() ?? "")").font(big ? .title2 : .footnote)
            ShareLink(item: AppConfig.roomLink(code), message: Text(UIKey.roomInvite(lang, ["code": code]))) {
                Label(UIKey.shareRoom(lang), systemImage: "square.and.arrow.up")
            }
            .buttonStyle(.bordered)
            .opacity(big ? 0 : 1)
            .frame(height: big ? 0 : nil)
        }
        Text(host.familyCount).font(big ? .title : .headline)
        if let moveIn = host.moveIn {
            Text(moveIn).font(big ? .title : .callout.weight(.semibold)).foregroundStyle(Color.money)
                .transition(.opacity)
        }
        FlowLayout {
            ForEach(host.state?.players ?? []) { player in
                Text(verbatim: player.name)
                    .font(big ? .title2.weight(.bold) : .callout.weight(.bold))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 6)
                    .surface()
            }
        }
    }

    private func standings(_ title: String, _ lang: Lang) -> some View {
        VStack(spacing: Metrics.tight) {
            Text(title).font(Typography.display(big ? 56 : 30, relativeTo: .title, lang: lang))
            ForEach(host.rows) { row in
                HStack(spacing: Metrics.spacing) {
                    Text(row.rank).font(big ? .largeTitle : .title3).monospacedDigit().frame(minWidth: 28)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(verbatim: row.name).font(big ? .title.weight(.bold) : .callout.weight(.bold))
                        Text(([row.floor] + row.tags).joined(separator: " · "))
                            .font(big ? .title3 : .caption)
                            .foregroundStyle(row.rent ? Color.danger : .inkSoft)
                    }
                    Spacer(minLength: Metrics.tight)
                    Text(row.day).font(big ? .title3 : .caption)
                    VStack(spacing: 2) {
                        ForEach(Array(row.stats.enumerated()), id: \.offset) { _, value in
                            ProgressView(value: min(100, max(0, value)), total: 100)
                                .tint(value < 25 ? Color.danger : value < 50 ? Color.amber : Color.money)
                        }
                    }
                    .frame(width: big ? 120 : 44)
                    .accessibilityHidden(true)
                    if row.first { Image(systemName: "crown.fill").foregroundStyle(Color.amber).accessibilityHidden(true) }
                    Text(row.total).font(big ? .largeTitle.weight(.bold) : .headline).monospacedDigit()
                }
                .multilineTextAlignment(.leading)
                .padding(Metrics.spacing)
                .surface()
                .opacity(row.ranked && !row.offline ? 1 : 0.6)
                .accessibilityElement(children: .combine)
            }
        }
        .animation(.game, value: host.rows)
    }
}

extension View {
    /// A screen people are watching must not dim.
    func keepsScreenAwake() -> some View {
        #if os(iOS)
        onAppear { UIApplication.shared.isIdleTimerDisabled = true }
            .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
        #else
        self
        #endif
    }
}
