import Foundation

/// JavaScript `Math.round`: halves go toward +infinity.
func jsRound(_ x: Double) -> Double {
    let f = x.rounded(.down)
    return x - f >= 0.5 ? f + 1 : f
}
