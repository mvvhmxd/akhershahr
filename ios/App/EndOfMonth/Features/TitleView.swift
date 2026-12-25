import SwiftUI
import GameCore

struct TitleView: View {
    let model: GameModel
    let data: TitlePage
    let lang: Lang
    @Environment(\.dynamicTypeSize) private var typeSize

    private var offersBigScreen: Bool {
        #if os(iOS)
        UIDevice.current.userInterfaceIdiom == .pad || HostCenter.shared.secondScreens > 0
        #else
        false
        #endif
    }

    var body: some View {
        VStack(spacing: Metrics.spacing) {
            HStack {
                Button(UIKey.language(lang)) { model.toggleLanguage() }
                    .floatingButtonStyle()
                    .frame(minHeight: Metrics.target)
                    .accessibilityIdentifier("language")
                Spacer()
                Button { model.toggleMute() } label: {
                    Image(systemName: model.muted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                        .frame(width: 24, height: 24)
                }
                .floatingButtonStyle()
                .frame(minWidth: Metrics.target, minHeight: Metrics.target)
                .accessibilityLabel(UIKey.sound(lang))
                .accessibilityAddTraits(model.muted ? [] : .isSelected)
            }
            .tint(.primary)
            if !typeSize.isAccessibilitySize { CalendarBadge(lang: lang, side: 52) }
            Text(UIKey.title(lang))
                .font(Typography.display(56, relativeTo: .largeTitle, lang: lang))
                .multilineTextAlignment(.center)
                .accessibilityAddTraits(.isHeader)
            Text(UIKey.tagline(lang))
                .font(.headline)
                .multilineTextAlignment(.center)
            VStack(alignment: .leading, spacing: Metrics.tight) {
                Text(data.intro).font(.callout)
                Text(UIKey.how(lang)).font(.subheadline).foregroundStyle(Color.inkSoft)
            }
            .lineSpacing(lang == .ar ? Metrics.arabicLineSpacing : 2)
            .frame(maxWidth: .infinity, alignment: .leading)
            Button { model.openShared() } label: {
                Label(UIKey.playSeed(lang), systemImage: "number")
                    .font(.subheadline.weight(.semibold))
                    .frame(minHeight: Metrics.target)
            }
            .disabled(!data.ready)
            .accessibilityIdentifier("shared-entry")
            if offersBigScreen {
                Button { model.openHost() } label: {
                    Label(UIKey.bigScreen(lang), systemImage: "tv")
                        .font(.subheadline.weight(.semibold))
                        .frame(minHeight: Metrics.target)
                }
                .disabled(!data.ready)
                .accessibilityIdentifier("big-screen")
            }
            if let best = data.best {
                Text(best).font(.subheadline.weight(.semibold))
            }
            VStack(spacing: 0) {
                Text(UIKey.credits(lang)).font(.footnote).foregroundStyle(Color.inkSoft).multilineTextAlignment(.center)
                Button(UIKey.creditsTitle(lang)) { model.openCredits() }
                    .font(.footnote.weight(.semibold))
                    .frame(minHeight: Metrics.target)
                    .accessibilityIdentifier("credits")
            }
        }
        .frame(maxWidth: .infinity)
    }
}
