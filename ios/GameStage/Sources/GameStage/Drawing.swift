import CoreGraphics
import CoreText
import Foundation
import ImageIO
import os
import simd

let stageLog = Logger(subsystem: "GameStage", category: "stage")

/// sRGB colour from "#rrggbb"; black for anything unreadable.
func hexRGB(_ hex: String) -> SIMD3<Float> {
    let v = UInt32(hex.dropFirst(), radix: 16) ?? 0
    return SIMD3(Float((v >> 16) & 255), Float((v >> 8) & 255), Float(v & 255)) / 255
}

func linear(_ c: SIMD3<Float>) -> SIMD3<Float> {
    func f(_ x: Float) -> Float { x <= 0.04045 ? x / 12.92 : powf((x + 0.055) / 1.055, 2.4) }
    return SIMD3(f(c.x), f(c.y), f(c.z))
}

func linearHex(_ hex: String) -> SIMD3<Float> { linear(hexRGB(hex)) }

let sRGBSpace = CGColorSpace(name: CGColorSpace.sRGB)!

func cgColor(_ hex: String, _ alpha: CGFloat = 1) -> CGColor {
    let c = hexRGB(hex)
    return CGColor(colorSpace: sRGBSpace, components: [CGFloat(c.x), CGFloat(c.y), CGFloat(c.z), alpha])!
}

func cgColor(linear c: SIMD3<Float>) -> CGColor {
    CGColor(colorSpace: CGColorSpace(name: CGColorSpace.linearSRGB)!, components: [CGFloat(c.x), CGFloat(c.y), CGFloat(c.z), 1])!
}

/// Draws into a new bitmap with a top-left origin, like an HTML canvas.
func drawImage(_ width: Int, _ height: Int, opaque: Bool = true, _ body: (CGContext) -> Void) -> CGImage? {
    let info = opaque ? CGImageAlphaInfo.noneSkipFirst : CGImageAlphaInfo.premultipliedFirst
    guard let g = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: sRGBSpace,
                            bitmapInfo: info.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
    g.translateBy(x: 0, y: CGFloat(height))
    g.scaleBy(x: 1, y: -1)
    body(g)
    return g.makeImage()
}

/// Decodes an encoded image now (on the calling thread), no larger than `maxPixels` on its long side.
func decodeImage(_ data: Data, maxPixels: Int) -> CGImage? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    let options: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceThumbnailMaxPixelSize: maxPixels,
        kCGImageSourceShouldCacheImmediately: true,
    ]
    return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
}

/// The same generator the web game uses, so procedural details land in the same places.
struct Mulberry {
    private var a: UInt32
    init(_ seed: UInt32) { a = seed }
    mutating func next() -> CGFloat {
        a = a &+ 0x6d2b_79f5
        var t = (a ^ (a >> 15)) &* (1 | a)
        t = (t &+ ((t ^ (t >> 7)) &* (61 | t))) ^ t
        return CGFloat(t ^ (t >> 14)) / 4_294_967_296
    }
}

// MARK: - Text

/// The game's two faces, read from the bundled woff2 files without registering them system-wide.
enum StageFonts {
    private static func descriptor(_ file: String) -> CTFontDescriptor? {
        guard let data = try? Data(contentsOf: StageContent.url("fonts/\(file).woff2")),
              let all = CTFontManagerCreateFontDescriptorsFromData(data as CFData) as? [CTFontDescriptor] else { return nil }
        return all.first
    }

    static func font(display: Bool, weight: Int, size: CGFloat) -> CTFont {
        if let d = descriptor(display ? "Lalezar-Regular" : "Cairo-Variable") {
            // 'wght' variation axis; Lalezar has a single weight.
            let varied = display ? d : CTFontDescriptorCreateCopyWithVariation(d, NSNumber(value: 0x7767_6874), CGFloat(weight))
            return CTFontCreateWithFontDescriptor(varied, size, nil)
        }
        return CTFontCreateUIFontForLanguage(.emphasizedSystem, size, "ar" as CFString)!
    }
}

/// One line of right-to-left text, shaped by CoreText.
func textLine(_ text: String, font: CTFont, color: CGColor) -> CTLine {
    var direction = CTWritingDirection.rightToLeft
    let style = withUnsafeBytes(of: &direction) { raw -> CTParagraphStyle in
        var setting = CTParagraphStyleSetting(spec: .baseWritingDirection, valueSize: MemoryLayout<CTWritingDirection>.size, value: raw.baseAddress!)
        return CTParagraphStyleCreate(&setting, 1)
    }
    let attributes: [NSAttributedString.Key: Any] = [
        .init(kCTFontAttributeName as String): font,
        .init(kCTForegroundColorAttributeName as String): color,
        .init(kCTParagraphStyleAttributeName as String): style,
    ]
    return CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attributes))
}

