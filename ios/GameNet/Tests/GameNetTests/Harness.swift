import Foundation
import Testing
@testable import GameNet

enum Node {
    static let path: String? = {
        let env = ProcessInfo.processInfo.environment["PATH"] ?? ""
        return (env.split(separator: ":").map(String.init) + ["/opt/homebrew/bin", "/usr/local/bin"])
            .map { $0 + "/node" }
            .first { FileManager.default.isExecutableFile(atPath: $0) }
    }()
    static let missing: Comment = "node was not found on PATH; tests against the real room server are skipped"

    static let tests = URL(filePath: #filePath).deletingLastPathComponent()
    static let repo = tests.appending(path: "../../../..").standardizedFileURL
    static func support(_ name: String) -> String { tests.appending(path: "Support/\(name)").path(percentEncoded: false) }
}

struct HarnessError: Error { var message: String }

/// A node process started by a test. Only these are ever stopped.
final class Child: @unchecked Sendable {
    private let process = Process()
    private let input = Pipe()
    private let lock = NSLock()
    private var buffer = Data()
    private var all: [String] = []

    var lines: [String] { lock.withLock { all } }

    init(_ arguments: [String], env: [String: String] = [:]) throws {
        let output = Pipe()
        process.executableURL = URL(filePath: Node.path!)
        process.arguments = arguments
        process.currentDirectoryURL = Node.repo
        // A clean environment: no key from the developer's shell can reach the server.
        process.environment = env
        process.standardInput = input
        process.standardOutput = output
        process.standardError = output
        output.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil } else { self?.take(data) }
        }
        try process.run()
    }

    private func take(_ data: Data) {
        lock.withLock {
            buffer.append(data)
            while let end = buffer.firstIndex(of: 10) {
                all.append(String(decoding: buffer[buffer.startIndex..<end], as: UTF8.self))
                buffer.removeSubrange(buffer.startIndex...end)
            }
        }
    }

    func line(containing marker: String, after count: Int = 0) async throws -> String {
        for _ in 0..<500 {
            if let found = lines.dropFirst(count).first(where: { $0.contains(marker) }) { return found }
            try await Task.sleep(for: .milliseconds(20))
        }
        throw HarnessError(message: "no \(marker) from node: \(lines)")
    }

    func send(_ command: String) async throws {
        let seen = lines.count
        try input.fileHandleForWriting.write(contentsOf: Data("\(command)\n".utf8))
        _ = try await line(containing: "OK \(command)", after: seen)
    }

    /// Writes one line and returns the next `REPLY` line, decoded.
    @MainActor func ask(_ command: [String: Any]) async throws -> Data {
        let seen = lines.count
        var data = try JSONSerialization.data(withJSONObject: command)
        data.append(10)
        try input.fileHandleForWriting.write(contentsOf: data)
        let reply = try await line(containing: "REPLY ", after: seen)
        return Data(reply.dropFirst(6).utf8)
    }

    func stop() {
        if process.isRunning { process.terminate() }
        process.waitUntilExit()
    }

    deinit { stop() }
}

func freePort() throws -> Int {
    let fd = socket(AF_INET, SOCK_STREAM, 0)
    defer { close(fd) }
    var address = sockaddr_in()
    address.sin_family = sa_family_t(AF_INET)
    var size = socklen_t(MemoryLayout<sockaddr_in>.size)
    let ok = withUnsafeMutablePointer(to: &address) { pointer in
        pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(fd, $0, size) == 0 && getsockname(fd, $0, &size) == 0 }
    }
    guard ok else { throw HarnessError(message: "no free port") }
    return Int(UInt16(bigEndian: address.sin_port))
}

final class MemoryTokenStore: HostTokenStore, @unchecked Sendable {
    private let lock = NSLock()
    private var value: HostCredential?
    func load() -> HostCredential? { lock.withLock { value } }
    func save(_ credential: HostCredential) { lock.withLock { value = credential } }
}

/// The real room server, with a proxy in front that the phones talk to.
@MainActor
final class Rig {
    let serverPort: Int
    private(set) var server: Child
    let proxy: Child
    let url: URL
    private var suites: [String] = []

    private init(serverPort: Int, server: Child, proxy: Child, url: URL) {
        self.serverPort = serverPort
        self.server = server
        self.proxy = proxy
        self.url = url
    }

