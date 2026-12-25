import SwiftUI
import GameCore

/// The title of a form-like screen, with a way back.
struct ScreenHeader: View {
    let title: String
    let lang: Lang
    var back: (() -> Void)?

    var body: some View {
        HStack(spacing: Metrics.tight) {
            if let back {
                Button(action: back) {
                    Image(systemName: "chevron.backward")
                        .font(.title3.weight(.semibold))
                        .frame(width: Metrics.target, height: Metrics.target)
                        .contentShape(Rectangle())
                }
                .tint(.primary)
                .accessibilityLabel(UIKey.back(lang))
            }
            Text(title)
                .font(Typography.display(28, relativeTo: .title2, lang: lang))
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
        }
    }
}

struct ErrorLine: View {
    let text: String?

    var body: some View {
        if let text {
            Label(text, systemImage: "exclamationmark.triangle.fill")
                .font(.callout.weight(.semibold))
                .foregroundStyle(Color.danger)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Join a room by its code, or open one from this phone.
struct MultiplayerView: View {
    let model: GameModel
    let data: MultiPage
    let lang: Lang
    @Binding var code: String

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.spacing) {
            ScreenHeader(title: UIKey.multiplayer(lang), lang: lang) { model.back() }
            Text(UIKey.multiHint(lang)).font(.callout).foregroundStyle(Color.inkSoft)
            VStack(alignment: .leading, spacing: 6) {
                Text(UIKey.roomCodeLabel(lang)).font(.footnote.weight(.semibold))
                TextField("KQRT", text: $code)
                    .font(.title.weight(.bold).monospaced())
                    .latinEntry(capitals: true)
                    .onSubmit { model.submitCode(code) }
                    .fieldChrome()
                    .environment(\.layoutDirection, .leftToRight)
                    .accessibilityLabel(UIKey.roomCodeLabel(lang))
                    .accessibilityIdentifier("code")
            }
            ErrorLine(text: data.error)
            SecondaryButton { model.createRoom() } label: { Text(UIKey.hostHere(lang)) }
                .disabled(data.busy)
                .accessibilityIdentifier("open-room")
        }
    }
}

struct JoinView: View {
    let model: GameModel
    let data: JoinPage
    let lang: Lang
    @Binding var name: String

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.spacing) {
            ScreenHeader(title: UIKey.joinTitle(lang), lang: lang) { model.back() }
            Text(UIKey.roomEyebrow(lang, ["code": data.code])).font(.headline)
            Text(UIKey.joinHint(lang)).font(.callout).foregroundStyle(Color.inkSoft)
            VStack(alignment: .leading, spacing: 6) {
                Text(UIKey.yourName(lang)).font(.footnote.weight(.semibold))
                TextField(UIKey.yourName(lang), text: $name)
                    .font(.title3)
                    .onSubmit { Task { await model.join(name: name) } }
                    .onChange(of: name) { _, new in if new.count > 16 { name = String(new.prefix(16)) } }
                    .fieldChrome()
                    .accessibilityIdentifier("name")
            }
            ErrorLine(text: data.error)
        }
    }
}

