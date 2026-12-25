import Foundation
import Observation
import os

/// One device's connection to one live room, as a player or as a host or viewer.
/// Behaves like `RoomClient` in src/net/roomClient.ts, plus what a phone needs: reconnecting,
/// suspend and resume, and a request budget.
@MainActor @Observable
public final class RoomClient {
    public private(set) var state: RoomState?
    /// The player this device is (or was, after a relaunch). Nil while only watching.
    public private(set) var session: RoomSession?
    public private(set) var floor: Int = 0
    /// True while the event stream is delivering.
    public private(set) var isLinked: Bool = false
    /// True when this device opened the current room.
    public private(set) var isHost: Bool = false
    /// The server answered 404 for the current room (expired, or the server restarted). The last `state`
    /// is kept; only the slow stream check goes on, and it clears this if the room answers again.
    public private(set) var isGone: Bool = false

    struct Tuning: Sendable {
        var requestTimeout: TimeInterval = 10
        /// The server sends a comment every 15 s.
        var streamSilence: TimeInterval = 45
        var backoffBase: Double = 1
        var backoffMax: Double = 15
        var weekRetry: Double = 1
        var weekRetryLimited: Double = 2.5
        var reportRetry: Double = 2
        var reportRetryMax: Double = 15
        /// Least time between two progress posts; reports made meanwhile collapse into the newest.
        var reportSpacing: Double = 1.2
        var budgetMax = 7
        var budgetWindow: Duration = .seconds(10)
    }

    private struct Saved: Codable {
        var session: RoomSession
        /// `leave()` was called: do not offer it as current, but still rejoin if the code is typed again.
        var left: Bool
    }

    static let sessionKey = "akhershahr.room.v1"
    private static let log = Logger(subsystem: "GameNet", category: "room")

    @ObservationIgnored private let http: HTTP
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let tuning: Tuning
    @ObservationIgnored private let tokens: any HostTokenStore
    @ObservationIgnored private let budget: RequestBudget
    @ObservationIgnored private var watcher: PathWatcher?

    @ObservationIgnored private var credential: HostCredential?
    /// The room this client is in. Nil before `join`/`watch` and after `leave`.
    @ObservationIgnored private var room: String?
    /// Changes whenever the room or player changes, so late answers for the old one are ignored.
    @ObservationIgnored private var generation = 0
    /// Changes on every `join`, `watch` and `leave`, so only the latest of them takes effect.
    @ObservationIgnored private var entry = 0
    @ObservationIgnored private var joining: (code: String, entry: Int, task: Task<Void, any Error>)?
    @ObservationIgnored private var suspended = false
    @ObservationIgnored private var needsRejoin = false

    @ObservationIgnored private var streamTask: Task<Void, Never>?
    @ObservationIgnored private var streamID = 0
    @ObservationIgnored private var backoffSleep: Task<Void, Never>?
    @ObservationIgnored private var rejoinTask: Task<Void, Never>?

    @ObservationIgnored private var unsent: RoomProgress?
    @ObservationIgnored private var sending = false
    @ObservationIgnored private var lastReport: ContinuousClock.Instant?
    @ObservationIgnored private var retryTask: Task<Void, Never>?
    @ObservationIgnored private var retryDelay: Double = 0

    public convenience init(baseURL: URL, defaults: UserDefaults = .standard) {
        self.init(baseURL: baseURL, defaults: defaults, tuning: Tuning(), tokens: KeychainHostTokenStore())
    }

    init(baseURL: URL, defaults: UserDefaults, tuning: Tuning, tokens: any HostTokenStore) {
        http = HTTP(base: baseURL)
        self.defaults = defaults
        self.tuning = tuning
        self.tokens = tokens
        budget = RequestBudget(max: tuning.budgetMax, window: tuning.budgetWindow)
        credential = tokens.load()
        if let saved = loadSaved(), !saved.left { session = saved.session }
        watcher = PathWatcher { [weak self] in Task { @MainActor in self?.networkReturned() } }
    }

    deinit { http.session.invalidateAndCancel() }

