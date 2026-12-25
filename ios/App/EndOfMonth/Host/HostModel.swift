import Foundation
import GameCore
import GameNet
import Observation

/// The big screen of a room, run without playing, following `src/ui/host.ts`.
@MainActor
@Observable
final class HostModel {
    enum Stage: Equatable { case idle, connecting, lobby, running, finished }

    struct Row: Identifiable, Equatable {
        var id: String
        var rank: String
        var name: String
        var floor: String
        var day: String
        var total: String
        var tags: [String]
        var ranked: Bool
        var rent: Bool
        var offline: Bool
        var first: Bool
        var stats: [Double]
    }

    var lang: Lang
    var error: UIKey?
    var busy = false
    /// "Sure? Tap again" is showing on the finish button.
    var armed = false
    /// "Hanan's family moved into floor 3".
    var moveIn: String?
    /// How many families the final reveal has lit so far; nil outside a reveal.
    var revealed: Int?
    private(set) var code: String?

    @ObservationIgnored let client: RoomClient
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var known: Set<String> = []
    @ObservationIgnored private var lastPhase: RoomPhase?
    @ObservationIgnored private var bannerTask: Task<Void, Never>?
    @ObservationIgnored private var armTask: Task<Void, Never>?
    @ObservationIgnored private var revealTask: Task<Void, Never>?
    /// The order the lights come on in, fixed when the reveal starts: standings can change under it.
    @ObservationIgnored private var revealOrder: [String] = []
    /// This device ended the month, so nobody's score can change any more. (The room state does not say who did.)
    private var closedByHost = false
    /// `HOST_CONFIG` timings; shortened under test.
    @ObservationIgnored var armTime: Duration = .seconds(4)
    @ObservationIgnored var revealStep: Duration = .seconds(1.4)

    private static let codeKey = "akhershahr.host.code"

    init(lang: Lang, defaults: UserDefaults = .standard, client: RoomClient? = nil) {
        self.lang = lang
        self.defaults = defaults
        self.client = client ?? RoomClient(baseURL: AppConfig.serverURL, defaults: defaults)
    }

    var state: RoomState? { code == nil ? nil : client.state }
    var linked: Bool { client.isLinked }

    var stage: Stage {
        guard code != nil else { return .idle }
        return switch client.state?.phase {
        case nil: .connecting
        case .lobby: .lobby
        case .running: .running
        case .finished: .finished
        }
    }

    var revealDone: Bool { revealed.map { $0 >= revealOrder.count } ?? true }

    /// A room that finished by itself still takes scores from anyone who had not ended.
    var stillPlaying: Bool { !closedByHost && (state?.players.contains { !$0.ended && $0.connected } ?? false) }

    var winner: (name: String, points: String)? {
        guard let state, state.phase == .finished, revealDone, !stillPlaying, let id = state.standings.first,
              let player = state.players.first(where: { $0.id == id }) else { return nil }
        return (player.name, points(player.total) + " " + UIKey.hostPts(lang))
    }

    var floors: [HostFloor] {
        let players = state?.players ?? []
        // During the reveal the lights come on from last place to first.
        let lit: Set<String>? = revealDone ? nil : revealed.map { Set(revealOrder.suffix($0)) }
        return (1...8).map { floor in
            guard let player = players.first(where: { $0.floor == floor }) else { return HostFloor(floor: floor) }
            let shown = lit?.contains(player.id) ?? true
            return HostFloor(
                floor: floor, isLit: shown && (player.connected || revealed != nil), name: shown ? player.name : nil,
                isWinner: state?.phase == .finished && revealDone && !stillPlaying && state?.standings.first == player.id,
                isOffline: !player.connected && revealed == nil)
        }
    }

    var familyCount: String {
        let count = state?.players.count ?? 0
        return count == 0 ? UIKey.hostWaiting(lang)
            : UIKey.hostFamilies(lang, ["n": Format.num(count, lang), "max": Format.num(8, lang)])
    }