extension CTLine {
    var width: CGFloat { CGFloat(CTLineGetTypographicBounds(self, nil, nil, nil)) }

    /// Draws centred on `center` in a top-left-origin context.
    func draw(in g: CGContext, center: CGPoint) {
        var ascent: CGFloat = 0, descent: CGFloat = 0
        let w = CGFloat(CTLineGetTypographicBounds(self, &ascent, &descent, nil))
        g.saveGState()
        g.translateBy(x: center.x - w / 2, y: center.y + (ascent - descent) / 2)
        g.scaleBy(x: 1, y: -1)
        g.textMatrix = .identity
        g.textPosition = .zero
        CTLineDraw(self, g)
        g.restoreGState()
    }
}

// MARK: - Procedural textures of the flat

enum Textures {
    static func wall(worn: Bool = true) -> CGImage? {
        drawImage(512, 512) { g in
            // Lower 40%: faded mint oil paint; upper: whitewash.
            g.setFillColor(cgColor("#e6dfcf")); g.fill(CGRect(x: 0, y: 0, width: 512, height: 512))
            g.setFillColor(cgColor("#8fb3a5")); g.fill(CGRect(x: 0, y: 307.2, width: 512, height: 204.8))
            g.setFillColor(cgColor("#5f8578")); g.fill(CGRect(x: 0, y: 303.2, width: 512, height: 5))
            var rnd = Mulberry(3)
            for _ in 0..<(worn ? 70 : 0) {
                let red = 90 + rnd.next() * 40, green = 80 + rnd.next() * 30, blue = 60 + rnd.next() * 20
                let alpha = 0.03 + rnd.next() * 0.05
                g.setFillColor(CGColor(colorSpace: sRGBSpace, components: [red / 255, green / 255, blue / 255, alpha])!)
                let r = 10 + rnd.next() * 60
                let ry = r * (0.4 + rnd.next())
                let x = rnd.next() * 512, y = rnd.next() * 512, angle = rnd.next() * 3
                g.saveGState()
                g.translateBy(x: x, y: y)
                g.rotate(by: angle)
                g.fillEllipse(in: CGRect(x: -r, y: -ry, width: 2 * r, height: 2 * ry))
                g.restoreGState()
            }
        }
    }

    static func tiles() -> CGImage? {
        drawImage(256, 256) { g in
            var rnd = Mulberry(11)
            for y in 0..<4 {
                for x in 0..<4 {
                    g.setFillColor(cgColor((x + y) % 2 == 0 ? "#d8cdb8" : "#b9a98f"))
                    g.fill(CGRect(x: x * 64, y: y * 64, width: 64, height: 64))
                    for _ in 0..<30 {
                        g.setFillColor(cgColor("#3c3228", rnd.next() * 0.12))
                        let px = CGFloat(x * 64) + rnd.next() * 64, py = CGFloat(y * 64) + rnd.next() * 64
                        g.fill(CGRect(x: px, y: py, width: 2, height: 2))
                    }
                }
            }
            g.setStrokeColor(cgColor("#463c32", 0.5))
            g.setLineWidth(2)
            for i in 0...4 {
                g.strokeLineSegments(between: [CGPoint(x: i * 64, y: 0), CGPoint(x: i * 64, y: 256),
                                               CGPoint(x: 0, y: i * 64), CGPoint(x: 256, y: i * 64)])
            }
        }
    }

    static func rug() -> CGImage? {
        drawImage(512, 360) { g in
            g.setFillColor(cgColor("#8e2f2a")); g.fill(CGRect(x: 0, y: 0, width: 512, height: 360))
            g.setStrokeColor(cgColor("#e2b55a")); g.setLineWidth(10); g.stroke(CGRect(x: 22, y: 22, width: 468, height: 316))
            g.setStrokeColor(cgColor("#1f3d5c")); g.setLineWidth(6); g.stroke(CGRect(x: 44, y: 44, width: 424, height: 272))
            for i in 0..<5 {
                let x = CGFloat(96 + i * 80)
                g.setFillColor(cgColor("#e2b55a"))
                g.addLines(between: [CGPoint(x: x, y: 130), CGPoint(x: x + 30, y: 180), CGPoint(x: x, y: 230), CGPoint(x: x - 30, y: 180)])
                g.fillPath()
                g.setFillColor(cgColor("#1f3d5c"))
                g.fillEllipse(in: CGRect(x: x - 10, y: 170, width: 20, height: 20))
            }
        }
    }