    // MARK: - Public

    /// Opens a new room and keeps its host token in the Keychain. Follow with `join` or `watch`.
    public func createRoom() async throws -> String {
        struct Created: Decodable { var code: String; var hostToken: String }
        let made: Created = try await call("api/rooms", body: [String: String]())
        let new = HostCredential(code: made.code, token: made.hostToken)
        credential = new
        tokens.save(new)
        refreshHost()
        return made.code
    }

    /// Joins the room, or rejoins when the saved session is for this code.
    public func join(code: String, name: String) async throws {
        guard let code = Self.normalizedCode(code) else { throw RoomError.notFound }
        // A double tap must not create two players.
        if let joining, joining.code == code, joining.entry == entry { return try await joining.task.value }
        entry += 1
        let mine = entry
        let task = Task { try await performJoin(code: code, name: name, entry: mine) }
        joining = (code, mine, task)
        defer { if joining?.entry == mine { joining = nil } }
        try await withTaskCancellationHandler { try await task.value } onCancel: { task.cancel() }
    }

    /// Follows a room without being a player (a projector, or a host who does not play).
    public func watch(code: String) async throws {
        guard let code = Self.normalizedCode(code) else { throw RoomError.notFound }
        entry += 1
        let mine = entry
        let snapshot: RoomState = try await call("api/rooms/\(code)")
        guard mine == entry else { throw CancellationError() }
        enter(code, session: nil)
        apply(snapshot)
        startStream()
    }

    /// Host only: lobby to running.
    public func start() async throws {
        try await command("start")
    }

    /// Host only: running to finished.
    public func finish() async throws {
        try await command("finish")
    }

    /// Reports progress. The newest report wins; it is kept and retried on network errors, 429 and 5xx.
    public func report(_ progress: RoomProgress) {
        guard room != nil, session != nil else { return }
        unsent = progress
        flush()
    }

    /// The room's frozen feature vector for a week (2..5). Keeps asking until the room answers,
    /// the room is gone or not running, or the task is cancelled.
    public func weekFeatures(week: Int) async -> WeekReading {
        struct Body: Encodable { var playerId: String; var week: Int }
        struct Answer: Decodable { var features: [Double]? }
        guard let code = room, let id = session?.playerId else { return Task.isCancelled ? .cancelled : .gone }
        let mine = generation
        while !Task.isCancelled, mine == generation {
            if isGone { return .gone }
            var delay = tuning.weekRetry
            if !suspended, !needsRejoin {
                do {
                    let answer: Answer = try await send("api/rooms/\(code)/week", body: Body(playerId: id, week: week))
                    guard mine == generation else { return .cancelled }
                    markAnswered()
                    return .features(answer.features)
                } catch let failure as HTTPFailure {
                    if Task.isCancelled { break }
                    if failure.status == 404, mine == generation { markGone() }
                    if failure.status == 404 || failure.status == 409 { return .gone }
                    if failure.status == 400 { Self.log.error("Room week request rejected: \(failure.code, privacy: .public)") }
                    if failure.status == 429 { delay = tuning.weekRetryLimited * .random(in: 1...1.5) }
                } catch {
                    break // cancelled while waiting for a request slot
                }
            }
            try? await Task.sleep(for: .seconds(delay))
        }
        return .cancelled
    }

    /// The app is going to the background: close the stream and stop retrying. Nothing is forgotten.
    public func suspend() {
        guard !suspended else { return }
        suspended = true
        stopTasks()
    }

    /// Back in the foreground: rejoin, then send what is waiting.
    public func resume() {
        guard suspended else { return }
        suspended = false
        guard room != nil else { return }
        if session == nil || isGone { startStream() } else { rejoin() }
    }

    /// Leaves the room. Typing the same code again still returns this player.
    public func leave() {
        entry += 1
        if var saved = loadSaved(), saved.session.code == room ?? session?.code {
            saved.left = true
            store(saved)
        }
        enter(nil, session: nil)
    }

