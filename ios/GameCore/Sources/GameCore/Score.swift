// Port of src/sim/score.ts. Read-only over a finished RunState.

public struct ScorePart: Codable, Sendable, Hashable {
    public enum Key: String, Codable, Sendable { case money, health, morale, education, zero }
    public var key: Key
    public var amount: Double
    /// Set for money and stat lines.
    public var value: Double?
    /// Set for zero-penalty lines.
    public var stat: StatKey?
    public var hits: Int?
}

public struct Score: Codable, Sendable, Hashable {
    public enum Tier: String, Codable, Sendable { case finished, rent }
    public var tier: Tier
    public var total: Double
    public var parts: [ScorePart]
    public var ranked: Bool
}

public func scoreRun(_ content: Content, _ s: RunState) -> Score {
    let w = content.config.score
    let saved = net(s)
    var parts = [ScorePart(key: .money, amount: jsRound(saved * w.money), value: saved)]
    for st in STATS {
        let value = jsRound(s.stats[st])
        parts.append(ScorePart(key: ScorePart.Key(rawValue: st.rawValue)!, amount: jsRound(value * w.stats[st]), value: value))
    }
    for st in STATS {
        let hits = s.zeroCount[st]
        if hits > 0 { parts.append(ScorePart(key: .zero, amount: -jsRound(Double(hits) * w.zeroPenalty), stat: st, hits: hits)) }
    }
    return Score(tier: s.endReason == .rent ? .rent : .finished, total: parts.reduce(0) { $0 + $1.amount },
                 parts: parts, ranked: !s.unranked)
}

/// Negative when `a` ranks above `b`, as the TypeScript comparator.
public func compareScores(_ a: Score, _ b: Score) -> Double {
    if a.tier != b.tier { return a.tier == .finished ? -1 : 1 }
    return b.total - a.total
}
