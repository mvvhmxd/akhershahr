import SwiftUI
import GameCore

/// The decision card.
struct DecisionCardView: View {
    let model: GameModel
    let data: CardPage
    let lang: Lang
    @Environment(\.dynamicTypeSize) private var typeSize

    private var accent: Color {
        switch data.kind {
        case "shock": .danger
        case "good": .money
        case "borrow": .warn
        case "zero": .primary
        default: .accentBlue
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: Metrics.spacing) {
            if let reaction = data.reaction { FamilyBubble(line: reaction, lang: lang) }
            HStack(alignment: .top, spacing: Metrics.spacing) {
                if !typeSize.isAccessibilitySize {
                    GameIcon(name: data.icon)
                        .font(.title2)
                        .foregroundStyle(accent)
                        .frame(width: 48, height: 48)
                        .background(accent.opacity(0.12), in: Circle())
                        .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 6) {
                    FlowLayout {
                        Chip(text: data.day, symbol: "calendar", tone: .cost).accessibilityLabel(data.dayTitle)
                        if let kind = data.kindLabel { Chip(text: kind, symbol: kindSymbol, tone: kindTone) }
                        Chip(text: data.who, symbol: "person.fill")
                        if data.aiGenerated { Chip(text: UIKey.aiTag(lang), symbol: "sparkles") }
                    }
                    Text(data.title)
                        .font(Typography.display(26, relativeTo: .title2, lang: lang))
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                }
            }
            Text(data.text)
                .font(.body)
                .lineSpacing(lang == .ar ? Metrics.arabicLineSpacing : 2)
                .fixedSize(horizontal: false, vertical: true)
            if data.showHint { hint }
            VStack(spacing: 10) {
                ForEach(Array(data.options.enumerated()), id: \.element.id) { index, option in
                    OptionButton(option: option, borrowCard: data.kind == "borrow", lang: lang) { model.pick(option.id) }
                        // 1–4 on a hardware keyboard.
                        .keyboardShortcut(KeyEquivalent(Character("\((index + 1) % 10)")), modifiers: [])
                }
            }
        }
    }

    private var kindSymbol: String {
        switch data.kind {
        case "shock": "bolt.fill"
        case "good": "star.fill"
        case "borrow": "hand.raised.fill"
        default: "exclamationmark.triangle.fill"
        }
    }

    private var kindTone: Chip.Tone {
        switch data.kind {
        case "shock": .cost
        case "good": .gain
        case "borrow": .warn
        default: .neutral
        }
    }

    private var hint: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label {
                Text(UIKey.how(lang)).font(.subheadline).fixedSize(horizontal: false, vertical: true)
            } icon: {
                Image(systemName: "questionmark.circle.fill").foregroundStyle(Color.accentBlue)
            }
            Button(UIKey.gotIt(lang)) { model.dismissHint() }
                .font(.subheadline.weight(.bold))
                .frame(maxWidth: .infinity, minHeight: Metrics.target, alignment: .trailing)
                .accessibilityIdentifier("gotIt")
        }
        .padding(Metrics.spacing)
        .background(Color.accentBlue.opacity(0.1), in: RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
    }
}

struct OptionButton: View {
    let option: OptionRow
    let borrowCard: Bool
    let lang: Lang
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(alignment: .top, spacing: 10) {
                Text(option.number)
                    .font(.footnote.weight(.heavy))
                    .foregroundStyle(Color.black)
                    .frame(minWidth: 26, minHeight: 26)
                    .background(Color.amber, in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 6) {
                    Text(option.label)
                        .font(.headline)
                        .lineSpacing(2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if hasMeta { meta }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, Metrics.spacing)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .opacity(option.enabled ? 1 : 0.55)
        }
        .buttonStyle(OptionButtonStyle())
        .disabled(!option.enabled)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { action() }
        .accessibilityIdentifier("option-\(option.id)")
    }

    private var hasMeta: Bool {
        option.money != nil || !option.arrows.isEmpty || option.hidden || (option.needsBorrow && !borrowCard) || !option.enabled
    }

    private var meta: some View {
        FlowLayout {
            if let money = option.money {
                switch money.kind {
                case .cost: Chip(text: money.text, symbol: "arrow.up.forward.circle.fill", tone: .cost)
                case .gain: Chip(text: money.text, symbol: "arrow.down.backward.circle.fill", tone: .gain)
                case .free: Chip(text: money.text, symbol: "gift")
                case .daily: Chip(text: money.text, symbol: "repeat")
                }
            }
            ForEach(option.arrows) { arrow in
                HStack(spacing: 2) {
                    GameIcon(name: arrow.icon)
                    Image(systemName: arrow.up ? "arrow.up" : "arrow.down")
                    if arrow.strong { Image(systemName: arrow.up ? "arrow.up" : "arrow.down") }
                }
                .font(.footnote.weight(.bold))
                .foregroundStyle(arrow.up ? Color.money : .danger)
                .padding(.horizontal, 7)
                .padding(.vertical, 4)
                .background((arrow.up ? Color.money : .danger).opacity(0.12), in: Capsule())
            }
            if option.hidden { Chip(text: UIKey.hidden(lang), symbol: "questionmark.circle") }
            if option.needsBorrow && !borrowCard { Chip(text: UIKey.needsBorrow(lang), symbol: "hand.raised.fill", tone: .warn) }
            if !option.enabled { Image(systemName: "lock.fill").foregroundStyle(.secondary) }
        }
    }

    /// The whole row as one VoiceOver sentence.
    var spoken: String {
        var parts = [option.label]
        if let money = option.money {
            switch money.kind {
            case .cost: parts.append("\(UIKey.cost(lang)) \(money.text)")
            case .gain: parts.append("\(UIKey.gain(lang)) \(money.text)")
            case .free, .daily: parts.append(money.text)
            }
        }
        for arrow in option.arrows {
            var words = "\(arrow.name) \(arrow.up ? UIKey.rises(lang) : UIKey.falls(lang))"
            if arrow.strong { words += " \(UIKey.aLot(lang))" }
            parts.append(words)
        }
        if option.hidden { parts.append(UIKey.hidden(lang)) }
        if option.needsBorrow && !borrowCard { parts.append(UIKey.needsBorrow(lang)) }
        return parts.joined(separator: lang == .ar ? "، " : ", ")
    }
}
