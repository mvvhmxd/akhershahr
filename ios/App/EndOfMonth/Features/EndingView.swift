import SwiftUI
import GameCore

struct EndingView: View {
    let data: EndingPage
    let lang: Lang

    private var tone: Color { data.tone == "good" ? .money : data.tone == "hard" ? .danger : .amber }

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.spacing) {
            VStack(alignment: .leading, spacing: Metrics.tight) {
                Label(data.eyebrow, systemImage: data.tone == "good" ? "checkmark.seal.fill" : data.tone == "hard" ? "exclamationmark.triangle.fill" : "flag.checkered")
                    .font(.footnote.weight(.bold))
                    .foregroundStyle(tone == .amber ? Color.warn : tone)
                Text(data.title)
                    .font(Typography.display(32, relativeTo: .title, lang: lang))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                paragraph(data.text)
            }
            VStack(alignment: .leading, spacing: Metrics.tight) {
                Label(UIKey.letterTitle(lang), systemImage: "envelope.fill").font(.footnote.weight(.bold)).foregroundStyle(Color.inkSoft)
                LineText(line: data.letter, lang: lang, reserve: 5)
            }
            .block()
            if let board = data.board { BoardView(board: board, lang: lang) }
            if let reading = data.reading { Text(reading).font(.headline).block() }
            VStack(spacing: 2) {
                Text(UIKey.monthNet(lang)).font(.subheadline.weight(.bold)).foregroundStyle(Color.inkSoft)
                Text(data.net)
                    .font(Typography.display(50, relativeTo: .largeTitle, lang: lang))
                    .foregroundStyle(data.netNegative ? Color.danger : .money)
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
            }
            .block(alignment: .center)
            .accessibilityElement(children: .combine)
            sums(data.rows).block()
            VStack(spacing: Metrics.tight) {
                ForEach(data.stats) { stat in
                    StatMeter(icon: stat.icon, name: stat.name, value: stat.value, lang: lang, showsName: true)
                }
            }
            .block()
            score
            Text(UIKey.facts(lang))
                .font(Typography.display(24, relativeTo: .title3, lang: lang))
                .accessibilityAddTraits(.isHeader)
            ForEach(data.facts) { fact in
                VStack(alignment: .leading, spacing: 6) {
                    paragraph(fact.text)
                    if let url = fact.url {
                        Link(destination: url) {
                            Label("\(UIKey.source(lang)): \(fact.source)", systemImage: "arrow.up.forward.square")
                                .font(.footnote)
                                .multilineTextAlignment(.leading)
                                .frame(minHeight: Metrics.target, alignment: .leading)
                        }
                        .tint(.accentBlue)
                    }
                }
                .block()
            }
            Text(data.seedLine).font(.footnote).foregroundStyle(Color.inkSoft).frame(maxWidth: .infinity)
        }
    }

    private func paragraph(_ text: String) -> some View {
        Text(text)
            .font(.callout)
            .lineSpacing(Metrics.arabicLineSpacing)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func sums(_ rows: [SumRow]) -> some View {
        VStack(spacing: 6) {
            ForEach(rows) { row in
                HStack(alignment: .firstTextBaseline) {
                    Text(row.label).font(.subheadline)
                    Spacer(minLength: Metrics.tight)
                    Text(row.value).font(.subheadline.weight(.bold)).monospacedDigit()
                        .foregroundStyle(row.penalty ? Color.danger : .primary)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    private var score: some View {
        VStack(alignment: .leading, spacing: Metrics.tight) {
            HStack(alignment: .firstTextBaseline) {
                Text(UIKey.score(lang)).font(.headline)
                Spacer()
                Text(data.scoreTotal)
                    .font(Typography.display(32, relativeTo: .title, lang: lang))
                    .foregroundStyle(data.rentUnpaid ? Color.danger : .primary)
            }
            ForEach(data.scoreNotes, id: \.self) { note in
                Label(note, systemImage: "info.circle.fill").font(.footnote.weight(.semibold)).foregroundStyle(Color.danger)
            }
            sums(data.scoreRows)
            Divider()
            HStack {
                Text(UIKey.scoreTotal(lang)).font(.subheadline.weight(.bold))
                Spacer()
                Text(data.scoreTotal).font(.subheadline.weight(.bold)).monospacedDigit()
            }
        }
        .block()
    }
}

private extension View {
    func block(alignment: Alignment = .leading) -> some View {
        frame(maxWidth: .infinity, alignment: alignment).padding(Metrics.spacing).surface()
    }
}
