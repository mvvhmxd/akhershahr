import SwiftUI

/// The game's colours, each with light, dark and increased-contrast values in the asset catalog.
/// Text colours meet 4.5:1 on `paper` and `card`; the `Fill` colours meet it under white text.
extension Color {
    static let paper = Color("Paper")
    static let card = Color("Card")
    static let paper2 = Color("Paper2")
    static let money = Color("Money")
    static let moneyFill = Color("MoneyFill")
    static let danger = Color("Danger")
    static let dangerFill = Color("DangerFill")
    static let warn = Color("Warn")
    static let amber = Color("Amber")
    static let accentBlue = Color("Link")
    static let deduct = Color("Deduct")
    static let inkSoft = Color("InkSoft")
}
