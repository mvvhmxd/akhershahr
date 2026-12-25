import Foundation
import Testing
@testable import GameNet

/// Against the real server code in server/, started locally.
@Suite(.enabled(if: Node.path != nil, Node.missing), .timeLimit(.minutes(2))) @MainActor
struct RoomTests {
    /// A hosting device that only watches, plus `count` phones in its lobby.
    private func room(_ rig: Rig, players count: Int, names: [String] = []) async throws -> (String, RoomClient, [RoomClient]) {
        let host = rig.client()
        let code = try await host.createRoom()
        try await host.watch(code: code)
        var phones: [RoomClient] = []
        for i in 0..<count {
            let phone = rig.client()
            try await phone.join(code: code, name: i < names.count ? names[i] : "P\(i + 1)")
            phones.append(phone)
        }
        return (code, host, phones)
    }

    private func running(_ clients: [RoomClient]) async -> Bool {
        await until { clients.allSatisfy { $0.state?.phase == .running && $0.isLinked } }
    }

    @Test func createJoinStart() async throws {
        try await withRig { rig in
            let (code, host, phones) = try await room(rig, players: 8, names: ["Amal", "Omar", "omar", "أحمد", "", "Omar"])
            #expect(RoomClient.normalizedCode(code) == code)
            #expect(host.isHost && host.session == nil && host.floor == 0)
            #expect(await until { host.state?.players.count == 8 && host.isLinked })
            #expect(phones.map(\.floor) == Array(1...8))
            #expect(phones.prefix(6).map { $0.session!.name } == ["Amal", "Omar", "omar 2", "أحمد", "Player", "Omar 3"])
            #expect(phones.allSatisfy { !$0.isHost && $0.state?.seed == host.state?.seed })
            #expect(await until { phones.allSatisfy { $0.isLinked && $0.state?.players.count == 8 } })

            await #expect(throws: RoomError.full) { try await rig.client().join(code: code, name: "Ninth") }
            await #expect(throws: RoomError.notFound) { try await rig.client().join(code: "ZZZZ", name: "x") }
            await #expect(throws: RoomError.notFound) { try await rig.client().watch(code: "ZZZZ") }
            await #expect(throws: RoomError.notFound) { try await rig.client().join(code: "12", name: "x") }
            await #expect(throws: RoomError.server("bad_host_token")) { try await phones[0].start() }

            // join is case-insensitive, like the web address
            try await host.start()
            #expect(host.state?.phase == .running)
            #expect(await running(phones + [host]))
            await #expect(throws: RoomError.server("not_in_lobby")) { try await host.start() }
        }
    }

    @Test func alreadyStartedAndDoubleTap() async throws {
        try await withRig { rig in
            let host = rig.client()
            let code = try await host.createRoom()
            let phone = rig.client()
            async let first: Void = phone.join(code: code.lowercased(), name: "Nour")
            async let second: Void = phone.join(code: code, name: "Nour")
            _ = try await (first, second)
            #expect(try await rig.truth(code).players.count == 1)
            try await host.start() // no watch needed
            await #expect(throws: RoomError.alreadyStarted) { try await rig.client().join(code: code, name: "Late") }
        }
    }

    @Test func hostTokenStaysSecret() async throws {
        try await withRig { rig in
            let tokens = MemoryTokenStore()
            let defaults = rig.defaults()
            let host = rig.client(defaults: defaults, tokens: tokens)
            let code = try await host.createRoom()
            try await host.join(code: code, name: "Host")
            #expect(host.isHost)
            let other = rig.client()
            try await other.join(code: code, name: "Guest")
            try await host.start()
            try await host.finish()
            let token = try #require(tokens.load()?.token)
            let holding = rig.wire.filter { $0.contains(token) }
            #expect(!holding.isEmpty)
            #expect(rig.requests.allSatisfy { !$0.contains(token) })
            #expect(holding.allSatisfy { $0.contains("\"hostToken\"") })
            let states = String(decoding: try JSONEncoder().encode([host.state, other.state]), as: UTF8.self)
            #expect(!states.contains(token))
            #expect(!"\(defaults.dictionaryRepresentation())".contains(token))
            #expect(!"\(String(describing: defaults.data(forKey: RoomClient.sessionKey).map { String(decoding: $0, as: UTF8.self) }))".contains(token))
            #expect(rig.wire.filter { $0.contains("HTTP/1.1") }.allSatisfy { $0.contains("User-Agent: \(HTTP.userAgent)\r\n") })
            // A relaunched host is still the host.
            let relaunched = rig.client(defaults: defaults, tokens: tokens)
            try await relaunched.watch(code: code)
            #expect(relaunched.isHost)
        }
    }

