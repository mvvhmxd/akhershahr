import Foundation
import Testing
@testable import GameNet

/// The real server with `AI_BASE_URL` on a local fake. No real key is ever used.
@Suite(.enabled(if: Node.path != nil, Node.missing), .timeLimit(.minutes(1))) @MainActor
struct FamilyLineTests {
    @MainActor private func withAI(key: String? = "test-key-not-real",
                        _ body: @MainActor (Rig, _ upstream: Child, _ fake: URL, _ calls: @MainActor () -> [String]) async throws -> Void) async throws {
        let upstream = try Child([Node.support("upstream.mjs")])
        defer { upstream.stop() }
        let port = try await upstream.line(containing: "PORT ").dropFirst(5)
        let fake = URL(string: "http://127.0.0.1:\(port)")!
        var env = ["AI_BASE_URL": fake.absoluteString]
        if let key {
            env["ANTHROPIC_API_KEY"] = key
            env["AI_PROVIDER"] = "anthropic"
        }
        try await withRig(env: env) { rig in
            try await body(rig, upstream, fake) {
                upstream.lines.filter { $0.hasPrefix("BODY ") }
                    .map { String(decoding: Data(base64Encoded: String($0.dropFirst(5)))!, as: UTF8.self) }
            }
        }
    }

    private func context(_ title: String = "Medicine") -> FamilyLineContext {
        FamilyLineContext(day: 3, speaker: "hanan", choiceTitle: title, choiceLabel: "Buy it", shocks: ["fuel up"],
                          events: [String(repeating: "e", count: 500)], money: 120, debt: 0,
                          stats: RoomStats(health: 50, morale: 40, education: 60), ending: "tight-month",
                          style: "saver", hard: true)
    }

    @Test func liveLineAndCachedStatus() async throws {
        try await withAI { rig, _, _, calls in
            let ai = FamilyLineClient(baseURL: rig.url)
            for kind in [FamilyLineKind.reaction, .evening, .moment] {
                let line = await ai.line(kind: kind, language: "en", context: context())
                #expect(line == "We kept the medicine and will stretch the week.")
            }
            #expect(rig.requests == ["GET /api/ai/status"] + Array(repeating: "POST /api/ai/line", count: 3))
            #expect(calls().count == 3 && calls()[0].contains("Medicine") && calls()[0].contains("tight-month"))
            let sent = rig.wire.joined()
            #expect(sent.contains("User-Agent: \(HTTP.userAgent)\r\n"))
            #expect(!sent.contains(String(repeating: "e", count: 200)))
        }
    }

    @Test func toneFailureIsNilWithoutRetry() async throws {
        try await withAI { rig, _, _, calls in
            let ai = FamilyLineClient(baseURL: rig.url)
            #expect(await ai.line(kind: .evening, language: "en", context: context("tone")) == nil)
            #expect(await ai.line(kind: .evening, language: "fr", context: context()) == nil)
            #expect(calls().count == 1)
            #expect(rig.requests.filter { $0.hasSuffix("/line") }.count == 2)
        }
    }

    @Test func oneDeadlineAndCancellation() async throws {
        try await withAI { rig, _, _, _ in
            let ai = FamilyLineClient(baseURL: rig.url, timeout: .seconds(1))
            var start = ContinuousClock.now
            #expect(await ai.line(kind: .moment, language: "en", context: context("slow")) == nil)
            #expect(ContinuousClock.now - start < .milliseconds(1600))
            start = .now
            let task = Task { await ai.line(kind: .ticker, language: "en", context: context("slow")) }
            try await Task.sleep(for: .milliseconds(100))
            task.cancel()
            #expect(await task.value == nil)
            #expect(ContinuousClock.now - start < .milliseconds(600))
        }
    }

    @Test func failedStatusIsRecheckedOnlyAfterTheInterval() async throws {
        try await withAI { rig, _, _, _ in
            let ai = FamilyLineClient(baseURL: rig.url, timeout: .seconds(1), recheck: .seconds(1))
            try await rig.proxy.send("down")
            #expect(await ai.line(kind: .evening, language: "en", context: context()) == nil)
            try await rig.proxy.send("up")
            #expect(await ai.line(kind: .evening, language: "en", context: context()) == nil)
            #expect(rig.requests.isEmpty)
            try await Task.sleep(for: .milliseconds(1100))
            #expect(await ai.line(kind: .evening, language: "en", context: context()) != nil)
        }
    }

    @Test func noKeyMeansNoRequestForLines() async throws {
        try await withAI(key: nil) { rig, _, _, calls in
            let ai = FamilyLineClient(baseURL: rig.url)
            #expect(await ai.line(kind: .evening, language: "en", context: context()) == nil)
            #expect(await ai.line(kind: .letter, language: "ar", context: context()) == nil)
            #expect(rig.requests == ["GET /api/ai/status"])
            #expect(calls().isEmpty)
        }
    }

    @Test func clientChecksTheAnswer() async throws {
        try await withAI { _, _, fake, _ in
            let ai = FamilyLineClient(baseURL: fake)
            #expect(await ai.line(kind: .ticker, language: "en", context: context("fine")) == "a line")
            #expect(await ai.line(kind: .ticker, language: "en", context: context("long")) == nil)
            #expect(await ai.line(kind: .reaction, language: "en", context: context("long")) != nil)
            #expect(await ai.line(kind: .ticker, language: "en", context: context("script")) == nil)
        }
    }
}
