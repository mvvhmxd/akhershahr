import Foundation
import GameCore
import GameNet
import Observation
import SwiftUI

/// Live rooms, following the room half of `src/ui/app.ts`. The room month is kept apart from the solo month.
extension GameModel {
    var inRoom: Bool { room != nil }

    private func client() -> RoomClient {
        if let roomClient { return roomClient }
        let made = makeRoomClient()
        roomClient = made
        observeRoom(made)
        return made
    }

    // MARK: Entering

    func openMultiplayer() {
        guard accept() else { return }
        roomError = nil
        show(.multi)
    }

    func submitCode(_ raw: String) {
        guard let code = RoomClient.normalizedCode(raw) else {
            roomError = .roomCodeBad
            return rebuild()
        }
        guard accept() else { return }
        openJoin(code)
    }

    /// The name screen for a room, with the code filled in.
    func openJoin(_ code: String) {
        roomError = nil
        codeDraft = code
        if nameDraft.isEmpty, let known = client().session, known.code == code { nameDraft = known.name }
        show(.join)
    }

    /// Host a room from this phone, then join it like anyone else.
    func createRoom() {
        guard !roomBusy else { return }
        roomBusy = true
        roomError = nil
        rebuild()
        Task {
            defer { roomBusy = false; rebuild() }
            do {
                let code = try await client().createRoom()
                if screen == .multi { openJoin(code) }
            } catch {
                roomError = .roomOpenFailed
            }
        }
    }

    func join(name: String) async {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, !roomBusy, screen == .join else { return }
        let code = codeDraft
        roomBusy = true
        roomError = nil
        nameDraft = name
        rebuild()
        do {
            try await client().join(code: code, name: name)
            roomBusy = false
            guard screen == .join, codeDraft == code else { return }
            if save.roomRun != nil, save.roomCode != code { save.roomRun = nil }
            save.roomCode = code
            room = RoomUI(code: code)
            persist()
            show(.wait)
            roomChanged()
        } catch is CancellationError {
            roomBusy = false
            rebuild()
        } catch {
            roomBusy = false
            roomError = (error as? RoomError)?.messageKey ?? .roomNetwork
            rebuild()
        }
    }

    func startRoom() {
        guard !roomBusy, room?.isHost == true else { return }
        roomBusy = true
        roomError = nil
        rebuild()
        Task {
            do { try await client().start() } catch { roomError = .roomNetwork }
            roomBusy = false
            rebuild()
        }
    }

    /// A room can finish by itself while this player was away; the server still takes their month.
    func canPlayLate(_ room: RoomUI) -> Bool {
        guard room.phase == .finished, room.joined, !room.gone, let seed = room.seed, save.roomRun?.seed != seed
        else { return false }
        return room.players.first { $0.id == room.playerID }?.ended == false
    }

    func playLate() {
        guard screen == .wait, let room, canPlayLate(room), let seed = room.seed, accept() else { return }
        start(seed: seed)
    }

    // MARK: Leaving and coming back

    func leaveRoom() {
        rejoinTask?.cancel()
        readingTask?.cancel()
        reading = false
        roomClient?.leave()
        room = nil
        roomError = nil
        save.roomCode = nil
        persist()
        sheet = nil
        show(.title)
    }

    /// The app was closed while in a room: carry on with the saved month and rejoin behind it.
    func restoreRoom() {
        guard let code = save.roomCode else { return }
        let client = client()
        guard let session = client.session, session.code == code else {
            save.roomCode = nil
            return persist()
        }
        codeDraft = code
        nameDraft = session.name
        room = RoomUI(code: code, name: session.name, playerID: session.playerId)
        if save.roomRun != nil { resume() } else { show(.wait) }
        rejoin()
    }

    /// Keeps trying while the server cannot be reached; playing on is never held up by it.
    func rejoin() {
        rejoinTask?.cancel()
        guard let code = room?.code else { return }
        let name = nameDraft
        roomError = nil
        rejoinTask = Task {
            while !Task.isCancelled, room?.code == code {
                do {
                    try await client().join(code: code, name: name)
                    if Task.isCancelled { return }
                    roomChanged()
                    reportProgress()
                    return
                } catch let error as RoomError where error == .notFound || error == .full || error == .alreadyStarted {
                    roomError = error.messageKey
                    if error == .notFound { room?.gone = true }
                    return rebuild()
                } catch {
                    if Task.isCancelled { return }
                    try? await Task.sleep(for: roomRetry)
                }
            }
        }
    }