    /// Four letters, uppercased, or nil: the rule of `roomCodeFromUrl`.
    public static func normalizedCode(_ raw: String) -> String? {
        let code = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard code.unicodeScalars.count == 4,
              code.unicodeScalars.allSatisfy({ ("a"..."z").contains($0) || ("A"..."Z").contains($0) })
        else { return nil }
        return code.uppercased()
    }

    // MARK: - Joining

    private struct JoinBody: Encodable { var name: String; var playerId: String? }
    private struct Joined: Decodable { var playerId: String; var floor: Int; var state: RoomState }

    private func performJoin(code: String, name: String, entry mine: Int) async throws {
        let known = loadSaved().flatMap { $0.session.code == code ? $0.session.playerId : nil }
        // The server cuts names to 16 characters; this only keeps the body under its 4 KB limit.
        let short = String(String.UnicodeScalarView(name.unicodeScalars.prefix(64)))
        let joined: Joined
        do {
            joined = try await call("api/rooms/\(code)/join", body: JoinBody(name: short, playerId: known))
        } catch RoomError.notFound {
            if mine == entry, code == room { markGone() } // a rejoin of the current room
            throw RoomError.notFound
        }
        let own = joined.state.players.first { $0.id == joined.playerId }
        let new = RoomSession(code: code, playerId: joined.playerId, name: own?.name ?? short)
        guard mine == entry, !Task.isCancelled else {
            // Abandoned, but the server has the player: remember it so the next join is the same one.
            if joining == nil || joining?.entry == mine { store(Saved(session: new, left: true)) }
            throw CancellationError()
        }
        store(Saved(session: new, left: false))
        enter(code, session: new)
        floor = joined.floor
        apply(joined.state)
        startStream()
        flush()
    }

    private func rejoin() {
        guard let code = room, let current = session else { return }
        needsRejoin = true
        rejoinTask?.cancel()
        let mine = generation
        rejoinTask = Task { [weak self] in
            var attempt = 0
            while !Task.isCancelled {
                guard let self, mine == self.generation else { return }
                do {
                    let joined: Joined = try await self.send("api/rooms/\(code)/join",
                                                             body: JoinBody(name: current.name, playerId: current.playerId))
                    guard !Task.isCancelled, mine == self.generation else { return }
                    let new = RoomSession(code: code, playerId: joined.playerId, name: current.name)
                    self.session = new
                    self.store(Saved(session: new, left: false))
                    self.floor = joined.floor
                    self.markAnswered()
                    self.apply(joined.state)
                    break
                } catch let failure as HTTPFailure where failure.isTransient {
                    let delay = self.backoff(attempt)
                    attempt += 1
                    await self.interruptibleSleep(delay)
                } catch {
                    if Task.isCancelled || mine != self.generation { return }
                    if (error as? HTTPFailure)?.status == 404 { self.markGone() }
                    break
                }
            }
            guard let self, !Task.isCancelled, mine == self.generation else { return }
            self.needsRejoin = false
            self.startStream()
            self.flush()
        }
    }

    // MARK: - Room bookkeeping

    /// Switches to another room or player, dropping everything that belonged to the old one.
    private func enter(_ code: String?, session new: RoomSession?) {
        let same = code != nil && code == room && new?.playerId == session?.playerId
        stopTasks()
        if !same {
            generation += 1
            unsent = nil
            state = nil
            floor = 0
        }
        room = code
        session = new
        markAnswered()
        refreshHost()
    }

    private func stopTasks() {
        streamTask?.cancel()
        streamID += 1
        rejoinTask?.cancel()
        retryTask?.cancel()
        backoffSleep?.cancel()
        needsRejoin = false
        isLinked = false
    }

    private func refreshHost() {
        let now = room != nil && credential?.code == room
        if isHost != now { isHost = now }
    }

    private func markGone() {
        retryTask?.cancel()
        if !isGone { isGone = true }
    }

    private func markAnswered() {
        if isGone { isGone = false }
    }

