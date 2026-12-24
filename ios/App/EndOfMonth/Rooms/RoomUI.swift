import GameNet

/// What the views show about the room this phone is in (or is entering).
struct RoomUI: Equatable, Sendable {
    var code: String
    var floor = 0
    var name = ""
    var joined = false
    var linked = false
    /// The server no longer has the room: the month is finished alone.
    var gone = false
    var isHost = false
    var phase: RoomPhase?
    var players: [RoomPlayer] = []
    var standings: [String] = []
    var playerID: String?
    var seed: Int?

    /// Someone connected has not finished their month, so the order can still change.
    var stillPlaying: Bool { players.contains { !$0.ended && $0.connected } }
}

extension RoomError {
    var messageKey: UIKey {
        switch self {
        case .notFound: .roomNotFound
        case .full: .roomFull
        case .alreadyStarted: .roomStarted
        case .network, .rateLimited, .server: .roomNetwork
        }
    }
}
