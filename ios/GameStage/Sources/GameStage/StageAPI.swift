import SwiftUI

/// A one-off reaction of the family to what just happened.
public enum StageReaction: Equatable, Sendable { case good, bad }

/// Everything the backdrop needs to know about the game.
public struct StageState: Equatable, Sendable {
    /// Icon of the card on show, nil = apartment.
    public var icon: String?
    /// For the per-card overrides in situations.json.
    public var cardID: String?
    /// mahmoud, hanan, youssef, mariam, teta, family.
    public var who: String?
    public var day: Int
    public var meterLow: Bool
    public var health: Double, morale: Double, education: Double
    public var reaction: StageReaction?
    /// Changes each time a reaction should play.
    public var reactionID: Int
    public var timeOfDay: StageTime
    /// Whom the reaction plays on, when that is not `who`: the app moves to the next card while the family is still
    /// reacting to the last one. "family" is everyone; nil means `who`.
    public var reactionWho: String?

    public init(icon: String? = nil, cardID: String? = nil, who: String? = nil, day: Int = 1, meterLow: Bool = false, health: Double = 70, morale: Double = 65, education: Double = 60, reaction: StageReaction? = nil, reactionID: Int = 0, timeOfDay: StageTime = .day, reactionWho: String? = nil) {
        self.icon = icon
        self.cardID = cardID
        self.who = who
        self.day = day
        self.meterLow = meterLow
        self.health = health
        self.morale = morale
        self.education = education
        self.reaction = reaction
        self.reactionID = reactionID
        self.timeOfDay = timeOfDay
        self.reactionWho = reactionWho
    }
}

/// The live 3D backdrop: the apartment, or the scene of the card on show.
public struct StageView: View {
    private let state: StageState
    private let insets: StageInsets
    @Environment(\.layoutDirection) private var layoutDirection
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase

    /// - Parameters:
    ///   - topInset: height covered by the HUD.
    ///   - bottomInset: height covered by the card sheet.
    ///   - leadingInset: width covered by a panel beside the scene, on the leading side.
    ///   - trailingInset: the same on the trailing side.
    public init(state: StageState, topInset: CGFloat = 0, bottomInset: CGFloat = 0, leadingInset: CGFloat = 0, trailingInset: CGFloat = 0) {
        self.state = state
        insets = StageInsets(top: topInset, bottom: bottomInset, leading: leadingInset, trailing: trailingInset)
    }

    public var body: some View {
        var insets = insets
        insets.rightToLeft = layoutDirection == .rightToLeft
        // The 3D view itself must not mirror, only the insets do.
        return StageRepresentable(state: state, insets: insets, reduceMotion: reduceMotion, active: scenePhase == .active)
            .environment(\.layoutDirection, .leftToRight)
            .accessibilityHidden(true)
    }
}