    private func apply(_ new: RoomState) {
        guard new.code == room else { return }
        // An answer to a POST can be older than what the stream already delivered.
        if let old = state, old.seed == new.seed, rank(new.phase) < rank(old.phase) { return }
        if state != new { state = new }
        if let id = session?.playerId, let me = new.players.first(where: { $0.id == id }), me.floor != floor { floor = me.floor }
    }

    private func rank(_ phase: RoomPhase) -> Int {
        switch phase {
        case .lobby: 0
        case .running: 1
        case .finished: 2
        }
    }

    private func loadSaved() -> Saved? {
        defaults.data(forKey: Self.sessionKey).flatMap { try? JSONDecoder().decode(Saved.self, from: $0) }
    }

    private func store(_ saved: Saved) {
        if let data = try? JSONEncoder().encode(saved) { defaults.set(data, forKey: Self.sessionKey) }
    }

    // MARK: - Requests

    /// One request within the budget. Throws `HTTPFailure`, or `CancellationError` while waiting.
    private func send<Answer: Decodable>(_ path: String, body: (some Encodable)? = String?.none, reserve: Int = 0) async throws -> Answer {
        let data = try body.map { try JSONEncoder().encode($0) }
        let slot = try await budget.acquire(reserve: reserve)
        do {
            let answer = try await http.data(http.request(path, body: data, timeout: tuning.requestTimeout))
            guard let value = try? JSONDecoder().decode(Answer.self, from: answer) else {
                throw HTTPFailure(status: 200, code: "bad_response")
            }
            return value
        } catch let failure as HTTPFailure {
            if failure.status == 0 { budget.refund(slot) }
            throw failure
        }
    }

    /// `send` with the errors the public methods throw.
    private func call<Answer: Decodable>(_ path: String, body: (some Encodable)? = String?.none) async throws -> Answer {
        do {
            return try await send(path, body: body)
        } catch let failure as HTTPFailure {
            try Task.checkCancellation()
            throw failure.roomError
        }
    }

    private func command(_ action: String) async throws {
        guard let code = room ?? credential?.code else { throw RoomError.notFound }
        guard let credential, credential.code == code else { throw RoomError.server("bad_host_token") }
        let new: RoomState = try await call("api/rooms/\(code)/\(action)", body: ["hostToken": credential.token])
        if new.code == room { markAnswered() }
        apply(new)
    }

    // MARK: - Progress

    private var canSend: Bool { room != nil && session != nil && !suspended && !needsRejoin && !isGone }

    /// One sender at a time, so reports never overtake each other.
    private func flush() {
        guard !sending, unsent != nil, canSend else { return }
        sending = true
        retryTask?.cancel()
        Task { await drain() }
    }

    private func drain() async {
        let mine = generation
        while mine == generation, canSend, unsent != nil {
            if let lastReport {
                let wait = .seconds(tuning.reportSpacing) - (ContinuousClock.now - lastReport)
                if wait > .zero { try? await Task.sleep(for: wait) }
            }
            // Take a slot first and the report second, so the newest one goes out.
            guard let slot = try? await budget.acquire(reserve: 1) else { break }
            guard mine == generation, canSend, let code = room, let id = session?.playerId, let progress = unsent else {
                budget.refund(slot)
                break
            }
            unsent = nil
            lastReport = .now
            guard let body = try? JSONEncoder().encode(ProgressBody(playerId: id, progress: progress)) else {
                budget.refund(slot) // non-finite numbers: the server would reject it too
                continue
            }
            do {
                _ = try await http.data(http.request("api/rooms/\(code)/progress", body: body, timeout: tuning.requestTimeout))
                retryDelay = 0
                if mine == generation { markAnswered() }
            } catch {
                if error.status == 0 { budget.refund(slot) }
                if error.status == 404, mine == generation { markGone() }
                guard error.isTransient else {
                    Self.log.notice("Progress report rejected: \(error.code, privacy: .public)")
                    continue
                }
                if mine == generation {
                    unsent = unsent ?? progress
                    scheduleRetry()
                }
                break
            }
        }
        sending = false
        if mine != generation { flush() }
    }

