import SwiftUI
import GameCore

struct EveningView: View {
    let data: EveningPage
    let lang: Lang

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.spacing) {
            if let reading = data.reading {
                HStack(spacing: Metrics.tight) {
                    ProgressView()
                    Text(reading).font(.headline)
                }
                .accessibilityElement(children: .combine)
            }
            HStack(spacing: Metrics.spacing) {
                GameIcon(name: "moon").font(.largeTitle).foregroundStyle(Color.amber).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(UIKey.evening(lang)).font(.footnote.weight(.semibold)).foregroundStyle(Color.inkSoft)
                    Text(data.title)
                        .font(Typography.display(28, relativeTo: .title2, lang: lang))
                        .accessibilityAddTraits(.isHeader)
                }
            }
            FlowLayout(spacing: Metrics.tight) {
                Chip(text: data.income, symbol: "arrow.down.backward.circle.fill", tone: .gain)
                Chip(text: data.spent, symbol: "arrow.up.forward.circle.fill", tone: .cost)
            }
            ledger
            DeltaRow(deltas: data.deltas)
            if let moment = data.moment {
                LineText(line: moment, lang: lang, font: .callout.weight(.medium))
                    .padding(Metrics.spacing)
                    .background(Color.money.opacity(0.1), in: RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
            }
            if let reaction = data.reaction { FamilyBubble(line: reaction, lang: lang) }
            FamilyBubble(line: data.line, lang: lang)
        }
    }

    @ViewBuilder
    private var ledger: some View {
        if data.rows.isEmpty {
            Text(UIKey.nothingToday(lang)).font(.callout).foregroundStyle(Color.inkSoft)
        } else {
            VStack(spacing: 0) {
                ForEach(data.rows) { row in
                    HStack(alignment: .firstTextBaseline, spacing: Metrics.tight) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(row.label).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                            if let tag = row.tag { Chip(text: tag, symbol: symbol(row.kind), tone: tone(row.kind)) }
                        }
                        Spacer(minLength: Metrics.tight)
                        Text(row.amount)
                            .font(.subheadline.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(row.kind == .income ? Color.money : .primary)
                            .fixedSize()
                    }
                    .padding(.vertical, 8)
                    .accessibilityElement(children: .combine)
                    if row.id != data.rows.last?.id { Divider() }
                }
            }
            .padding(.horizontal, Metrics.spacing)
            .surface()
        }
    }

    private func symbol(_ kind: LedgerRow.Kind) -> String {
        switch kind {
        case .notebook: "book.closed.fill"
        case .short: "xmark.circle.fill"
        default: "minus.circle.fill"
        }
    }

    private func tone(_ kind: LedgerRow.Kind) -> Chip.Tone {
        switch kind {
        case .notebook: .warn
        case .short: .cost
        default: .deduct
        }
    }
}
