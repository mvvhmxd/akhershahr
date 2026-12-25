import Foundation
import GameCore
import GameNet

/// Where live text comes from. `FamilyLineClient` in the app; a stand-in under test.
protocol FamilyLineProviding: Sendable {
    func line(kind: FamilyLineKind, language: String, context: FamilyLineContext) async -> String?
}

extension FamilyLineClient: FamilyLineProviding {}

/// Live family lines, asked at the same moments as `src/ui/app.ts`. The scripted line shows at once and
/// is swapped if an answer arrives for the month still being played; any failure keeps the script.
extension GameModel {
    /// The line to show now: the live one if it has arrived, else `fallback` while one is requested.
    func familyLine(_ key: String, kind: FamilyLineKind, who: String?, fallback: String,
                    context: @autoclosure () -> FamilyLineContext) -> FamilyLine {
        guard save.liveLines, let lineSource else { return FamilyLine(who: who, text: fallback) }
        if let text = lines[key] { return FamilyLine(who: who, text: text, ai: true, live: true) }
        if !asked.contains(key) {
            asked.insert(key)
            let language = lang.rawValue
            let ctx = context()
            let generation = runGeneration
            Task {
                guard let text = await lineSource.line(kind: kind, language: language, context: ctx),
                      generation == runGeneration, save.liveLines else { return }
                lines[key] = text
                lineArrived()
            }
        }
        return FamilyLine(who: who, text: fallback, live: true)
    }

    func toggleLiveLines() {
        save.liveLines.toggle()
        liveLines = save.liveLines
        persist()
        rebuild()
    }

    func baseContext(_ run: RunState) -> FamilyLineContext {
        FamilyLineContext(
            day: run.day, money: run.money.rounded(), debt: totalDebt(run).rounded(),
            stats: RoomStats(health: run.stats.health.rounded(), morale: run.stats.morale.rounded(),
                             education: run.stats.education.rounded()),
            style: lastStyle(run))
    }

    /// Today's paid and earned lines, the facts the evening and moment lines are written from.
    func todayEvents(_ run: RunState) -> [String] {
        Array(run.ledger.filter { $0.note == nil }.prefix(6).map { plain($0.label) })
    }

    /// Shocks already dealt for today, and announced ones coming tomorrow.
    func shockTitles(_ content: Content, _ run: RunState) -> [String] {
        var shocks = run.queue.compactMap { try? cardById(content, $0) }.filter { $0.kind != .decision }.map { plain($0.title) }
        for event in content.events where event.ticker != nil && run.guaranteed[event.id] == run.day + 1 {
            shocks.append(plain(event.title))
        }
        return shocks
    }
}
