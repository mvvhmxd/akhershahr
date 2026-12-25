import SwiftUI
import GameCore

struct NoteView: View {
    let data: NotePage
    let lang: Lang

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.spacing) {
            if let reaction = data.reaction { FamilyBubble(line: reaction, lang: lang) }
            VStack(alignment: .leading, spacing: Metrics.tight) {
                Text(data.title).font(.footnote.weight(.semibold)).foregroundStyle(Color.inkSoft)
                if let choice = data.choice { Text(choice).font(.subheadline.weight(.bold)) }
                if let note = data.note {
                    Text(note)
                        .font(.title3.weight(.semibold))
                        .lineSpacing(Metrics.arabicLineSpacing)
                        .fixedSize(horizontal: false, vertical: true)
                }
                DeltaRow(deltas: data.deltas)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(Metrics.margin)
            .surface()
        }
    }
}

/// What changed: each value with its icon and sign.
struct DeltaRow: View {
    let deltas: [Delta]

    var body: some View {
        if !deltas.isEmpty {
            FlowLayout {
                ForEach(deltas) { delta in
                    HStack(spacing: 4) {
                        if delta.icon != "cash" { GameIcon(name: delta.icon) } else { Image(systemName: "banknote.fill") }
                        Text(delta.text).monospacedDigit()
                    }
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(delta.good ? Color.money : .danger)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background((delta.good ? Color.money : .danger).opacity(0.12), in: Capsule())
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(delta.name) \(delta.text)")
                }
            }
        }
    }
}

/// A line from someone in the family; scripted unless tagged.
struct FamilyBubble: View {
    let line: FamilyLine
    let lang: Lang

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let who = line.who { Text(who).font(.footnote.weight(.bold)).foregroundStyle(Color.inkSoft) }
            LineText(line: line, lang: lang)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Metrics.spacing)
        .background(Color.amber.opacity(0.14), in: RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}
