import SwiftUI

/// The game's colours, each with light, dark and increased-contrast values in the asset catalog.
/// Text colours meet 4.5:1 on `paper` and `card`; the `Fill` colours meet it under white text.
extension Color {
    static let paper = Color("Colors/Paper")
    static let card = Color("Colors/Card")
    static let paper2 = Color("Colors/Paper2")
    static let money = Color("Colors/Money")
    static let moneyFill = Color("Colors/MoneyFill")
    static let danger = Color("Colors/Danger")
    static let dangerFill = Color("Colors/DangerFill")
    static let warn = Color("Colors/Warn")
    static let amber = Color("Colors/Amber")
    static let accentBlue = Color("Colors/Link")
    static let deduct = Color("Colors/Deduct")
    static let inkSoft = Color("Colors/InkSoft")
}