    @Test func watcherReconnects() async throws {
        try await withRig { rig in
            let (code, host, _) = try await room(rig, players: 0)
            #expect(await until { host.isLinked })
            try await rig.proxy.send("down")
            #expect(await until { !host.isLinked })
            try await rig.proxy.send("up")
            let phone = rig.client()
            try await phone.join(code: code, name: "While away")
            #expect(await until { host.isLinked && host.state?.players.map(\.name) == ["While away"] })
            #expect(rig.requests.filter { $0.hasPrefix("GET") && $0.contains("/events") && !$0.contains("playerId") }.count >= 2)
            #expect(try await rig.truth(code).players.count == 1) // watching adds nobody
        }
    }

    @Test func rejoinAfterLosingTheStreamAndAfterRelaunch() async throws {
        try await withRig { rig in
            let (code, host, phones) = try await room(rig, players: 2)
            let defaults = rig.defaults()
            let third = rig.client(defaults: defaults)
            try await third.join(code: code, name: "Sara")
            try await host.start()
            #expect(await running(phones + [third]))

            try await rig.proxy.send("drop")
            #expect(await until { phones[0].isLinked == false || third.isLinked == false })
            #expect(await running(phones + [third, host]))
            #expect(third.floor == 3 && third.state?.players.count == 3)

            // Force quit: a new client on the same defaults.
            third.suspend()
            let again = rig.client(defaults: defaults)
            #expect(again.session == third.session && again.state == nil)
            try await again.join(code: code, name: "Someone else")
            #expect(again.floor == 3 && again.session?.name == "Sara")
            #expect(again.session?.playerId == third.session?.playerId)

            // Leaving forgets it as current, but the same code still returns the same player.
            again.leave()
            #expect(again.session == nil && again.state == nil && again.floor == 0 && !again.isLinked)
            #expect(rig.client(defaults: defaults).session == nil)
            try await again.join(code: code, name: "Sara")
            let restored = rig.client(defaults: defaults)
            #expect(restored.session != nil)
            restored.leave() // dismissed without rejoining
            #expect(rig.client(defaults: defaults).session == nil)
            again.leave()
            try await again.join(code: code, name: "Sara")
            #expect(again.floor == 3)
            #expect(try await rig.truth(code).players.count == 3)
        }
    }

    @Test func serverKilledAndRestarted() async throws {
        try await withRig { rig in
            let (code, host, phones) = try await room(rig, players: 2)
            try await host.start()
            #expect(await running(phones))

            rig.killServer()
            #expect(await until { !phones[0].isLinked && !host.isLinked })
            #expect(!phones[0].isGone && !host.isGone) // unreachable is not gone
            phones[0].report(progress(2))
            let reading = Task { await phones[1].weekFeatures(week: 2) }
            await #expect(throws: RoomError.network) { try await rig.client().join(code: code, name: "x") }
            try await rig.restartServer()

            // The rooms were in memory: they are gone.
            #expect(await reading.value == .gone)
            await #expect(throws: RoomError.notFound) { try await rig.client().join(code: code, name: "x") }
            await #expect(throws: RoomError.notFound) { try await host.start() }
            #expect(await until { phones.allSatisfy(\.isGone) && host.isGone })
            #expect(!phones[0].isLinked && phones[0].state?.phase == .running) // last snapshot is kept
            // Nothing but the slow stream check goes on.
            let before = rig.requests.count
            phones[0].report(progress(3))
            #expect(await phones[1].weekFeatures(week: 3) == .gone)
            try await Task.sleep(for: .milliseconds(1300))
            let later = rig.requests.dropFirst(before)
            #expect(later.allSatisfy { $0.hasPrefix("GET") && $0.contains("/events") })
            #expect(later.count <= 9, "\(later.count) checks by three clients in 1.3 s") // one per 0.5 s each
            phones[1].leave()
            #expect(!phones[1].isGone)

            // The same clients can open and join a new room.
            let next = try await host.createRoom()
            try await host.watch(code: next)
            try await phones[0].join(code: next, name: "Back")
            #expect(await until { host.isLinked && phones[0].isLinked && host.state?.code == next })
            #expect(!host.isGone && !phones[0].isGone)
        }
    }

    @Test func offlineReportIsDeliveredNewestOnly() async throws {
        try await withRig { rig in
            let (code, host, phones) = try await room(rig, players: 2)
            try await host.start()
            #expect(await running(phones))
            try await rig.proxy.send("down")
            #expect(await until { !phones[0].isLinked })
            for day in 1...3 { phones[0].report(progress(day, total: day * 100)) }
            try await Task.sleep(for: .seconds(1))
            #expect(await rig.player(code, phones[0])?.day == 0)
            try await rig.proxy.send("up")
            #expect(await until { await rig.player(code, phones[0])?.day == 3 })
            #expect(await rig.player(code, phones[0])?.total == 300)
            #expect(rig.requests.filter { $0.hasSuffix("/progress") }.count == 1)
        }
    }

