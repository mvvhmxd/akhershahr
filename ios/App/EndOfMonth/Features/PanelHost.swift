import SwiftUI
import GameCore

/// The bottom panel and whichever screen is in it.
struct PanelHost: View {
    let model: GameModel
    /// Beside the scene (wide layouts) instead of along the bottom.
    var side = false
    /// Room to leave for the HUD above a bottom panel.
    var topInset: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var confirmNew = false
    @State private var code = ""
    @State private var name = ""
    @State private var shared = ""

    var body: some View {
        GeometryReader { geometry in
            VStack(spacing: 0) {
                Spacer(minLength: 0)
                panel(available: geometry.size.height - (side ? 0 : topInset + Metrics.tight))
            }
        }
        .confirmationDialog(UIKey.confirmNew(model.lang), isPresented: $confirmNew, titleVisibility: .visible) {
            Button(UIKey.again(model.lang), role: .destructive) { model.newMonth() }
            Button(UIKey.cancel(model.lang), role: .cancel) {}
        } message: {
            Text(UIKey.confirmLose(model.lang))
        }
        .confirmationDialog(UIKey.confirmNew(model.lang),
                            isPresented: Binding(get: { model.pendingLink != nil }, set: { if !$0 { model.pendingLink = nil } }),
                            titleVisibility: .visible, presenting: model.pendingLink) { link in
            Button(UIKey.play(model.lang), role: .destructive) { model.follow(link) }
            Button(UIKey.cancel(model.lang), role: .cancel) {}
        } message: { _ in
            Text(UIKey.confirmLose(model.lang))
        }
        .onChange(of: model.pageID, initial: true) {
            code = model.codeDraft
            name = model.nameDraft
        }
    }

    private func panel(available: CGFloat) -> some View {
        let page = model.page
        let lang = model.lang
        var fraction: CGFloat = 0.6
        switch page {
        case .card: fraction = 0.76
        case .title, .ending: fraction = 0.9
        case .multi, .join, .shared: fraction = 0.75
        case .wait: fraction = 0.66
        default: break
        }
        return BottomPanel(detent: Bindable(model).detent, foldable: page.foldable, lang: lang, available: available,
                           pageID: model.pageID, mediumFraction: fraction, side: side, onHeight: { model.panelHeight = $0 }) {
            screen(page, lang)
                .id(model.pageID)
                .transition(reduceMotion ? .opacity : .asymmetric(
                    insertion: .offset(y: 24).combined(with: .opacity), removal: .opacity))
        } footer: {
            footer(page, lang)
        }
    }

    @ViewBuilder
    private func screen(_ page: Page, _ lang: Lang) -> some View {
        switch page {
        case .title(let data): TitleView(model: model, data: data, lang: lang)
        case .morning(let data): MorningView(data: data, lang: lang)
        case .card(let data): DecisionCardView(model: model, data: data, lang: lang)
        case .note(let data): NoteView(data: data, lang: lang)
        case .evening(let data): EveningView(data: data, lang: lang)
        case .ending(let data): EndingView(data: data, lang: lang)
        case .multi(let data): MultiplayerView(model: model, data: data, lang: lang, code: $code)
        case .join(let data): JoinView(model: model, data: data, lang: lang, name: $name)
        case .wait(let data): WaitView(model: model, data: data, lang: lang)
        case .shared(let data): SharedMonthView(model: model, data: data, lang: lang, text: $shared)
        }
    }

    @ViewBuilder
    private func footer(_ page: Page, _ lang: Lang) -> some View {
        switch page {
        case .title(let data):
            VStack(spacing: Metrics.tight) {
                if let day = data.continueDay {
                    PrimaryButton { model.continueMonth() } label: {
                        VStack(spacing: 0) {
                            Text(UIKey.continue(lang))
                            Text(day).font(.footnote)
                        }
                    }
                    .accessibilityIdentifier("continue")
                    SecondaryButton { confirmNew = true } label: { singleLabel(lang) }
                        .accessibilityIdentifier("new")
                } else {
                    PrimaryButton { model.newMonth() } label: { singleLabel(lang) }
                        .accessibilityIdentifier("new")
                }
                SecondaryButton { model.openMultiplayer() } label: {
                    VStack(spacing: 0) {
                        Text(UIKey.multiplayer(lang))
                        Text(UIKey.upToPlayers(lang, ["n": Format.num(8, lang)])).font(.footnote)
                    }
                }
                .accessibilityIdentifier("multiplayer")
            }
            .disabled(!data.ready)
        case .morning:
            PrimaryButton { model.startDay() } label: { Text(UIKey.letsGo(lang)) }
                .accessibilityIdentifier("primary")
        case .card:
            EmptyView()
        case .note(let data):
            PrimaryButton { model.afterNote() } label: { Text(data.button) }
                .accessibilityIdentifier("primary")
        case .evening(let data):
            PrimaryButton { model.sleep() } label: { Text(data.button) }
                .disabled(data.reading != nil)
                .accessibilityIdentifier("primary")
        case .ending:
            VStack(spacing: Metrics.tight) {
                PrimaryButton { model.share() } label: {
                    Label(UIKey.share(lang), systemImage: "square.and.arrow.up")
                }
                .disabled(model.preparingShare)
                if model.inRoom {
                    SecondaryButton { model.leaveRoom() } label: { Text(UIKey.leaveRoom(lang)) }
                        .accessibilityIdentifier("leave")
                } else {
                    HStack(spacing: Metrics.tight) {
                        SecondaryButton { model.restartMonth() } label: { Text(UIKey.replay(lang)) }
                        SecondaryButton { model.newMonth() } label: { Text(UIKey.again(lang)) }
                            .accessibilityIdentifier("new")
                    }
                }
            }
        case .multi:
            PrimaryButton { model.submitCode(code) } label: { Text(UIKey.joinBtn(lang)) }
                .accessibilityIdentifier("primary")
        case .join(let data):
            PrimaryButton { Task { await model.join(name: name) } } label: { Text(UIKey.joinBtn(lang)) }
                .disabled(data.busy || name.trimmingCharacters(in: .whitespaces).isEmpty)
                .accessibilityIdentifier("primary")
        case .wait(let data):
            VStack(spacing: Metrics.tight) {
                if data.canStart {
                    PrimaryButton { model.startRoom() } label: { Text(UIKey.hostStartPhone(lang)) }
                        .disabled(data.busy)
                        .accessibilityIdentifier("primary")
                }
                if data.retry {
                    PrimaryButton { model.rejoin() } label: { Text(UIKey.retry(lang)) }
                }
                SecondaryButton { model.leaveRoom() } label: { Text(UIKey.leaveRoom(lang)) }
                    .accessibilityIdentifier("leave")
            }
        case .shared:
            PrimaryButton { model.submitShared(shared) } label: { Text(UIKey.play(lang)) }
                .accessibilityIdentifier("primary")
        }
    }

    private func singleLabel(_ lang: Lang) -> some View {
        VStack(spacing: 0) {
            Text(UIKey.singlePlayer(lang))
            Text(UIKey.newMonth(lang)).font(.footnote)
        }
    }
}
