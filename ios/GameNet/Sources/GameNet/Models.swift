import Foundation

// Wire types of server/PROTOCOL.md, the same shapes as src/net/roomClient.ts.

public struct RoomStats: Codable, Equatable, Sendable {
    public var health: Double
    public var morale: Double
    public var education: Double

    public init(health: Double, morale: Double, education: Double) {
        self.health = health
        self.morale = morale
        self.education = education
    }
}

/// One player as the server broadcasts it.
public struct RoomPlayer: Codable, Equatable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var floor: Int
    public var day: Int
    public var total: Int
    public var joinedAt: Double
    public var tier: String
    public var ranked: Bool
    public var net: Double
    public var stats: RoomStats
    public var ended: Bool
    public var connected: Bool
    public var weekStyle: String?

    public init(id: String, name: String, floor: Int, day: Int, total: Int, joinedAt: Double, tier: String,
                ranked: Bool, net: Double, stats: RoomStats, ended: Bool, connected: Bool, weekStyle: String?) {
        self.id = id
        self.name = name
        self.floor = floor
        self.day = day
        self.total = total
        self.joinedAt = joinedAt
        self.tier = tier
        self.ranked = ranked
        self.net = net
        self.stats = stats
        self.ended = ended
        self.connected = connected
        self.weekStyle = weekStyle
    }
}

public enum RoomPhase: String, Codable, Sendable { case lobby, running, finished }

/// The whole room. `standings` holds player ids, best first.
public struct RoomState: Codable, Equatable, Sendable {
    public var code: String
    public var phase: RoomPhase
    public var seed: Int
    public var players: [RoomPlayer]
    public var standings: [String]

    public init(code: String, phase: RoomPhase, seed: Int, players: [RoomPlayer], standings: [String]) {
        self.code = code
        self.phase = phase
        self.seed = seed
        self.players = players
        self.standings = standings
    }
}

/// What a phone reports after each day and at the end of the month.
public struct RoomProgress: Codable, Equatable, Sendable {
    public var day: Int
    public var total: Int
    public var tier: String
    public var ranked: Bool
    public var net: Double
    public var stats: RoomStats
    public var ended: Bool
    /// The 9-number style-profile vector.
    public var features: [Double]
    public var weekStyle: String?

    public init(day: Int, total: Int, tier: String, ranked: Bool, net: Double, stats: RoomStats, ended: Bool,
                features: [Double], weekStyle: String?) {
        self.day = day
        self.total = total
        self.tier = tier
        self.ranked = ranked
        self.net = net
        self.stats = stats
        self.ended = ended
        self.features = features
        self.weekStyle = weekStyle
    }
}

/// What survives a relaunch so the phone can rejoin.
public struct RoomSession: Codable, Equatable, Sendable {
    public var code: String
    public var playerId: String
    public var name: String

    public init(code: String, playerId: String, name: String) {
        self.code = code
        self.playerId = playerId
        self.name = name
    }
}

public enum RoomError: Error, Equatable, Sendable {
    case notFound, full, alreadyStarted, network, rateLimited
    /// The server's machine code, e.g. `bad_host_token`.
    case server(String)
}

public enum WeekReading: Equatable, Sendable {
    case features([Double]?)
    case gone
    case cancelled
}