    /// Sepia wedding photo silhouettes.
    static func photo() -> CGImage? {
        drawImage(256, 180) { g in
            let gradient = CGGradient(colorsSpace: sRGBSpace, colors: [cgColor("#c9b48e"), cgColor("#8c7457")] as CFArray, locations: [0, 1])!
            g.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: 0, y: 180), options: [])
            g.setFillColor(cgColor("#4a3a2b"))
            g.fillEllipse(in: CGRect(x: 82, y: 52, width: 36, height: 36))
            g.fill(CGRect(x: 84, y: 88, width: 32, height: 70))
            g.setFillColor(cgColor("#f2e8d6"))
            g.fillEllipse(in: CGRect(x: 134, y: 58, width: 32, height: 32))
            g.addLines(between: [CGPoint(x: 132, y: 92), CGPoint(x: 168, y: 92), CGPoint(x: 182, y: 160), CGPoint(x: 118, y: 160)])
            g.fillPath()
        }
    }

    static func sky(_ top: String, _ bottom: String) -> CGImage? {
        drawImage(4, 256) { g in
            let gradient = CGGradient(colorsSpace: sRGBSpace, colors: [cgColor(top), cgColor(bottom)] as CFArray, locations: [0, 1])!
            g.drawLinearGradient(gradient, start: .zero, end: CGPoint(x: 0, y: 256), options: [])
        }
    }

    static func arabicDigits(_ n: Int) -> String {
        String(String(n).map { c in c.wholeNumberValue.map { Array("٠١٢٣٤٥٦٧٨٩")[$0] } ?? c })
    }

    static func calendar(day: Int) -> CGImage? {
        drawImage(256, 320) { g in
            g.setFillColor(cgColor("#f7f2e7")); g.fill(CGRect(x: 0, y: 0, width: 256, height: 320))
            g.setFillColor(cgColor("#c8402f")); g.fill(CGRect(x: 0, y: 0, width: 256, height: 78))
            textLine("نوفمبر", font: StageFonts.font(display: true, weight: 400, size: 44), color: cgColor("#ffffff"))
                .draw(in: g, center: CGPoint(x: 128, y: 42))
            textLine(arabicDigits(max(1, min(30, day))), font: StageFonts.font(display: true, weight: 400, size: 150), color: cgColor("#2b2622"))
                .draw(in: g, center: CGPoint(x: 128, y: 196))
            textLine("٢٠٢٦", font: StageFonts.font(display: false, weight: 400, size: 26), color: cgColor("#2b2622", 0.5))
                .draw(in: g, center: CGPoint(x: 128, y: 292))
        }
    }

    /// The prepaid meter: the state carries no reading, only whether it is running low.
    static func meter(low: Bool) -> CGImage? {
        drawImage(128, 64) { g in
            g.setFillColor(cgColor(low ? "#3a0f0c" : "#0e2a1b")); g.fill(CGRect(x: 0, y: 0, width: 128, height: 64))
            g.setFillColor(cgColor(low ? "#ff6b57" : "#7dffb0"))
            for i in 0..<(low ? 1 : 5) { g.fill(CGRect(x: 14 + i * 21, y: 16, width: 15, height: 32)) }
        }
    }

    /// One strip holding the windows of all the background blocks, each tinted with its own wall colour.
    static func blocks(tints: [CGColor], random rnd: inout Mulberry) -> CGImage? {
        drawImage(64 * tints.count, 128) { g in
            for (i, tint) in tints.enumerated() {
                let x0 = i * 64
                g.setFillColor(cgColor("#2a2420")); g.fill(CGRect(x: x0, y: 0, width: 64, height: 128))
                for y in stride(from: 4, to: 128, by: 12) {
                    for x in stride(from: 4, to: 64, by: 14) {
                        g.setFillColor(cgColor(rnd.next() < 0.45 ? "#ffd08a" : "#3a332e"))
                        g.fill(CGRect(x: x0 + x, y: y, width: 8, height: 7))
                    }
                }
                g.setBlendMode(.multiply)
                g.setFillColor(tint)
                g.fill(CGRect(x: x0, y: 0, width: 64, height: 128))
                g.setBlendMode(.normal)
            }
        }
    }
}
