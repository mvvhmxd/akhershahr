import SwiftUI
import GameCore

enum MenuRoute: Hashable { case credits }

struct MenuView: View {
    let model: GameModel
    @State var path: [MenuRoute]
    @State private var confirm: Confirm?
    @State private var confirmLeave = false
    @Environment(\.dismiss) private var dismiss

    private enum Confirm: Identifiable { case restart, new; var id: Self { self } }

    var body: some View {
        let lang = model.lang
        NavigationStack(path: $path) {
            Form {
                Section {
                    Button { model.toggleLanguage() } label: { Label(UIKey.language(lang), systemImage: "globe") }
                        .accessibilityIdentifier("menu-language")
                    Toggle(isOn: Binding(get: { !model.muted }, set: { _ in model.toggleMute() })) {
                        Label(UIKey.sound(lang), systemImage: model.muted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                    }
                    NavigationLink(value: MenuRoute.credits) { Label(UIKey.creditsTitle(lang), systemImage: "heart.text.square") }
                }
                Section {
                    Toggle(isOn: Binding(get: { model.liveLines }, set: { _ in model.toggleLiveLines() })) {
                        Label(UIKey.liveLines(lang), systemImage: "sparkles")
                    }
                    .accessibilityIdentifier("live-lines")
                } footer: {
                    Text(UIKey.liveLinesNote(lang))
                }
                if model.inRoom {
                    Section {
                        Button(role: .destructive) { confirmLeave = true } label: {
                            Label(UIKey.leaveRoom(lang), systemImage: "rectangle.portrait.and.arrow.forward")
                        }
                        .accessibilityIdentifier("leave")
                    } footer: {
                        Text(model.seedLine)
                    }
                } else if model.hasRun {
                    Section {
                        Button { confirm = .restart } label: { Label(UIKey.restart(lang), systemImage: "arrow.counterclockwise") }
                            .accessibilityIdentifier("restart")
                        Button { confirm = .new } label: { Label(UIKey.again(lang), systemImage: "plus.circle") }
                        Button { model.quit() } label: { Label(UIKey.quit(lang), systemImage: "house") }
                            .accessibilityIdentifier("quit")
                    } footer: {
                        Text(model.seedLine)
                    }
                }
            }
            .confirmationDialog(UIKey.confirmLeave(lang), isPresented: $confirmLeave, titleVisibility: .visible) {
                Button(UIKey.leaveRoom(lang), role: .destructive) { model.leaveRoom() }
                Button(UIKey.cancel(lang), role: .cancel) {}
            } message: {
                Text(UIKey.confirmLeaveMsg(lang))
            }
            .navigationTitle(UIKey.menu(lang))
            .inlineTitle()
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(UIKey.done(lang)) { dismiss() }
                }
            }
            .navigationDestination(for: MenuRoute.self) { _ in
                CreditsView(credits: model.credits, lang: lang)
            }
            .confirmationDialog(confirm == .restart ? UIKey.confirmRestart(lang) : UIKey.confirmNew(lang),
                                isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } }),
                                titleVisibility: .visible, presenting: confirm) { which in
                Button(which == .restart ? UIKey.restart(lang) : UIKey.again(lang), role: .destructive) {
                    if which == .restart { model.restartMonth() } else { model.newMonth() }
                }
                Button(UIKey.cancel(lang), role: .cancel) {}
            } message: { _ in
                Text(UIKey.confirmLose(lang))
            }
        }
    }
}
