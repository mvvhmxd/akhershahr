import Foundation
import GameCore

extension UIKey {
    func callAsFunction(_ lang: Lang, _ vars: [String: String] = [:]) -> String {
        let pair = UIStrings.table[self] ?? (ar: rawValue, en: rawValue)
        return Format.fill(lang == .ar ? pair.ar : pair.en, vars)
    }
}

/// Number, money, date and placeholder formatting, matching `src/ui/strings.ts`.
enum Format {
    static let minus = "\u{2212}"

    static func num(_ value: Double, _ lang: Lang) -> String {
        let locale = Locale(identifier: lang == .ar ? "ar_EG" : "en_US")
        // Math.round: halves go up.
        let rounded = (value + 0.5).rounded(.down)
        return rounded.formatted(.number.precision(.fractionLength(0)).locale(locale))
    }

    static func num(_ value: Int, _ lang: Lang) -> String { num(Double(value), lang) }

    /// Signed points: "+90", "−2,500".
    static func signed(_ value: Double, _ lang: Lang) -> String {
        let sign = value > 0 ? "+" : value < 0 ? minus : ""
        return sign + num(abs(value), lang)
    }

    /// "−450 ج" / "−450 EGP", with an explicit plus when `signed`.
    static func money(_ value: Double, _ lang: Lang, signed: Bool = false) -> String {
        let sign = signed ? (value > 0 ? "+" : value < 0 ? minus : "") : value < 0 ? minus : ""
        return "\(sign)\(num(abs(value), lang)) \(UIKey.egp(lang))"
    }

    /// Replaces `{name}` placeholders; unknown ones stay as they are.
    static func fill(_ text: String, _ vars: [String: String]) -> String {
        guard !vars.isEmpty else { return text }
        var out = text
        for (key, value) in vars { out = out.replacingOccurrences(of: "{\(key)}", with: value) }
        return out
    }

    static let weekdays: [Lang: [String]] = [
        .ar: ["الحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"],
        .en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    ]
    static let months: [Lang: [String]] = [
        .ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
        .en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    ]

    static func dateLine(year: Int, month: Int, day: Int, _ lang: Lang) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC") ?? .current
        let date = calendar.date(from: DateComponents(year: year, month: month, day: day)) ?? .now
        let weekday = weekdays[lang]?[calendar.component(.weekday, from: date) - 1] ?? ""
        let name = months[lang]?[max(0, min(11, month - 1))] ?? ""
        return lang == .ar ? "\(weekday) \(num(day, lang)) \(name)" : "\(weekday), \(name) \(day)"
    }
}