    @Test func rateLimitedReportIsKept() async throws {
        try await withRig { rig in
            let (code, host, phones) = try await room(rig, players: 1)
            try await host.start()
            #expect(await running(phones))
            // Use up this IP's allowance, as other phones on the same wifi could.
            for _ in 0..<60 {
                _ = try await URLSession.shared.data(from: URL(string: "http://127.0.0.1:\(rig.serverPort)/api/rooms/\(code)")!)
            }
            await #expect(throws: RoomError.rateLimited) { try await rig.client().join(code: code, name: "x") }
            phones[0].report(progress(4))
            #expect(await until(.seconds(15)) { await rig.player(code, phones[0])?.day == 4 })
            #expect(rig.requests.filter { $0.hasSuffix("/progress") }.count >= 2)
            #expect(!phones[0].isGone)
        }
    }

    @Test func goingBackInDays() async throws {
        try await withRig { rig in
            let (code, host, phones) = try await room(rig, players: 1)
            try await host.start()
            #expect(await running(phones))
            let phone = phones[0]
            let posts = { rig.requests.filter { $0.hasSuffix("/progress") }.count }
            phone.report(progress(5, total: 500))
            #expect(await until { await rig.player(code, phone)?.day == 5 })
            phone.report(progress(3, total: 300))
            #expect(await until { posts() == 2 })
            try await Task.sleep(for: .seconds(1)) // a rejected report is not retried
            #expect(posts() == 2)
            #expect(await rig.player(code, phone)?.total == 500)
            phone.report(progress(6, total: 600))
            #expect(await until { await rig.player(code, phone)?.day == 6 })
            #expect(!phone.isGone) // 409 is not gone
        }
    }

