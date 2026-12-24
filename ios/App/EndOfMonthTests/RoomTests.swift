import GameCore
import GameNet
import XCTest
@testable import EndOfMonth

/// Against `ios/App/Tools/test-server.mjs` on this machine; skipped when it is not running.
@MainActor
final class RoomTests: XCTestCase {
    private let server = URL(string: "http://127.0.0.1:8799")!
    private let control = URL(string: "http://127.0.0.1:8798")!

    override func setUp() async throws {
        do {
            _ = try await URLSession.shared.data(from: control.appending(path: "restore"))
        } catch {
            throw XCTSkip("start the local server first: node ios/App/Tools/test-server.mjs")
        }
    }

    private struct Room { var code: String; var token: String }

    /// The host is driven directly, as the big screen would be.
    private func post(_ path: String, _ body: [String: String]) async throws -> Data {
        var request = URLRequest(url: server.appending(path: path))
        request.httpMethod = "POST"
        request.httpBody = try JSONEncoder().encode(body)
        return try await URLSession.shared.data(for: request).0
    }

    private func openRoom() async throws -> Room {
        struct Made: Decodable { var code: String; var hostToken: String }
        let made = try JSONDecoder().decode(Made.self, from: try await post("api/rooms", [:]))
        return Room(code: made.code, token: made.hostToken)
    }

    private func start(_ room: Room) async throws {
        _ = try await post("api/rooms/\(room.code)/start", ["hostToken": room.token])
    }

    private func state(_ room: Room) async throws -> RoomState {
        let data = try await URLSession.shared.data(from: server.appending(path: "api/rooms/\(room.code)")).0
        return try JSONDecoder().decode(RoomState.self, from: data)
    }

    private struct Phone {
        let saveURL = Support.saveURL()
        let defaults = "akher-test-\(UUID().uuidString)"
    }

    private func launch(_ phone: Phone) async -> GameModel {
        let model = GameModel(store: SaveStore(url: phone.saveURL), sound: SilentSound(),
                              loadLibrary: { try GameLibrary.load(bundle: Support.resources) }, tapGuard: .zero)
        let url = server
        let suite = phone.defaults
        model.makeRoomClient = { RoomClient(baseURL: url, defaults: UserDefaults(suiteName: suite)!) }
        model.roomRetry = .milliseconds(300)
        await model.start()
        return model
    }

    private func until(_ what: String, seconds: Double = 30, _ done: () async throws -> Bool) async throws {
        let end = ContinuousClock.now + .seconds(seconds)
        while try await !done() {
            guard ContinuousClock.now < end else {
                XCTFail("timed out waiting for \(what)")
                throw CancellationError()
            }
            try await Task.sleep(for: .milliseconds(50))
        }
    }

    private func join(_ model: GameModel, _ code: String, name: String) async throws {
        model.openMultiplayer()
        model.submitCode(code.lowercased())
        XCTAssertEqual(model.page.name, "join")
        await model.join(name: name)
        try await until("\(name) in the lobby") { model.page.name != "join" }
    }

    private func playToEnding(_ model: GameModel, choice: Int, stopAt day: Int? = nil) async throws {
        for _ in 0..<800 {
            if model.page.name == "ending" { return }
            if let day, model.page.name == "evening", (model.run?.day ?? 0) >= day { return }
            if model.reading {
                try await until("the reading") { !model.reading }
                continue
            }
            Support.step(model, choice: choice)
        }
        XCTFail("stuck on \(model.page.name)")
    }

    func testTwoPlayersPlayARoomMonthAndTheSoloMonthIsUntouched() async throws {
        let room = try await openRoom()
        let first = Phone()
        let one = await launch(first)
        one.start(seed: 77)
        Support.step(one, choice: 0)
        Support.step(one, choice: 0)
        let solo = one.save.run
        XCTAssertNotNil(solo)
        one.quit()

        let two = await launch(Phone())
        try await join(one, room.code, name: "Nour")
        try await join(two, room.code, name: "Sami")
        try await until("both listed") { one.room?.players.count == 2 && two.room?.players.count == 2 }
        XCTAssertEqual(one.page.name, "wait")
        guard case .wait(let lobby) = one.page else { return XCTFail("no lobby") }
        XCTAssertEqual(lobby.roster.count, 2)
        XCTAssertFalse(lobby.canStart, "only the host starts")

        try await start(room)
        try await until("the month") { one.page.name == "morning" && two.page.name == "morning" }
        let seed = try await state(room).seed
        XCTAssertEqual(one.run?.seed, seed)
        XCTAssertEqual(one.run?.roomRun, true)
        XCTAssertEqual(one.run?.adapt, true)
        XCTAssertNotNil(one.hud?.room)

        try await playToEnding(one, choice: 0)
        try await playToEnding(two, choice: 3)
        if one.run?.endReason != .rent { XCTAssertNotNil(one.run?.styleByWeek[2], "the room was read before week 2") }
        try await until("standings", seconds: 60) {
            try await state(room).players.allSatisfy(\.ended)
        }
        try await until("the board") {
            guard case .ending(let page) = one.page else { return false }
            return page.board?.rows.count == 2 && page.board?.rows.allSatisfy { !$0.status.isEmpty } == true
        }
        guard case .ending(let ending) = one.page else { return XCTFail("not at the end") }
        XCTAssertEqual(ending.board?.rows.filter(\.isMe).count, 1)

        XCTAssertEqual(one.save.run, solo, "the room never touches the solo month")
        one.leaveRoom()
        XCTAssertEqual(one.page.name, "title")
        one.continueMonth()
        XCTAssertEqual(one.run, solo)
    }

