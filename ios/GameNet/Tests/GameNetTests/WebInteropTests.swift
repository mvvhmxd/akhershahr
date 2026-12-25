import Foundation
import Testing
@testable import GameNet

private let webFlags = ["--experimental-transform-types", "--experimental-eventsource"]

private let canRunWebClient: Bool = {
    guard let node = Node.path else { return false }
    let probe = Process()
    probe.executableURL = URL(filePath: node)
    probe.arguments = webFlags + ["-e", "new EventSource('http://127.0.0.1:1').close()"]
    probe.standardOutput = FileHandle.nullDevice
    probe.standardError = FileHandle.nullDevice
    guard (try? probe.run()) != nil else { return false }
    probe.waitUntilExit()
    return probe.terminationStatus == 0
}()

/// A website player (src/net/roomClient.ts, run by node) and an app player in one room.
@Suite(.enabled(if: canRunWebClient, "needs node 22.7 or later to run src/net/roomClient.ts"), .timeLimit(.minutes(1))) @MainActor
struct WebInteropTests {
    private struct Joined: Decodable { var playerId: String; var floor: Int }
    private struct Week: Decodable, Equatable { var features: [Double]?; var gone: Bool; var aborted: Bool }

    private func webPhone(_ rig: Rig) throws -> Child {
        try Child(webFlags + [Node.support("webclient.mjs"), "http://127.0.0.1:\(rig.serverPort)",
                              Node.repo.appending(path: "src/net/roomClient.ts").absoluteString])
    }

    private func ask<T: Decodable>(_ web: Child, _ command: [String: Any], as type: T.Type = T.self) async throws -> T {
        let data = try await web.ask(command)
        guard let value = try? JSONDecoder().decode(T.self, from: data) else {
            throw HarnessError(message: "web client: \(String(decoding: data, as: UTF8.self))")
        }
        return value
    }

    /// Both clients hold the same snapshot, and it satisfies `check`.
    private func agree(_ app: RoomClient, _ web: Child, _ check: (RoomState) -> Bool) async -> Bool {
        await until {
            guard let theirs: RoomState = try? await ask(web, ["op": "state"]), let ours = app.state else { return false }
            return ours == theirs && check(ours)
        }
    }

    private func webProgress(_ day: Int, total: Int, features: Double, ended: Bool) -> [String: Any] {
        ["op": "report", "progress": ["day": day, "total": total, "tier": "finished", "ranked": true, "net": total * 2,
                                      "stats": ["health": 70, "morale": 40, "education": 90], "ended": ended,
                                      "features": Array(repeating: features, count: 9), "weekStyle": "saver"]]
    }

    @Test func appHostsAndTheWebJoins() async throws {
        try await withRig { rig in
            let web = try webPhone(rig)
            defer { web.stop() }
            let app = rig.client()
            let code = try await app.createRoom()
            try await app.join(code: code, name: "Amal")
            let other: Joined = try await ask(web, ["op": "join", "code": code, "name": "أحمد"])
            #expect(app.floor == 1 && other.floor == 2)
            #expect(await agree(app, web) { $0.phase == .lobby && $0.players.map(\.name) == ["Amal", "أحمد"] && $0.players.allSatisfy(\.connected) })

            try await app.start()
            #expect(await agree(app, web) { $0.phase == .running })

            app.report(progress(7, total: 100, features: 1))
            _ = try await web.ask(webProgress(7, total: 300, features: 3, ended: false))
            #expect(await agree(app, web) { $0.players.map(\.total) == [100, 300] && $0.standings.first == other.playerId })

            let theirs: Week = try await ask(web, ["op": "week", "week": 2])
            #expect(theirs == Week(features: Array(repeating: 2, count: 9), gone: false, aborted: false))
            #expect(await app.weekFeatures(week: 2) == .features(theirs.features))

            app.report(progress(30, total: 900, ended: true))
            _ = try await web.ask(webProgress(30, total: 500, features: 3, ended: true))
            // Everyone connected has ended, so the server finishes the room itself.
            #expect(await agree(app, web) { $0.phase == .finished && $0.players.map(\.total) == [900, 500] })
            #expect(app.state?.players.last?.weekStyle == "saver")
        }
    }

    @Test func webHostsAndTheAppJoins() async throws {
        try await withRig { rig in
            struct Made: Decodable { var code: String }
            struct Empty: Decodable {}
            let web = try webPhone(rig)
            defer { web.stop() }
            let made: Made = try await ask(web, ["op": "create"])
            let host: Joined = try await ask(web, ["op": "join", "code": made.code, "name": "Omar"])
            let app = rig.client()
            try await app.join(code: made.code, name: "omar")
            #expect(app.session?.name == "omar 2" && app.floor == 2 && !app.isHost)
            let _: Empty = try await ask(web, ["op": "start"])
            #expect(await agree(app, web) { $0.phase == .running && $0.players.first?.id == host.playerId })
            app.report(progress(30, total: 40, ended: true))
            _ = try await web.ask(webProgress(30, total: 50, features: 1, ended: true))
            #expect(await agree(app, web) { $0.phase == .finished && $0.standings == [host.playerId, app.session!.playerId] })
        }
    }
}
