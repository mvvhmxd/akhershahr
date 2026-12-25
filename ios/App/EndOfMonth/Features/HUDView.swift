import SwiftUI
import GameCore

/// Day, money, the three family stats and debt. Reads only `hud`, so a sheet change never redraws it.
struct HUDView: View {
    let model: GameModel
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        if let hud = model.hud {
            let lang = model.lang
            VStack(spacing: 6) {
                HStack(spacing: Metrics.tight) {
                    Button { model.openMenu() } label: {
                        Image(systemName: "line.3.horizontal")
                            .font(.title3.weight(.semibold))
                            .frame(width: Metrics.target, height: Metrics.target)
                            .contentShape(Rectangle())
                    }
                    .tint(.primary)
                    .accessibilityLabel(UIKey.menu(lang))
                    .accessibilityIdentifier("menu")
                    .keyboardShortcut(.cancelAction)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(hud.dayTitle).font(.subheadline.weight(.bold))
                        Text(hud.date).font(.caption).foregroundStyle(.secondary)
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .accessibilityElement(children: .combine)
                    Spacer(minLength: 4)
                    MoneyText(value: hud.money, lang: lang, font: Typography.display(30, relativeTo: .title, lang: lang))
                }
                stats(hud, lang)
                if let room = hud.room { chip(room) }
            }
            .padding(.horizontal, Metrics.spacing)
            .padding(.vertical, 6)
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .floatingChrome(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .padding(.horizontal, Metrics.tight)
        }
    }

    /// Which room and floor; says so in words and with a symbol when the connection is down or the room closed.
    private func chip(_ room: RoomChip) -> some View {
        let up = room.linked && room.closed == nil
        return HStack(spacing: 6) {
            Image(systemName: room.closed != nil ? "xmark.circle.fill" : up ? "building.2.fill" : "wifi.slash")
            Text(room.closed ?? (up ? room.text : "\(room.text) · \(room.offline)"))
                .fixedSize(horizontal: false, vertical: true)
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(up ? Color.money : .warn)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("room-chip")
    }

    private func stats(_ hud: HUDState, _ lang: Lang) -> some View {
        HStack(spacing: 10) {
            ForEach(hud.stats) { stat in
                StatMeter(icon: stat.icon, name: stat.name, value: stat.value, lang: lang)
            }
            HStack(spacing: 4) {
                GameIcon(name: "debt")
                Text(Format.money(Double(hud.debt), lang))
                    .monospacedDigit()
                    .contentTransition(.numericText(value: Double(hud.debt)))
                    .animation(.snappy, value: hud.debt)
            }
            .font(.footnote.weight(.semibold))
            .foregroundStyle(hud.debt > 0 ? Color.warn : .secondary)
            .fixedSize()
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(UIKey.debt(lang))
            .accessibilityValue(Format.money(Double(hud.debt), lang))
        }
    }
}
