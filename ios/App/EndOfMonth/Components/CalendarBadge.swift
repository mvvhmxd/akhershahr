import SwiftUI
import GameCore

/// The logo: a page of the wall calendar.
struct CalendarBadge: View {
    let lang: Lang
    var side: CGFloat = 60

    var body: some View {
        VStack(spacing: 0) {
            Color.dangerFill.frame(height: side * 0.28)
            Text(Format.num(30, lang))
                .font(lang == .ar ? .custom(Typography.lalezar, fixedSize: side * 0.5) : .system(size: side * 0.44, weight: .heavy, design: .rounded))
                .foregroundStyle(Color.danger)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .frame(width: side, height: side)
        .background(Color.card)
        .clipShape(RoundedRectangle(cornerRadius: side * 0.24, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: side * 0.24, style: .continuous).strokeBorder(Color.primary.opacity(0.15))
        }
        .accessibilityHidden(true)
    }
}