/// The lobby: the code large, who is on which floor, and the start button for whoever opened the room.
struct WaitView: View {
    let model: GameModel
    let data: WaitPage
    let lang: Lang

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.spacing) {
            VStack(spacing: 2) {
                Text(UIKey.roomCodeLabel(lang)).font(.footnote.weight(.semibold)).foregroundStyle(Color.inkSoft)
                Text(verbatim: data.code)
                    .font(.system(size: 56, weight: .heavy, design: .monospaced))
                    .minimumScaleFactor(0.5)
                    .lineLimit(1)
                    .environment(\.layoutDirection, .leftToRight)
                    .accessibilityLabel(data.code.map(String.init).joined(separator: " "))
                    .accessibilityIdentifier("room-code")
            }
            .frame(maxWidth: .infinity)
            if let floor = data.floor {
                Text(verbatim: "\(data.name) · \(floor)").font(.headline).frame(maxWidth: .infinity)
            }
            Text(data.message).font(.callout).lineSpacing(Metrics.arabicLineSpacing)
                .fixedSize(horizontal: false, vertical: true)
            ShareLink(item: AppConfig.roomLink(data.code),
                      message: Text(UIKey.roomInvite(lang, ["code": data.code]))) {
                Label(UIKey.shareRoom(lang), systemImage: "square.and.arrow.up")
                    .frame(maxWidth: .infinity, minHeight: Metrics.target)
            }
            .buttonStyle(.bordered)
            if data.canPlay {
                PrimaryButton { model.playLate() } label: { Text(UIKey.playNow(lang)) }
                    .accessibilityIdentifier("room-play-late")
            }
            Text(data.count).font(.subheadline.weight(.bold))
            VStack(spacing: 0) {
                ForEach(data.roster) { row in
                    HStack {
                        Text(verbatim: row.isMe ? "\(row.name) (\(UIKey.you(lang)))" : row.name)
                            .font(.callout.weight(row.isMe ? .bold : .regular))
                        Spacer()
                        if !row.connected {
                            Label(UIKey.hostOffline(lang), systemImage: "wifi.slash").font(.caption).foregroundStyle(Color.warn)
                        }
                        Text(row.floor).font(.subheadline).foregroundStyle(Color.inkSoft)
                    }
                    .padding(.vertical, 8)
                    .accessibilityElement(children: .combine)
                }
            }
            ErrorLine(text: data.error)
        }
    }
}

struct SharedMonthView: View {
    let model: GameModel
    let data: SharedPage
    let lang: Lang
    @Binding var text: String

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.spacing) {
            ScreenHeader(title: UIKey.sharedMonth(lang), lang: lang) { model.back() }
            Text(UIKey.sharedHint(lang)).font(.callout).foregroundStyle(Color.inkSoft)
            TextField(UIKey.sharedField(lang), text: $text)
                .font(.title3)
                .latinEntry(capitals: false)
                .onSubmit { model.submitShared(text) }
                .fieldChrome()
                .accessibilityLabel(UIKey.sharedField(lang))
                .accessibilityIdentifier("shared")
            #if os(iOS)
            // The system's button: the clipboard is read only when it is tapped.
            PasteButton(payloadType: String.self) { strings in
                Task { @MainActor in
                    text = strings.first ?? ""
                    model.submitShared(text)
                }
            }
            .buttonBorderShape(.roundedRectangle(radius: Metrics.radius))
            .frame(minHeight: Metrics.target)
            #endif
            ErrorLine(text: data.error)
        }
    }
}

struct BoardView: View {
    let board: Board
    let lang: Lang

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.tight) {
            Text(board.title)
                .font(Typography.display(24, relativeTo: .title3, lang: lang))
                .accessibilityAddTraits(.isHeader)
            ForEach(board.rows) { row in
                HStack(spacing: Metrics.tight) {
                    Text(row.rank).font(.headline).monospacedDigit().frame(minWidth: 24)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(verbatim: row.isMe ? "\(row.name) (\(UIKey.you(lang)))" : row.name)
                            .font(.callout.weight(.bold))
                        Text(row.status).font(.caption)
                            .foregroundStyle(row.rentUnpaid ? Color.danger : .inkSoft)
                    }
                    Spacer(minLength: Metrics.tight)
                    if row.first { Image(systemName: "crown.fill").foregroundStyle(Color.amber).accessibilityHidden(true) }
                    Text(row.points).font(.headline).monospacedDigit()
                }
                .opacity(row.ranked ? 1 : 0.6)
                .padding(8)
                .background(row.isMe ? Color.money.opacity(0.12) : .clear,
                            in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .accessibilityElement(children: .combine)
            }
            if let note = board.note { Text(note).font(.footnote).foregroundStyle(Color.inkSoft) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Metrics.spacing)
        .surface()
    }
}

extension View {
    func fieldChrome() -> some View {
        textFieldStyle(.plain)
            .padding(.horizontal, Metrics.spacing)
            .frame(minHeight: 52)
            .surface()
            .overlay {
                RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous)
                    .strokeBorder(Color.primary.opacity(0.25), lineWidth: 1)
            }
    }

    @ViewBuilder
    func latinEntry(capitals: Bool) -> some View {
        #if os(iOS)
        keyboardType(.asciiCapable)
            .textInputAutocapitalization(capitals ? .characters : .never)
            .autocorrectionDisabled()
            .submitLabel(.go)
        #else
        self
        #endif
    }
}