    private static func launch(port: Int, env: [String: String]) async throws -> Child {
        let child = try Child(["--import", Node.support("watchdog.mjs"), "server/index.mjs"],
                              env: env.merging(["PORT": String(port)]) { $1 })
        _ = try await child.line(containing: "server on http://localhost:\(port)")
        return child
    }

    static func start(env: [String: String] = [:]) async throws -> Rig {
        let port = try freePort()
        let server = try await launch(port: port, env: env)
        let proxy = try Child([Node.support("proxy.mjs"), String(port)])
        let line = try await proxy.line(containing: "PORT ")
        let url = URL(string: "http://127.0.0.1:\(line.dropFirst(5))")!
        return Rig(serverPort: port, server: server, proxy: proxy, url: url)
    }

    func killServer() { server.stop() }
    func restartServer() async throws { server = try await Self.launch(port: serverPort, env: [:]) }

    func stop() {
        server.stop()
        proxy.stop()
        for suite in suites { UserDefaults.standard.removePersistentDomain(forName: suite) }
    }

    func defaults() -> UserDefaults {
        let suite = "GameNetTests.\(UUID().uuidString)"
        suites.append(suite)
        return UserDefaults(suiteName: suite)!
    }

    static var fast: RoomClient.Tuning {
        var t = RoomClient.Tuning()
        t.requestTimeout = 3
        t.backoffBase = 0.1
        t.backoffMax = 0.5
        t.weekRetry = 0.2
        t.weekRetryLimited = 0.5
        t.reportRetry = 0.3
        t.reportRetryMax = 1
        t.reportSpacing = 0
        t.budgetMax = 40
        return t
    }

    func client(defaults: UserDefaults? = nil, tuning: RoomClient.Tuning = Rig.fast,
                tokens: MemoryTokenStore = MemoryTokenStore()) -> RoomClient {
        RoomClient(baseURL: url, defaults: defaults ?? self.defaults(), tuning: tuning, tokens: tokens)
    }

    /// What the server holds, read past the proxy and on another "IP" so tests do not spend the phones' rate limit.
    func truth(_ code: String) async throws -> RoomState {
        var request = URLRequest(url: URL(string: "http://127.0.0.1:\(serverPort)/api/rooms/\(code)")!)
        request.setValue("10.9.9.9", forHTTPHeaderField: "x-forwarded-for")
        let (data, _) = try await URLSession.shared.data(for: request)
        return try JSONDecoder().decode(RoomState.self, from: data)
    }

    func player(_ code: String, _ client: RoomClient) async -> RoomPlayer? {
        (try? await truth(code))?.players.first { $0.id == client.session?.playerId }
    }

    /// Everything the clients sent through the proxy, as text.
    var wire: [String] {
        proxy.lines.filter { $0.hasPrefix("REQ ") }
            .map { String(decoding: Data(base64Encoded: String($0.dropFirst(4)))!, as: UTF8.self) }
    }

    /// The request lines and JSON bodies on the wire, in order, e.g. "POST /api/rooms/ABCD/join".
    var requests: [String] {
        wire.flatMap { chunk in
            chunk.components(separatedBy: "\r\n").flatMap { line in
                line.matches(of: /(GET|POST) (\/api\/[^ ]*) HTTP/).map { "\($0.1) \($0.2)" }
            }
        }
    }
}

/// Runs `body` with a fresh server and always stops it.
@MainActor
func withRig(env: [String: String] = [:], _ body: (Rig) async throws -> Void) async throws {
    let rig = try await Rig.start(env: env)
    defer { rig.stop() }
    try await body(rig)
}

@MainActor
func until(_ timeout: Duration = .seconds(8), _ condition: () async -> Bool) async -> Bool {
    let end = ContinuousClock.now + timeout
    while ContinuousClock.now < end {
        if await condition() { return true }
        try? await Task.sleep(for: .milliseconds(20))
    }
    return await condition()
}

func progress(_ day: Int, total: Int = 100, ended: Bool = false, features: Double = 0.3) -> RoomProgress {
    RoomProgress(day: day, total: total, tier: "finished", ranked: true, net: 50,
                 stats: RoomStats(health: 60, morale: 55, education: 50), ended: ended,
                 features: Array(repeating: features, count: 9), weekStyle: nil)
}