    /// The web client retries only on the next report or reconnect; after the last day there is no next report.
    private func scheduleRetry() {
        retryDelay = min(max(retryDelay * 2, tuning.reportRetry), tuning.reportRetryMax)
        let delay = retryDelay * .random(in: 0.75...1.25)
        retryTask?.cancel()
        retryTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            if !Task.isCancelled { self?.flush() }
        }
    }

    private struct ProgressBody: Encodable {
        var playerId: String
        var progress: RoomProgress

        private enum Key: String, CodingKey { case playerId }

        func encode(to encoder: any Encoder) throws {
            try progress.encode(to: encoder)
            var container = encoder.container(keyedBy: Key.self)
            try container.encode(playerId, forKey: .playerId)
        }
    }

    // MARK: - Event stream

    private func startStream() {
        streamTask?.cancel()
        streamID += 1
        backoffSleep?.cancel()
        isLinked = false
        guard !suspended, let code = room else { return }
        let id = streamID
        let request = http.request("api/rooms/\(code)/events",
                                   query: session.map { [URLQueryItem(name: "playerId", value: $0.playerId)] } ?? [],
                                   timeout: tuning.streamSilence) // the idle timeout is the silence watchdog
        let urlSession = http.session
        streamTask = Task { [weak self] in
            var attempt = 0
            while !Task.isCancelled {
                guard let budget = self?.budget, let slot = try? await budget.acquire() else { return }
                let end = await Self.read(request, session: urlSession) { [weak self] data in
                    await self?.received(data, stream: id)
                }
                if end.status == 0 { budget.refund(slot) }
                guard let self, !Task.isCancelled, id == self.streamID else { return }
                if self.isLinked { self.isLinked = false }
                if end.delivered { attempt = 0 }
                // A 404 means the room (or the server's memory of it) is gone: ask only rarely.
                if end.status == 404 { self.markGone() }
                let delay = self.isGone ? self.tuning.backoffMax : self.backoff(attempt)
                attempt += 1
                await self.interruptibleSleep(delay)
            }
        }
    }

    /// Reads one connection until it ends, off the main actor.
    private nonisolated static func read(_ request: URLRequest, session: URLSession,
                                         deliver: @Sendable (String) async -> Void) async -> (status: Int, delivered: Bool) {
        var status = 0
        var delivered = false
        do {
            let (bytes, response) = try await session.bytes(for: request)
            defer { bytes.task.cancel() }
            status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard status == 200 else { return (status, false) }
            var parser = SSEParser()
            for try await byte in bytes {
                if let event = parser.push(byte), event.type == "state" {
                    delivered = true
                    await deliver(event.data)
                }
            }
        } catch {
            // Dropped, silent too long, or cancelled: the caller reconnects.
        }
        return (status, delivered)
    }

    private func received(_ data: String, stream id: Int) {
        guard id == streamID, let new = try? JSONDecoder().decode(RoomState.self, from: Data(data.utf8)) else { return }
        // Every event is a full snapshot, newer than anything held.
        guard new.code == room else { return }
        let wasGone = isGone
        markAnswered()
        if state != new { state = new }
        if let me = new.players.first(where: { $0.id == session?.playerId }), me.floor != floor { floor = me.floor }
        if !isLinked || wasGone {
            isLinked = true
            flush()
        }
    }

    private func backoff(_ attempt: Int) -> Double {
        min(tuning.backoffBase * pow(2, Double(min(attempt, 10))), tuning.backoffMax) * .random(in: 0.5...1)
    }

    private func interruptibleSleep(_ seconds: Double) async {
        let sleep = Task { _ = try? await Task.sleep(for: .seconds(seconds)) }
        backoffSleep = sleep
        await withTaskCancellationHandler { await sleep.value } onCancel: { sleep.cancel() }
    }

    /// The old connection is probably dead: reconnect now instead of waiting for the backoff or the watchdog.
    func networkReturned() {
        guard !suspended, room != nil else { return }
        if needsRejoin {
            backoffSleep?.cancel()
        } else {
            startStream()
            flush()
        }
    }
}
