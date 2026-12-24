import Foundation
import Testing
@testable import GameNet

@Suite struct SSEParserTests {
    static let stream = Array("""
    \u{FEFF}retry: 2000\r\n\r\n: ka\r\n\r\nevent: state\r\ndata: {"name":"أحمد 🎉"}\r\n\r\n\
    data:one\ndata:  two\ndata\nid: 7\nunknown\n\n: comment inside\nevent: state\r\
    data: cr only\r\revent: empty\n\ndata: unfinished
    """.utf8)

    static let expected = [
        SSEParser.Event(type: "state", data: "{\"name\":\"أحمد 🎉\"}"),
        SSEParser.Event(type: "message", data: "one\n two\n"),
        SSEParser.Event(type: "state", data: "cr only"),
    ]

    @Test func whole() {
        var parser = SSEParser()
        #expect(parser.push(Self.stream) == Self.expected)
    }

    @Test func splitAtEveryPosition() {
        for cut in 0...Self.stream.count {
            var parser = SSEParser()
            var events = parser.push(Self.stream[..<cut])
            events += parser.push(Self.stream[cut...])
            #expect(events == Self.expected, "cut at \(cut)")
        }
    }

    @Test func oneByteAndRandomChunks() {
        for size in 1...7 {
            var parser = SSEParser()
            var events: [SSEParser.Event] = []
            var start = 0
            while start < Self.stream.count {
                let end = min(start + size, Self.stream.count)
                events += parser.push(Self.stream[start..<end])
                events += parser.push([UInt8]()) // an empty chunk changes nothing
                start = end
            }
            #expect(events == Self.expected, "chunks of \(size)")
        }
    }

    @Test func oversizedEventIsDroppedAndTheNextSurvives() {
        var parser = SSEParser(limit: 16)
        let events = parser.push(Array("data: \(String(repeating: "x", count: 100))\n\ndata: ok\n\n".utf8))
        #expect(events == [.init(type: "message", data: "ok")])
    }
}

@Suite struct ValueTests {
    @Test @MainActor func codes() {
        #expect(RoomClient.normalizedCode(" kqrt\n") == "KQRT")
        #expect(RoomClient.normalizedCode("ILOA") == "ILOA") // the web rule accepts any four letters
        for bad in ["", "abc", "abcde", "ab1d", "ab d", "أحمد", "ａｂｃｄ"] {
            #expect(RoomClient.normalizedCode(bad) == nil, "\(bad)")
        }
    }

    @Test func errorsNeverCarryServerText() {
        let odd = HTTPFailure.from(status: 400, body: Data(#"{"error":"<html> secret"}"#.utf8))
        #expect(odd.roomError == .server("server_error"))
        #expect(HTTPFailure.from(status: 429, body: Data()).roomError == .rateLimited)
        #expect(HTTPFailure.from(status: 409, body: Data(#"{"error":"room_full"}"#.utf8)).roomError == .full)
        #expect(!HTTPFailure(status: 409, code: "day_went_back").isTransient)
        #expect(HTTPFailure.network.isTransient && HTTPFailure(status: 503, code: "x").isTransient)
    }

    @Test func familyContextIsCutToSize() {
        let long = String(repeating: "🎉", count: 150)
        let context = FamilyLineContext(choiceTitle: long, shocks: Array(repeating: String(repeating: "a", count: 300), count: 9),
                                        money: .nan, debt: 5, stats: RoomStats(health: .infinity, morale: 1, education: 1)).sanitized
        #expect(context.choiceTitle!.utf16.count <= 200)
        #expect(context.choiceTitle!.hasSuffix("🎉…")) // no half character
        #expect(context.shocks!.count == 6 && context.shocks!.allSatisfy { $0.utf16.count == 200 })
        #expect(context.money == nil && context.debt == 5 && context.stats == nil)
        #expect(String(decoding: try! JSONEncoder().encode(FamilyLineContext()), as: UTF8.self) == "{}")
    }

    @Test @MainActor func budgetSpreadsRequests() async throws {
        let budget = RequestBudget(max: 3, window: .milliseconds(300))
        let start = ContinuousClock.now
        for _ in 0..<3 { _ = try await budget.acquire() }
        #expect(ContinuousClock.now - start < .milliseconds(200))
        _ = try await budget.acquire()
        #expect(ContinuousClock.now - start >= .milliseconds(300))
        let slot = try await budget.acquire()
        budget.refund(slot)
    }

    @Test func keychainRoundTrip() {
        let store = KeychainHostTokenStore(service: "GameNetTests.\(UUID().uuidString)")
        defer { store.delete() }
        #expect(store.load() == nil)
        store.save(HostCredential(code: "ABCD", token: "one"))
        store.save(HostCredential(code: "EFGH", token: "two"))
        #expect(store.load() == HostCredential(code: "EFGH", token: "two"))
    }
}
