import SwiftUI
import GameCore

struct MorningView: View {
    let data: MorningPage
    let lang: Lang

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.spacing) {
            HStack(spacing: Metrics.spacing) {
                GameIcon(name: "sun").font(.largeTitle).foregroundStyle(Color.amber).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(UIKey.morning(lang)).font(.footnote.weight(.semibold)).foregroundStyle(Color.inkSoft)
                    Text(data.title)
                        .font(Typography.display(32, relativeTo: .title, lang: lang))
                        .accessibilityAddTraits(.isHeader)
                    Text(data.date).font(.subheadline).foregroundStyle(Color.inkSoft)
                }
            }
            ViewThatFits(in: .horizontal) {
                HStack { wallet; Spacer(); amount }
                VStack(alignment: .leading) { wallet; amount }.frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(Metrics.spacing)
            .surface()
            .accessibilityElement(children: .combine)
            if let ticker = data.ticker {
                VStack(alignment: .leading, spacing: 6) {
                    Label(UIKey.breaking(lang), systemImage: "megaphone.fill")
                        .font(.footnote.weight(.bold))
                        .foregroundStyle(Color.danger)
                    LineText(line: ticker, lang: lang, font: .callout.weight(.medium), reserve: 2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(Metrics.spacing)
                .surface()
                .accessibilityElement(children: .combine)
            }
        }
    }

    private var wallet: some View { Text(UIKey.wallet(lang)).font(.headline) }
    private var amount: some View {
        Text(data.wallet).font(Typography.display(28, relativeTo: .title2, lang: lang)).foregroundStyle(Color.money)
    }
}