    func testLostConnectionNeverBlocksAndReportsCatchUp() async throws {
        let room = try await openRoom()
        let model = await launch(Phone())
        try await join(model, room.code, name: "Laila")
        try await start(room)
        try await until("the month") { model.page.name == "morning" }
        try await until("linked") { model.room?.linked == true }

        _ = try await URLSession.shared.data(from: control.appending(path: "cut"))
        try await until("the indicator") { model.hud?.room?.linked == false }
        try await playToEnding(model, choice: 1, stopAt: 3)
        XCTAssertEqual(model.run?.day, 3, "play goes on without the server")
        let day = model.run!.day

        _ = try await URLSession.shared.data(from: control.appending(path: "restore"))
        try await until("linked again", seconds: 45) { model.room?.linked == true }
        try await until("the report") { try await state(room).players.first?.day == day }
    }

    func testRejoinAfterTheAppWasClosed() async throws {
        let room = try await openRoom()
        let phone = Phone()
        let before = await launch(phone)
        try await join(before, room.code, name: "Omar")
        try await start(room)
        try await until("the month") { before.page.name == "morning" }
        try await playToEnding(before, choice: 2, stopAt: 4)
        await before.store.flush()
        let run = before.run
        let player = before.room?.playerID

        let after = await launch(phone)
        XCTAssertEqual(after.run, run)
        XCTAssertEqual(after.page.name, "evening", "straight back where it was")
        try await until("rejoined") { after.room?.joined == true && after.room?.linked == true }
        XCTAssertEqual(after.room?.playerID, player)
        let players = try await state(room).players
        XCTAssertEqual(players.count, 1, "no second family")
    }

    func testAClosedRoomIsSaidAndTheMonthGoesOn() async throws {
        let room = try await openRoom()
        let model = await launch(Phone())
        try await join(model, room.code, name: "Dina")
        try await start(room)
        try await until("the month") { model.page.name == "morning" }
        model.room?.gone = true
        model.rebuild()
        XCTAssertNotNil(model.hud?.room?.closed)
        try await playToEnding(model, choice: 0, stopAt: 2)
        XCTAssertEqual(model.page.name, "evening")
    }

    func testWrongCodeAndUnreachableServerSaySo() async throws {
        let model = await launch(Phone())
        model.openMultiplayer()
        model.submitCode("12")
        guard case .multi(let page) = model.page else { return XCTFail("still choosing") }
        XCTAssertEqual(page.error, UIKey.roomCodeBad(.ar))
        model.submitCode("ZZZZ")
        await model.join(name: "x")
        guard case .join(let join) = model.page else { return XCTFail("still joining") }
        XCTAssertEqual(join.error, UIKey.roomNotFound(.ar))
        _ = try await URLSession.shared.data(from: control.appending(path: "cut"))
        await model.join(name: "x")
        guard case .join(let offline) = model.page else { return XCTFail("still joining") }
        XCTAssertEqual(offline.error, UIKey.roomNetwork(.ar))
    }

    func testLiveLinesFromTheLocalServerAreTagged() async throws {
        let model = await Support.model()
        model.lineSource = FamilyLineClient(baseURL: server)
        model.start(seed: 8)
        Support.play(model, choice: 0) { $0.name == "evening" }
        try await until("the live line") {
            if case .evening(let page) = model.page { return page.line.ai }
            return false
        }
    }
}

extension RoomTests {
    func testTheBigScreenFollowsARoomFromLobbyToReveal() async throws {
        let server = URL(string: "http://127.0.0.1:8799")!
        func post(_ path: String, _ body: [String: String]) async throws -> [String: Any] {
            var request = URLRequest(url: server.appending(path: path))
            request.httpMethod = "POST"
            request.httpBody = try JSONEncoder().encode(body)
            let data = try await URLSession.shared.data(for: request).0
            return (try JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        }
        func wait(_ what: String, _ done: () -> Bool) async throws {
            let end = ContinuousClock.now + .seconds(15)
            while !done() {
                guard ContinuousClock.now < end else { return XCTFail("timed out: \(what)") }
                try await Task.sleep(for: .milliseconds(50))
            }
        }
        let made = try await post("api/rooms", [:])
        let code = try XCTUnwrap(made["code"] as? String)
        let token = try XCTUnwrap(made["hostToken"] as? String)

        let defaults = try XCTUnwrap(UserDefaults(suiteName: "akher-host-\(UUID().uuidString)"))
        let host = HostModel(lang: .en, defaults: defaults, client: RoomClient(baseURL: server, defaults: defaults))
        host.revealStep = .milliseconds(100)
        XCTAssertEqual(host.stage, .idle)
        try await host.attach(code)
        try await wait("lobby") { host.stage == .lobby && host.linked }
        XCTAssertEqual(host.familyCount, UIKey.hostWaiting(.en))

        _ = try await post("api/rooms/\(code)/join", ["name": "Hoda"])
        _ = try await post("api/rooms/\(code)/join", ["name": "Adel"])
        try await wait("two families") { host.state?.players.count == 2 }
        try await wait("banner") { host.moveIn != nil }
        XCTAssertEqual(host.floors.filter(\.isLit).count, 2)

        _ = try await post("api/rooms/\(code)/start", ["hostToken": token])
        try await wait("running") { host.stage == .running }
        XCTAssertEqual(host.rows.count, 2)

        await host.finish()
        XCTAssertTrue(host.armed, "the first tap only arms")
        XCTAssertEqual(host.stage, .running)

        _ = try await post("api/rooms/\(code)/finish", ["hostToken": token])
        try await wait("finished") { host.stage == .finished }
        try await wait("the reveal") { host.revealDone && host.winner != nil }
        XCTAssertEqual(host.floors.filter(\.isWinner).count, 1)

        host.newRoom()
        XCTAssertEqual(host.stage, .idle)
    }
}