    // MARK: Following the room

    private func observeRoom(_ client: RoomClient) {
        withObservationTracking {
            _ = client.state
            _ = client.isLinked
            _ = client.floor
            _ = client.isHost
            _ = client.isGone
        } onChange: { [weak self, weak client] in
            Task { @MainActor in
                guard let self, let client else { return }
                self.observeRoom(client)
                self.roomChanged()
            }
        }
    }

    /// The server pushed a new picture of the room.
    func roomChanged() {
        guard var next = room, let client = roomClient, let session = client.session, session.code == next.code else { return }
        next.joined = client.state != nil
        next.linked = client.isLinked
        next.gone = client.isGone
        next.isHost = client.isHost
        next.floor = client.floor
        next.name = session.name
        next.playerID = session.playerId
        if let state = client.state {
            next.phase = state.phase
            next.players = state.players
            next.standings = state.standings
            next.seed = state.seed
        }
        guard next != room else { return }
        room = next
        if screen == .wait, let state = client.state, state.phase != .lobby {
            if let run = save.roomRun, run.seed == state.seed {
                resume()
                reportProgress()
                return
            }
            if state.phase == .running { return start(seed: state.seed) }
        }
        rebuild()
    }

    /// Tells the server how this phone is doing: score, day, stats and the style profile.
    func reportProgress() {
        guard let room, let content = library?.content, let run = save.roomRun, let client = roomClient,
              run.seed == room.seed else { return }
        let score = scoreRun(content, run)
        client.report(RoomProgress(
            day: run.day, total: Int(score.total), tier: score.tier.rawValue, ranked: score.ranked, net: net(run),
            stats: RoomStats(health: run.stats.health.rounded(), morale: run.stats.morale.rounded(),
                             education: run.stats.education.rounded()),
            ended: run.phase == .ended, features: features(run.profile), weekStyle: lastStyle(run)))
    }

    // MARK: The weekly reading

    /// True on the evening before a new adapted week, when the room's style for it is not yet set.
    func needsRoomStyle(_ content: Content, _ run: RunState) -> Bool {
        let week = weekOf(content, run.day + 1)
        return run.adapt && run.phase == .evening && run.day < content.config.month.days
            && week >= content.config.adapt.startWeek && weekOf(content, run.day) < week && run.styleByWeek[week] == nil
    }

    /// Room fairness: everyone gets the week the room as a whole earned. Falls back to "balanced" only when the
    /// room is gone or has not answered in time, so no phone is stuck on the evening.
    func readRoomThenSleep(_ content: Content, _ run: RunState) {
        guard !reading else { return }
        reading = true
        rebuild()
        let week = weekOf(content, run.day + 1)
        let seed = run.seed
        let day = run.day
        let client = client()
        let limit = readingLimit
        readingTask = Task {
            let work = Task { () -> WeekReading in
                // Not rejoined yet (just relaunched, or offline): wait for it rather than call the room gone.
                while room != nil, room?.joined != true, !Task.isCancelled {
                    try? await Task.sleep(for: .milliseconds(100))
                }
                return await client.weekFeatures(week: week)
            }
            let timer = Task {
                try await Task.sleep(for: limit)
                work.cancel()
            }
            let answer = await withTaskCancellationHandler { await work.value } onCancel: { work.cancel() }
            timer.cancel()
            guard !Task.isCancelled, inRoom, var current = save.roomRun, current.seed == seed, current.day == day,
                  current.phase == .evening else { return }
            var style = "balanced"
            if case .features(let vector?) = answer {
                let reading = classifyFeatures(vector)
                if reading.confidence >= content.config.adapt.minConfidence { style = reading.style }
            }
            setWeekStyle(&current, week, style)
            save.roomRun = current
            reading = false
            endEvening(content, current)
            reportProgress()
        }
    }
}