    /// Rows in the server's order: ranked players first, then unranked, greyed.
    var rows: [Row] {
        guard let state else { return [] }
        var rank = 0
        return state.standings.compactMap { id in state.players.first { $0.id == id } }.map { player in
            if player.ranked { rank += 1 }
            let rent = player.tier == "rent"
            var tags: [String] = []
            if rent { tags.append(UIKey.hostRent(lang)) }
            if state.phase == .finished, !player.ended, !rent, closedByHost || !player.connected {
                tags.append(UIKey.hostStopped(lang, ["d": Format.num(player.day, lang)]))
            }
            if !player.connected { tags.append(UIKey.hostOffline(lang)) }
            let day = player.ended ? UIKey.hostDone(lang)
                : player.day > 0 ? UIKey.hostDay(lang, ["d": Format.num(player.day, lang)]) : UIKey.hostNotYet(lang)
            return Row(
                id: player.id, rank: player.ranked ? Format.num(rank, lang) : "·", name: player.name,
                floor: UIKey.yourFloor(lang, ["n": Format.num(player.floor, lang)]), day: day,
                total: points(player.total), tags: tags, ranked: player.ranked, rent: player.ranked && rent,
                offline: !player.connected, first: player.ranked && rank == 1 && !rent && player.day > 0,
                stats: [player.stats.health, player.stats.morale, player.stats.education])
        }
    }

    private func points(_ total: Int) -> String {
        (total < 0 ? "\u{2212}" : "") + Format.num(abs(total), lang)
    }

    // MARK: Actions

    func open() async {
        guard !busy else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let made = try await client.createRoom()
            try await attach(made)
            defaults.set(made, forKey: Self.codeKey)
        } catch {
            self.error = .hostOpenFailed
        }
    }

    /// Follows a room and shows it.
    func attach(_ room: String) async throws {
        try await client.watch(code: room)
        code = room
        observe()
        changed()
    }

    /// Picks up the room this device had open before it was closed.
    func restore() async {
        guard code == nil, !busy, let saved = defaults.string(forKey: Self.codeKey) else { return }
        do {
            try await attach(saved)
            if !client.isHost { newRoom() }
        } catch RoomError.notFound {
            forget()
        } catch is CancellationError {
        } catch {
            self.error = .roomNetwork
        }
    }

    func start() async {
        await command { try await client.start() }
    }

    /// Ends the month for everyone, on the second tap only.
    func finish() async {
        if !armed {
            armed = true
            armTask?.cancel()
            armTask = Task { [armTime] in
                try? await Task.sleep(for: armTime)
                if !Task.isCancelled { armed = false }
            }
            return
        }
        armed = false
        armTask?.cancel()
        await command {
            try await client.finish()
            closedByHost = true
        }
    }

    private func command(_ action: () async throws -> Void) async {
        guard !busy else { return }
        busy = true
        error = nil
        do {
            try await action()
            changed()
        } catch RoomError.notFound {
            newRoom()
            error = .roomNotFound
        } catch RoomError.server("bad_host_token") {
            error = .hostBadToken
        } catch {
            self.error = .roomNetwork
        }
        busy = false
    }

    func newRoom() {
        revealTask?.cancel()
        bannerTask?.cancel()
        client.leave()
        forget()
        known = []
        lastPhase = nil
        moveIn = nil
        revealed = nil
        revealOrder = []
        closedByHost = false
        armed = false
    }

    private func forget() {
        code = nil
        defaults.removeObject(forKey: Self.codeKey)
    }

    func suspend() { client.suspend() }
    func resume() { client.resume() }

    // MARK: Following the room

    private func observe() {
        withObservationTracking {
            _ = client.state
        } onChange: { [weak self] in
            Task { @MainActor in
                guard let self, self.code != nil else { return }
                self.observe()
                self.changed()
            }
        }
    }

    private func changed() {
        guard let state = client.state else { return }
        let first = lastPhase == nil
        let arrivals = state.players.filter { !known.contains($0.id) }
        known.formUnion(arrivals.map(\.id))
        if !first, state.phase == .lobby, let player = arrivals.last {
            moveIn = UIKey.hostMoveIn(lang, ["name": player.name, "n": Format.num(player.floor, lang)])
            bannerTask?.cancel()
            bannerTask = Task {
                try? await Task.sleep(for: .seconds(3))
                if !Task.isCancelled { moveIn = nil }
            }
        }
        if state.phase == .finished, let lastPhase, lastPhase != .finished { reveal(state.standings) }
        lastPhase = state.phase
    }

    private func reveal(_ order: [String]) {
        moveIn = nil
        revealOrder = order
        revealed = 0
        revealTask?.cancel()
        revealTask = Task { [revealStep] in
            for lit in 1...max(1, order.count) {
                try? await Task.sleep(for: revealStep)
                if Task.isCancelled { return }
                revealed = lit
            }
        }
    }
}

struct HostFloor: Equatable, Sendable, Identifiable {
    var floor: Int
    var isLit = false
    var isMine = false
    var name: String?
    var isWinner = false
    var isOffline = false
    var id: Int { floor }
}
