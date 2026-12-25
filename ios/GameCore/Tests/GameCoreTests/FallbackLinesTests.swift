import Testing
@testable import GameCore

@Test func fallbackLinesLoad() throws {
    let lines = try FallbackLines.load()
    for lang in ["ar", "en"] {
        #expect(lines.reaction["generic"]?[lang]?.isEmpty == false)
        #expect(lines.evening["hanan"]?[lang]?.isEmpty == false)
        for tone in ["good", "mixed", "hard"] { #expect(lines.letter.open[tone]?[lang]?.contains("{net}") == true) }
        #expect(lines.letter.debt[lang]?.contains("{debt}") == true)
        #expect(lines.letter.saved[lang]?.contains("{stats}") == true)
        #expect(lines.letter.hit[lang]?.contains("{stats}") == true)
        #expect(lines.letter.style["balanced"]?[lang] != nil)
        #expect(lines.letter.close[lang] != nil)
    }
}