    @Test func weekFeaturesAreFrozenAndShared() async throws {
        try await withRig { rig in
            let (code, host, phones) = try await room(rig, players: 8)
            #expect(await phones[0].weekFeatures(week: 2) == .gone) // not running yet
            #expect(await host.weekFeatures(week: 2) == .gone) // not a player
            try await host.start()
            #expect(await running(phones))
            for (i, phone) in phones.enumerated() { phone.report(progress(7, features: Double(i + 1))) }
            #expect(await until { (try? await rig.truth(code))?.players.allSatisfy { $0.day == 7 } == true })

            let first = await phones[0].weekFeatures(week: 2)
            #expect(first == .features(Array(repeating: 4.5, count: 9)))
            phones[1].report(progress(8, features: 100))
            #expect(await until { await rig.player(code, phones[1])?.day == 8 })
            for phone in phones { #expect(await phone.weekFeatures(week: 2) == first) }

            try await rig.proxy.send("down")
            let reading = Task { await phones[0].weekFeatures(week: 3) }
            try await Task.sleep(for: .milliseconds(600))
            reading.cancel()
            #expect(await reading.value == .cancelled)
            let leaving = Task { await phones[1].weekFeatures(week: 3) }
            try await Task.sleep(for: .milliseconds(300))
            phones[1].leave()
            #expect(await leaving.value == .cancelled)
            let waiting = Task { await phones[2].weekFeatures(week: 3) }
            try await Task.sleep(for: .milliseconds(600))
            try await rig.proxy.send("up")
            guard case .features(.some) = await waiting.value else {
                Issue.record("no reading once back online")
                return
            }
        }
    }

    @Test func suspendAndResume() async throws {
        try await withRig { rig in
            let (code, host, phones) = try await room(rig, players: 2)
            try await host.start()
            #expect(await running(phones))
            let phone = phones[0]
            phone.suspend()
            host.suspend()
            #expect(!phone.isLinked && !host.isLinked)
            try await Task.sleep(for: .milliseconds(300))
            let before = rig.requests.count
            phone.report(progress(2))
            try await Task.sleep(for: .seconds(1))
            #expect(rig.requests.count == before)

            phone.resume()
            host.resume()
            #expect(await until { await rig.player(code, phone)?.day == 2 })
            #expect(await running(phones + [host]))
            let mine = rig.requests.dropFirst(before).filter { $0.hasSuffix("/join") || $0.hasSuffix("/progress") }
            #expect(mine.map { $0.components(separatedBy: "/").last! } == ["join", "progress"])
            #expect(phone.floor == 1)

            // Resume while still offline keeps trying.
            phone.suspend()
            try await rig.proxy.send("down")
            phone.resume()
            phone.report(progress(3))
            try await Task.sleep(for: .milliseconds(700))
            try await rig.proxy.send("up")
            #expect(await until { await rig.player(code, phone)?.day == 3 })
            #expect(await until { phone.isLinked })
        }
    }

    @Test func finishing() async throws {
        try await withRig { rig in
            let (code, host, phones) = try await room(rig, players: 3)
            await #expect(throws: RoomError.server("not_running")) { try await host.finish() }
            try await host.start()
            #expect(await running(phones))
            phones[0].report(progress(30, total: 10, ended: true))
            phones[1].report(progress(30, total: 20, ended: true))
            #expect(await until { host.state?.players.filter(\.ended).count == 2 })
            #expect(host.state?.phase == .running)
            try await host.finish()
            #expect(await until { phones.allSatisfy { $0.state?.phase == .finished } })
            #expect(host.state?.standings == [1, 0, 2].map { phones[$0].session!.playerId })
            phones[2].report(progress(9))
            #expect(await until { rig.requests.filter { $0.hasSuffix("/progress") }.count == 3 })
            #expect(await rig.player(code, phones[2])?.day == 0)
            #expect(await phones[2].weekFeatures(week: 2) == .gone)
        }
    }

    @Test func eachNotFoundSetsGoneAndAnAnswerClearsIt() async throws {
        try await withRig { rig in
            let (_, host, phones) = try await room(rig, players: 1)
            let phone = phones[0]
            try await host.start()
            #expect(await running(phones))
            host.suspend() // so nothing changes the room meanwhile
            let code = phone.state!.code

            // A progress post.
            try await rig.proxy.send("missing")
            phone.report(progress(1))
            #expect(await until { phone.isGone })
            #expect(phone.state?.phase == .running)
            // The stream check finds the room again.
            try await rig.proxy.send("up")
            try await rig.proxy.send("drop")
            #expect(await until { !phone.isGone && phone.isLinked })

            // The week request.
            try await rig.proxy.send("missing")
            #expect(await phone.weekFeatures(week: 2) == .gone)
            #expect(phone.isGone)
            try await rig.proxy.send("up")
            try await rig.proxy.send("drop")
            #expect(await until { !phone.isGone && phone.isLinked })

            // The event stream; a report made meanwhile goes out once the room is back.
            try await rig.proxy.send("missing")
            try await rig.proxy.send("drop")
            #expect(await until { phone.isGone })
            phone.report(progress(2))
            try await rig.proxy.send("up")
            #expect(await until { await rig.player(code, phone)?.day == 2 })
            #expect(!phone.isGone)

            // The rejoin.
            phone.suspend()
            try await rig.proxy.send("missing")
            phone.resume()
            #expect(await until { phone.isGone })
            try await rig.proxy.send("up")
            #expect(await until { !phone.isGone && phone.isLinked })

            // Entering a room clears it.
            try await rig.proxy.send("missing")
            #expect(await phone.weekFeatures(week: 2) == .gone)
            try await rig.proxy.send("up")
            try await phone.watch(code: code)
            #expect(!phone.isGone)
        }
    }

    @Test func silentStreamIsReplaced() async throws {
        try await withRig { rig in
            var tuning = Rig.fast
            tuning.streamSilence = 1.5
            let host = rig.client(tuning: tuning)
            let code = try await host.createRoom()
            try await host.watch(code: code)
            #expect(await until { host.isLinked })
            try await rig.proxy.send("stall") // the connection stays open and says nothing
            let phone = rig.client()
            try await phone.join(code: code, name: "Unheard")
            #expect(await until { host.state?.players.count == 1 && host.isLinked })
        }
    }

    @Test func networkReturningReconnectsAtOnce() async throws {
        try await withRig { rig in
            var tuning = Rig.fast
            tuning.backoffBase = 60
            tuning.backoffMax = 60
            let host = rig.client(tuning: tuning)
            let code = try await host.createRoom()
            try await host.watch(code: code)
            #expect(await until { host.isLinked })
            try await rig.proxy.send("drop")
            #expect(await until { !host.isLinked })
            host.networkReturned() // what the path monitor calls
            #expect(await until(.seconds(3)) { host.isLinked })
        }
    }

    @Test func manyQuickReportsStayUnderTheLimit() async throws {
        try await withRig { rig in
            let (code, host, _) = try await room(rig, players: 0)
            var tuning = RoomClient.Tuning() // the shipping budget and spacing
            tuning.requestTimeout = 3
            let phone = rig.client(tuning: tuning)
            try await phone.join(code: code, name: "Fast")
            try await host.start()
            #expect(await running([phone]))
            for day in 1...30 {
                phone.report(progress(day))
                try await Task.sleep(for: .milliseconds(100))
            }
            #expect(await until(.seconds(15)) { await rig.player(code, phone)?.day == 30 })
            let posts = rig.requests.filter { $0.hasSuffix("/progress") }.count
            #expect((2...5).contains(posts), "\(posts) posts for 30 reports")
            // join, stream and these posts: never more than this phone's slice of the limit.
            let own = rig.requests.filter { $0.hasSuffix("/join") || $0.hasSuffix("/progress") || $0.contains("playerId=") }
            #expect(own.count <= tuning.budgetMax)
        }
    }
}
