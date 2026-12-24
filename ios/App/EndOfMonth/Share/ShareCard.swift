#if canImport(UIKit)
import UIKit
#else
import Foundation
#endif
import GameCore

/// The 1080×1350 result card of `src/ui/share.ts`, drawn with Core Graphics so it can run off the main thread.
struct ShareCard: Sendable {
    struct Stat: Sendable { var icon: String; var label: String; var value: String }

    var lang: Lang
    var net: Double
    var seed: Int
    var endingTitle: String
    var stats: [Stat]

    static let size = CGSize(width: 1080, height: 1350)

    static func link(seed: Int) -> URL {
        var parts = URLComponents()
        parts.scheme = "https"
        parts.host = "a5er-elshahr.up.railway.app"
        parts.path = "/"
        parts.queryItems = [URLQueryItem(name: "seed", value: String(seed))]
        return parts.url ?? URL(fileURLWithPath: "/")
    }

    #if canImport(UIKit)
    func png() -> Data {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let renderer = UIGraphicsImageRenderer(size: Self.size, format: format)
        return renderer.pngData { context in draw(context.cgContext) }
    }

    private func color(_ hex: UInt32, _ alpha: CGFloat = 1) -> UIColor {
        UIColor(red: CGFloat(hex >> 16 & 0xff) / 255, green: CGFloat(hex >> 8 & 0xff) / 255, blue: CGFloat(hex & 0xff) / 255, alpha: alpha)
    }

    private func draw(_ g: CGContext) {
        let w = Self.size.width, h = Self.size.height
        // Worn concrete with a fluorescent band.
        func fill(_ rect: CGRect, _ hex: UInt32, _ alpha: CGFloat = 1) {
            g.setFillColor(color(hex, alpha).cgColor)
            g.fill(rect)
        }
        fill(CGRect(origin: .zero, size: Self.size), 0xebe4d6)
        fill(CGRect(x: 0, y: h * 0.62, width: w, height: h * 0.38), 0x8fb3a5)
        fill(CGRect(x: 0, y: h * 0.62 - 6, width: w, height: 8), 0x5f8578)
        fill(CGRect(x: 140, y: 70, width: w - 280, height: 14), 0xffffff, 0.55)

        let rtl = lang == .ar
        func display(_ size: CGFloat) -> UIFont {
            if rtl, let font = UIFont(name: Typography.lalezar, size: size) { return font }
            return .systemFont(ofSize: size, weight: .heavy)
        }
        func body(_ size: CGFloat, _ weight: UIFont.Weight) -> UIFont { .systemFont(ofSize: size, weight: weight) }
        func text(_ value: String, _ font: UIFont, _ hex: UInt32, x: CGFloat = 540, y: CGFloat, width: CGFloat = 1000, ltr: Bool = false) {
            let style = NSMutableParagraphStyle()
            style.alignment = .center
            style.baseWritingDirection = rtl && !ltr ? .rightToLeft : .leftToRight
            var attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color(hex), .paragraphStyle: style]
            var size = (value as NSString).size(withAttributes: attributes)
            if size.width > width {
                attributes[.font] = font.withSize(font.pointSize * width / size.width)
                size = (value as NSString).size(withAttributes: attributes)
            }
            (value as NSString).draw(in: CGRect(x: x - width / 2, y: y - size.height / 2, width: width, height: size.height + 4), withAttributes: attributes)
        }

        text(UIKey.title(lang), display(rtl ? 150 : 100), 0x2b2622, y: 220)
        let parts = UIKey.shareLine(lang, ["n": "§"]).components(separatedBy: "§")
        text(parts.first?.trimmingCharacters(in: .whitespaces) ?? "", body(48, .semibold), 0x2b2622, y: 380)
        text(Format.money(net, lang, signed: true), display(rtl ? 170 : 150), net < 0 ? 0xc8402f : 0x0d7a43, y: 540)
        text(parts.count > 1 ? parts[1].trimmingCharacters(in: .whitespaces) : "", body(48, .semibold), 0x2b2622, y: 680)
        text("«\(endingTitle)»", body(54, .bold), 0x3d3630, y: 770)

        let column = w / CGFloat(max(1, stats.count))
        for (i, stat) in stats.enumerated() {
            let x = rtl ? w - column * (CGFloat(i) + 0.5) : column * (CGFloat(i) + 0.5)
            symbol(stat.icon, side: 72, center: CGPoint(x: x, y: 916))
            text(stat.value, body(52, .bold), 0x1f2a26, x: x, y: 1000, width: column - 16)
            text(stat.label, body(32, .medium), 0x1f2a26, x: x, y: 1050, width: column - 16)
        }
        symbol("microbus", side: 130, center: CGPoint(x: rtl ? 160 : w - 160, y: 1190))
        text(UIKey.monthNo(lang, ["seed": String(seed)]), body(36, .semibold), 0x1f2a26, y: 1180, width: 600)
        let link = Self.link(seed: seed).absoluteString.replacingOccurrences(of: "https://", with: "")
        text(link, body(28, .medium), 0x1f2a26, y: 1270, width: 900, ltr: true)
    }

    private func symbol(_ icon: String, side: CGFloat, center: CGPoint) {
        guard let name = GameIconCatalog.symbols[icon],
              let image = UIImage(systemName: name, withConfiguration: UIImage.SymbolConfiguration(pointSize: side, weight: .semibold))?
                .withTintColor(color(0x1f2a26), renderingMode: .alwaysOriginal) else { return }
        let scale = side / max(image.size.width, image.size.height)
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        image.draw(in: CGRect(x: center.x - size.width / 2, y: center.y - size.height / 2, width: size.width, height: size.height))
    }
    #else
    func png() -> Data { Data() }
    #endif
}
