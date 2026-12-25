import CoreText
import GameCore
import SwiftUI
import XCTest
@testable import EndOfMonth
#if canImport(UIKit)
import UIKit
#else
import AppKit
#endif

@MainActor
final class ContentTests: XCTestCase {
    func testEveryCardHasTextInBothLanguagesAndAnIcon() throws {
        let content = try Content.load()
        let cards = content.decisions + content.events
        XCTAssertGreaterThan(cards.count, 50)
        for card in cards {
            XCTAssertTrue(GameIconCatalog.covers(card.icon), "\(card.id): no icon for \(card.icon)")
            var texts = [card.title, card.text]
            texts += card.options.flatMap { [$0.label] + [$0.note].compactMap { $0 } }
            for text in texts {
                XCTAssertFalse(text.ar.isEmpty, card.id)
                XCTAssertFalse(text.en.isEmpty, card.id)
            }
        }
    }

    func testEveryStringExistsInBothLanguages() {
        for key in UIKey.allCases {
            XCTAssertNotNil(UIStrings.table[key], key.rawValue)
            XCTAssertFalse(key(.ar).isEmpty, key.rawValue)
            XCTAssertFalse(key(.en).isEmpty, key.rawValue)
        }
    }

    func testEverySymbolAndVectorIconExists() {
        let extra = ["line.3.horizontal", "speaker.slash.fill", "speaker.wave.2.fill", "arrow.up", "arrow.down",
                     "arrow.up.forward.circle.fill", "arrow.down.backward.circle.fill", "questionmark.circle",
                     "questionmark.circle.fill", "hand.raised.fill", "lock.fill", "gift", "repeat", "megaphone.fill"]
        for name in Array(GameIconCatalog.symbols.values) + extra {
            #if canImport(UIKit)
            XCTAssertNotNil(UIImage(systemName: name), name)
            #else
            XCTAssertNotNil(NSImage(systemSymbolName: name, accessibilityDescription: nil), name)
            #endif
        }
        #if canImport(UIKit)
        for name in GameIconCatalog.vectors { XCTAssertNotNil(UIImage(named: "Icons/\(name)"), name) }
        #endif
    }

    #if canImport(UIKit)
    /// Looks up every colour the way the views do: a wrong name draws nothing at all.
    func testEveryColourLoadsFromTheCatalog() throws {
        let colours: [(String, Color)] = [
            ("Paper", .paper), ("Card", .card), ("Paper2", .paper2), ("Money", .money), ("MoneyFill", .moneyFill),
            ("Danger", .danger), ("DangerFill", .dangerFill), ("Warn", .warn), ("Amber", .amber),
            ("Link", .accentBlue), ("Deduct", .deduct), ("InkSoft", .inkSoft),
        ]
        XCTAssertEqual(Set(colours.map(\.0)), Set(PaletteHex.table.keys))
        for (name, colour) in colours {
            let expected = try XCTUnwrap(PaletteHex.table[name])
            for (style, hex) in [(UIUserInterfaceStyle.light, expected[0]), (.dark, expected[1])] {
                var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
                UIColor(colour).resolvedColor(with: UITraitCollection(userInterfaceStyle: style))
                    .getRed(&red, green: &green, blue: &blue, alpha: &alpha)
                let found = [red, green, blue].reduce(UInt32(0)) { $0 << 8 | UInt32(($1 * 255).rounded()) }
                XCTAssertEqual(alpha, 1, name)
                XCTAssertEqual(found, hex, "\(name) \(style.rawValue)")
            }
        }
    }
    #endif

    func testTitleFontRegisters() {
        Typography.register(bundle: Support.resources)
        let font = CTFontCreateWithName(Typography.lalezar as CFString, 20, nil)
        XCTAssertEqual(CTFontCopyPostScriptName(font) as String, Typography.lalezar)
    }

    func testAmbienceFilesAreAllBundled() throws {
        let url = try XCTUnwrap(Support.resources.url(forResource: "ambience", withExtension: "json"))
        let config = try JSONDecoder().decode(AmbienceConfig.self, from: Data(contentsOf: url))
        for scene in config.scenes.values {
            for layer in scene.beds + (scene.accents ?? []) {
                XCTAssertNotNil(Support.resources.url(forResource: layer.file, withExtension: "mp3", subdirectory: "ambience"), layer.file)
            }
        }
        XCTAssertEqual(config.key(for: "no such scene"), config.home)
    }

    func testSoundEffectsRender() {
        for sfx in Sfx.allCases {
            let samples = SoundSynth.samples(sfx, sampleRate: 44_100)
            XCTAssertFalse(samples.isEmpty)
            let peak = samples.map(abs).max() ?? 0
            XCTAssertGreaterThan(peak, 0.01, sfx.rawValue)
            XCTAssertLessThanOrEqual(peak, 1, sfx.rawValue)
        }
    }

    func testTextColoursReachContrastInEveryAppearance() throws {
        func luminance(_ hex: UInt32) -> Double {
            func channel(_ v: UInt32) -> Double {
                let c = Double(v) / 255
                return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
            }
            return 0.2126 * channel(hex >> 16 & 0xff) + 0.7152 * channel(hex >> 8 & 0xff) + 0.0722 * channel(hex & 0xff)
        }
        func contrast(_ a: UInt32, _ b: UInt32) -> Double {
            let (x, y) = (luminance(a), luminance(b))
            return (max(x, y) + 0.05) / (min(x, y) + 0.05)
        }
        /// A chip: the text colour at 12% over the surface.
        func tint(_ colour: UInt32, over surface: UInt32) -> UInt32 {
            [16, 8, 0].reduce(0) { out, shift in
                let mixed = Double(colour >> UInt32(shift) & 0xff) * 0.12 + Double(surface >> UInt32(shift) & 0xff) * 0.88
                return out | UInt32(mixed.rounded()) << UInt32(shift)
            }
        }
        let table = PaletteHex.table
        for appearance in 0..<4 {
            for text in ["Money", "Danger", "Warn", "Link", "Deduct", "InkSoft"] {
                let colour = try XCTUnwrap(table[text])[appearance]
                for surface in ["Paper", "Card"] {
                    let back = try XCTUnwrap(table[surface])[appearance]
                    XCTAssertGreaterThanOrEqual(contrast(colour, back), 4.5, "\(text) on \(surface) \(appearance)")
                }
                let card = try XCTUnwrap(table["Card"])[appearance]
                XCTAssertGreaterThanOrEqual(contrast(colour, tint(colour, over: card)), 4.5, "\(text) chip \(appearance)")
            }
            for fill in ["MoneyFill", "DangerFill"] {
                XCTAssertGreaterThanOrEqual(contrast(0xffffff, try XCTUnwrap(table[fill])[appearance]), 4.5, "white on \(fill)")
            }
        }
    }

    func testFormatting() {
        XCTAssertEqual(Format.money(-450, .en, signed: true), "\u{2212}450 EGP")
        XCTAssertEqual(Format.money(1240, .en), "1,240 EGP")
        XCTAssertEqual(Format.num(-2.5, .en), "-2")
        XCTAssertEqual(Format.dateLine(year: 2026, month: 11, day: 1, .en), "Sunday, November 1")
        XCTAssertEqual(Format.dateLine(year: 2026, month: 11, day: 1, .ar), "الحد ١ نوفمبر")
        XCTAssertEqual(ShareCard.link(seed: 42).absoluteString, "https://a5er-elshahr.up.railway.app/?seed=42")
    }
}
