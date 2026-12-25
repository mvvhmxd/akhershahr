import SwiftUI
import GameCore

/// A line that may be swapped for a live one. With live lines on, room for a few lines and the tag is kept
/// from the start, so a reply changes the words without moving what is around them.
struct LineText: View {
    let line: FamilyLine
    let lang: Lang
    var font: Font = .callout
    var reserve = 3

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack(alignment: .topLeading) {
                if line.live {
                    Text(verbatim: String(repeating: "\n", count: reserve - 1)).hidden().accessibilityHidden(true)
                }
                Text(line.text)
                    .fixedSize(horizontal: false, vertical: true)
                    .contentTransition(.opacity)
            }
            .font(font)
            .lineSpacing(Metrics.arabicLineSpacing)
            if line.live {
                Label(UIKey.aiTag(lang), systemImage: "sparkles")
                    .font(.caption2)
                    .foregroundStyle(Color.inkSoft)
                    .opacity(line.ai ? 1 : 0)
                    .accessibilityHidden(!line.ai)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .animation(.easeOut(duration: 0.25), value: line.text)
    }
}
