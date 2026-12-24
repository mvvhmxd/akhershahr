import GameCore
import GameNet
import GameStage
import Observation
import SwiftUI

enum Screen: Sendable { case title, morning, card, note, evening, ending, multi, join, wait, shared }

enum SheetRoute: Identifiable, Equatable {
    case menu, credits, share(ShareItems)

    var id: String {
        switch self {
        case .menu: "menu"
        case .credits: "credits"
        case .share: "share"
        }
    }
}

/// Owns the run and the screen state. All rules live in GameCore; this only drives it and says what to show.
@MainActor
@Observable
final class GameModel {
    // MARK: What views read. Each is assigned only when it changes, to keep updates narrow.
    var page: Page
    var pageID = 0
    var hud: HUDState?
    var stage = StageState()
    var lang: Lang
    var muted: Bool
    var detent: PanelDetent = .medium
    var sheet: SheetRoute?
    var tapCount = 0
    var hudHeight: CGFloat = 0
    var panelHeight: CGFloat = 0
    var preparingShare = false
    var credits: Credits?
    var liveLines: Bool
    /// The room this phone is in; nil in solo play.
    var room: RoomUI?
    var roomError: UIKey?
    var roomBusy = false
    /// Waiting for the room's weekly reading.
    var reading = false
    var codeDraft = ""
    var nameDraft = ""
    /// A link that would replace a month in progress, waiting for a yes.
    var pendingLink: GameLink?
    var sharedError = false
    var hosting = false

    // MARK: State
    @ObservationIgnored var save: SaveData
    @ObservationIgnored private(set) var screen: Screen = .title
    @ObservationIgnored private(set) var library: GameLibrary?
    /// The ambience scene for the screen on show.
    @ObservationIgnored private(set) var sceneID: String?

    @ObservationIgnored let store: SaveStore
    @ObservationIgnored let sound: any SoundPlaying
    @ObservationIgnored private let loadLibrary: @Sendable () throws -> GameLibrary
    @ObservationIgnored private let randomSeed: () -> Int
    /// Taps this soon after a screen change are ignored, so a double tap cannot choose twice.
    @ObservationIgnored private let tapGuard: Duration
    @ObservationIgnored var changedAt = ContinuousClock.now

    @ObservationIgnored var roomClient: RoomClient?
    @ObservationIgnored var makeRoomClient: () -> RoomClient = { RoomClient(baseURL: AppConfig.serverURL) }
    @ObservationIgnored var rejoinTask: Task<Void, Never>?
    @ObservationIgnored var readingTask: Task<Void, Never>?
    @ObservationIgnored private var backgroundTask: Task<Void, Never>?
    @ObservationIgnored private var backgroundAssertion: BackgroundAssertion?
    @ObservationIgnored var backgroundTime: any BackgroundTimeProviding = SystemBackgroundTime()
    /// The load in progress, so a second `start()` waits for it instead of loading again.
    @ObservationIgnored private var startup: Task<Void, Never>?
    @ObservationIgnored var reportGrace: Duration = .seconds(3)
    @ObservationIgnored var roomRetry: Duration = .seconds(3)
    @ObservationIgnored var readingLimit: Duration = .seconds(12)
    /// A link that arrived before the content had loaded.
    @ObservationIgnored private var earlyLink: GameLink?

    @ObservationIgnored var lineSource: (any FamilyLineProviding)?
    @ObservationIgnored var lines: [String: String] = [:]
    @ObservationIgnored var asked: Set<String> = []
    /// Changes with every new month, so late replies for an older one are dropped.
    @ObservationIgnored var runGeneration = 0

    @ObservationIgnored var lastChoice: NoteInfo?
    @ObservationIgnored var reaction: ReactionInfo?
    @ObservationIgnored private var reactionCount = (day: 0, n: 0)
    @ObservationIgnored private var stageReaction: (who: Member, kind: StageReaction)?
    @ObservationIgnored private var reactionID = 0
    /// Who the choice now on the note screen made react; the engine has already moved on to the next card.
    @ObservationIgnored private var noteReaction: Member?
    @ObservationIgnored private var rolling: Task<Void, Never>?

    struct NoteInfo {
        var title: LocalizedText
        var choice: LocalizedText?
        var note: LocalizedText?
        var spent: Double
        var gained: Double
        var deltas: Stats
        var vars: [String: Double]
    }

    struct ReactionInfo {
        var speaker: String
        var day: Int
        var title: LocalizedText
        var label: LocalizedText
        var vars: [String: Double]
    }

    /// The month being played: the room's while in a room, else the solo one.
    var run: RunState? {
        get { inRoom ? save.roomRun : save.run }
        set { if inRoom { save.roomRun = newValue } else { save.run = newValue } }
    }
    /// The building stands behind the join and waiting screens.
    var lobbyVisible: Bool {
        switch page {
        case .join, .wait: true
        default: false
        }
    }
    /// The room's floors for the building on the join and waiting screens.
    var lobbyFloors: [HostFloor] {
        (1...8).map { floor in
            let player = room?.players.first { $0.floor == floor }
            let mine = room?.floor == floor
            return HostFloor(floor: floor, isLit: player?.connected == true, isMine: mine,
                             isOffline: player.map { !$0.connected } ?? false)
        }
    }
    var hasRun: Bool { run != nil }
    var seedLine: String { run.map { UIKey.monthNo(lang, ["seed": String($0.seed)]) } ?? "" }

    init(store: SaveStore, sound: any SoundPlaying,
         loadLibrary: @escaping @Sendable () throws -> GameLibrary = { try GameLibrary.load() },
         tapGuard: Duration = .milliseconds(250),
         randomSeed: @escaping () -> Int = { Int.random(in: 1...99_998) }) {
        self.store = store
        self.sound = sound
        self.loadLibrary = loadLibrary
        self.tapGuard = tapGuard
        self.randomSeed = randomSeed
        let save = store.load()
        self.save = save
        lang = save.lang
        muted = save.muted
        liveLines = save.liveLines
        // The first frame: the title, with its buttons waiting for the content.
        page = .title(TitlePage(continueDay: nil, intro: "", best: nil, ready: false))
    }

    /// Loads content off the main thread, checks the saved run against it and enables the title.
    func start() async {
        guard library == nil else { return }
        if let startup { return await startup.value }
        let task = Task { await load() }
        startup = task
        await task.value
        startup = nil
    }

    private func load() async {
        let load = loadLibrary
        do {
            let loaded = try await Task.detached(priority: .userInitiated) { try load() }.value
            library = loaded
            credits = loaded.credits
        } catch {
            assertionFailure("Game content failed to load: \(error)")
            return
        }
        if let content = library?.content {
            if let run = save.run, !validRun(content, run) {
                save.run = nil
                persist()
            }
            if let run = save.roomRun, !validRun(content, run) {
                save.roomRun = nil
                persist()
            }
        }
        if save.roomCode != nil { restoreRoom() }
        if !inRoom { show(.title) }
        if let link = earlyLink {
            earlyLink = nil
            open(link)
        }
        let muted = save.muted
        await sound.setMuted(muted)
        await sound.setScene(sceneID ?? "home")
    }

    // MARK: Actions

    func newMonth() {
        guard !inRoom else { return }
        start(seed: randomSeed())
    }

    func restartMonth() {
        guard !inRoom, let seed = run?.seed else { return }
        start(seed: seed)
    }

    func start(seed: Int) {
        guard let library else { return }
        do {
            // A live room always adapts, so every phone plays by the same rules.
            run = try createRun(library.content, seed, adapt: inRoom ? true : nil, roomRun: inRoom)
            save.played += 1
        } catch {
            return recover()
        }
        beganMonth()
    }

    /// Clears what belonged to the previous month and shows the first morning.
    private func beganMonth() {
        reaction = nil
        lastChoice = nil
        reactionCount = (0, 0)
        stageReaction = nil
        runGeneration += 1
        lines = [:]
        asked = []
        reading = false
        sheet = nil
        persist()
        play(.morning)
        show(.morning)
        reportProgress()
    }

    func continueMonth() {
        guard accept(), library != nil, run != nil else { return }
        resume()
    }

    /// Puts a saved month back on the right screen.
    func resume() {
        guard let library, var run else { return show(inRoom ? .wait : .title) }
        switch run.phase {
        case .ended: show(.ending)
        case .morning: show(.morning)
        case .evening: show(.evening)
        case .cards:
            if run.current != nil { return show(.card) }
            do { _ = try endDay(library.content, &run) } catch { return recover() }
            self.run = run
            persist()
            show(.evening)
        }
    }

    func startDay() {
        guard screen == .morning, accept(), let library, var run else { return }
        play(.tap)
        do { try startCards(library.content, &run) } catch { return recover() }
        self.run = run
        persist()
        if run.current != nil { showCard() } else { toEvening() }
    }

    func pick(_ optionID: String) {
        guard screen == .card, let library, var run, run.phase == .cards, let current = run.current, accept() else { return }
        let content = library.content
        let card: Card
        let view: CardView?
        let result: ChoiceResult
        do {
            card = try cardById(content, current)
            view = try currentView(content, run)
            guard view?.options.first(where: { $0.id == optionID })?.affordable == true else { return }
            result = try choose(content, &run, optionID)
        } catch {
            return recover()
        }
        let option = view?.options.first { $0.id == optionID }
        self.run = run
        save.seenHint = true
        reaction = nil
        if reactionCount.day != run.day { reactionCount = (run.day, 0) }
        let drops = STATS.map { result.deltas[$0] }
        if !result.ended, let option, library.voice.isHardChoice(spent: result.spent, drops: drops),
           reactionCount.n < library.voice.reactionsPerDay {
            reactionCount.n += 1
            let who = card.who?.rawValue ?? "family"
            reaction = ReactionInfo(speaker: ["hanan", "youssef", "mariam", "teta"].contains(who) ? who : "hanan",
                                    day: run.day, title: card.title, label: option.label, vars: view?.vars ?? [:])
        }
        persist()
        if result.spent > result.gained {
            play(.spend)
        } else if result.gained > result.spent {
            play(.earn)
        } else {
            play(.tap)
        }
        if result.spent != result.gained { rollTicks() }
        let who = card.who ?? .family
        let sum = drops.reduce(0, +)
        let reactions = reactionID
        if result.gained > result.spent || sum >= 3 {
            react(who, .good)
        } else if result.spent >= 500 || sum <= -6 {
            react(who == .family ? .mahmoud : who, .bad)
        }
        noteReaction = reactionID != reactions ? stageReaction?.who : nil
        if result.borrow { return showCard() }
        lastChoice = NoteInfo(title: card.title, choice: option?.label, note: result.note, spent: result.spent,
                              gained: result.gained, deltas: result.deltas, vars: view?.vars ?? [:])
        if result.note != nil { return show(.note) }
        if result.ended { return toEnd() }
        if run.current != nil { showCard() } else { toEvening() }
    }

    func afterNote() {
        guard screen == .note, accept(), let run else { return }
        play(.tap)
        if run.phase == .ended { return toEnd() }
        if run.current != nil { showCard() } else { toEvening() }
    }

    func sleep() {
        guard screen == .evening, !reading, accept(), let library, let run else { return }
        play(.tap)
        if inRoom, needsRoomStyle(library.content, run) { return readRoomThenSleep(library.content, run) }
        endEvening(library.content, run)
    }

    func endEvening(_ content: Content, _ current: RunState) {
        var run = current
        reaction = nil
        do { try nextDay(content, &run) } catch { return recover() }
        self.run = run
        persist()
        if run.phase == .ended { return toEnd() }
        play(.morning)
        show(.morning)
    }

    func quit() {
        guard !inRoom else { return }
        sheet = nil
        show(.title)
    }

    func dismissHint() {
        save.seenHint = true
        persist()
        rebuild()
    }

    func toggleLanguage() {
        save.lang = save.lang == .ar ? .en : .ar
        lang = save.lang
        persist()
        rebuild()
    }

    func toggleMute() {
        save.muted.toggle()
        muted = save.muted
        persist()
        let value = muted
        Task { [sound] in
            await sound.setMuted(value)
            if !value { await sound.play(.tap) }
        }
    }

    func openMenu() {
        play(.tap)
        sheet = .menu
    }

    func openCredits() {
        play(.tap)
        sheet = .credits
    }

    /// Draws the result card when asked, off the main thread, then opens the system share sheet.
    func share() {
        guard !preparingShare, let library, let run else { return }
        preparingShare = true
        let card = shareCard(library.content, run)
        let text = UIKey.shareLine(lang, ["n": Format.money(net(run), lang, signed: true)])
        let link = ShareCard.link(seed: run.seed)
        Task {
            let image = await Task.detached(priority: .userInitiated) { () -> URL? in
                let url = URL.temporaryDirectory.appending(path: "akher-elshahr-\(card.seed).png")
                do { try card.png().write(to: url, options: .atomic) } catch { return nil }
                return url
            }.value
            preparingShare = false
            sheet = .share(ShareItems(image: image, text: text, link: link))
        }
    }

    /// The app's phase as a whole, not one window's.
    func scenePhaseChanged(_ phase: ScenePhase) {
        switch phase {
        case .active:
            endBackgroundWork()
            roomClient?.resume()
            Task { [sound] in await sound.setActive(true) }
        case .background:
            endBackgroundWork()
            let room = inRoom ? roomClient : nil
            // Ask for time to finish the last write before the app is suspended.
            let assertion = BackgroundAssertion(backgroundTime) { [weak self] in
                self?.backgroundTask?.cancel()
                room?.suspend()
            }
            backgroundAssertion = assertion
            backgroundTask = Task { [reportGrace] in
                await store.flush()
                if !Task.isCancelled { await sound.setActive(false) }
                if let room, !Task.isCancelled {
                    // A report may still be queued; it goes out within a couple of seconds.
                    try? await Task.sleep(for: reportGrace)
                    if !Task.isCancelled { room.suspend() }
                }
                assertion.end()
            }
        default:
            break
        }
    }

    private func endBackgroundWork() {
        backgroundTask?.cancel()
        backgroundAssertion?.end()
        backgroundAssertion = nil
    }

    // MARK: Routing

    func accept() -> Bool {
        guard ContinuousClock.now - changedAt >= tapGuard else { return false }
        tapCount += 1
        return true
    }

    func persist() { store.save(save) }

    /// The engine refused a step. The step was made on a copy, so the saved month is untouched:
    /// go back to the title (or the lobby) rather than crash or lose it.
    private func recover() {
        sheet = nil
        show(inRoom ? .wait : .title)
    }

    private func showCard() {
        guard let library, let run, let current = run.current,
              let card = try? cardById(library.content, current) else { return toEvening() }
        let who = card.who ?? .family
        if card.kind == .shock || card.kind == .zero {
            play(.shock)
            react(who, .bad)
        } else if card.kind == .good {
            play(.good)
            react(who, .good)
        }
        show(.card)
    }

    private func toEvening() {
        guard let library, var run else { return }
        if run.phase == .cards {
            do { _ = try endDay(library.content, &run) } catch { return recover() }
            self.run = run
        }
        persist()
        play(.night)
        show(.evening)
        reportProgress()
    }

    private func toEnd() {
        guard let library, let run else { return }
        let result = net(run)
        if !run.unranked { save.best = max(save.best ?? result, result) }
        persist()
        play(.end)
        let tone = library.content.endings.first { $0.id == run.ending }?.tone
        react(.family, tone == .hard ? .bad : .good)
        show(.ending)
        reportProgress()
    }

    /// Moves to a screen: a new panel page, unfolded.
    func show(_ screen: Screen) {
        self.screen = screen
        changedAt = .now
        withAnimation(.game) {
            pageID += 1
            detent = .medium
            rebuild()
        }
    }

    /// Rebuilds everything on show from the current state (used by routing and by the language switch).
    func rebuild() {
        guard let library else { return }
        guard let next = makePage(screen, library) else {
            if [.morning, .card, .note, .evening, .ending].contains(screen) { recover() }
            return
        }
        if page != next { page = next }
        let bar = makeHUD(library.content)
        if hud != bar { hud = bar }
        updateScene(library)
    }

    // MARK: Sound and stage

    /// A late line changed the text on screen: hold taps briefly in case something shifted under a finger.
    func lineArrived() {
        changedAt = .now
        rebuild()
    }

    // MARK: Links and shared months

    func open(_ link: GameLink) {
        guard library != nil else {
            earlyLink = link
            return
        }
        if replacesMonth(link) {
            sheet = nil
            pendingLink = link
        } else {
            follow(link)
        }
    }

    private func replacesMonth(_ link: GameLink) -> Bool {
        let roomMonthRunning = inRoom && (save.roomRun.map { $0.phase != .ended } ?? false)
        switch link {
        case .seed(let seed):
            if roomMonthRunning { return true }
            return save.run.map { $0.phase != .ended && $0.seed != seed } ?? false
        case .room(let code):
            return roomMonthRunning && room?.code != code
        }
    }

    /// Acts on a link, once any replacement has been agreed to.
    func follow(_ link: GameLink) {
        pendingLink = nil
        sheet = nil
        switch link {
        case .seed(let seed):
            if inRoom { leaveRoom() }
            if let run = save.run, run.seed == seed, run.phase != .ended { resume() } else { start(seed: seed) }
        case .room(let code):
            if room?.code == code { return }
            if inRoom { leaveRoom() }
            openJoin(code)
        }
    }

    func openHost() {
        play(.tap)
        // Made here, not while a view is being drawn.
        _ = HostCenter.shared.host(lang: lang)
        hosting = true
    }

    func openShared() {
        guard accept() else { return }
        sharedError = false
        show(.shared)
    }

    func submitShared(_ text: String) {
        guard let link = GameLink(text: text) else {
            sharedError = true
            return
        }
        sharedError = false
        open(link)
    }

    func back() {
        guard accept() else { return }
        show(.title)
    }

    private func play(_ sfx: Sfx) {
        Task { [sound] in await sound.play(sfx) }
    }

    /// The counter's ticking while the money rolls.
    private func rollTicks() {
        rolling?.cancel()
        rolling = Task { [sound] in
            for _ in 0..<8 {
                try? await Task.sleep(for: .milliseconds(70))
                if Task.isCancelled { return }
                await sound.play(.tick)
            }
        }
    }

    private func react(_ who: Member, _ kind: StageReaction) {
        stageReaction = (who, kind)
        reactionID += 1
    }

    private func updateScene(_ library: GameLibrary) {
        let start = library.content.config.start
        var next = StageState(health: start.health, morale: start.morale, education: start.education,
                              reaction: stageReaction?.kind, reactionID: reactionID)
        var ambience: String?
        switch screen {
        case .morning: next.timeOfDay = .morning
        case .evening, .ending: next.timeOfDay = .evening
        default: next.timeOfDay = .day
        }
        if [.morning, .card, .note, .evening, .ending].contains(screen), let run {
            next.day = run.day
            next.meterLow = run.meter < 30
            next.health = run.stats.health
            next.morale = run.stats.morale
            next.education = run.stats.education
            var card: Card?
            if screen == .card || screen == .note, let id = run.current { card = try? cardById(library.content, id) }
            // A borrow card keeps the scene of the card that needed the money.
            var scened = card
            if card?.kind == .borrow, let pending = run.pending { scened = try? cardById(library.content, pending.card) }
            if screen == .card, let scened {
                next.icon = scened.icon
                next.cardID = scened.id
                next.who = scened.who?.rawValue
                ambience = library.sceneIcons[scened.icon]
            } else {
                // As on the web, the note rings the next card's person; but the stage also plays the reaction on
                // `who`, so a choice that caused one keeps the scene on the person who reacted.
                let reacting = screen == .note ? noteReaction : nil
                next.who = (reacting ?? card?.who ?? stageReaction?.who)?.rawValue
            }
        }
        if stage != next { stage = next }
        let scene = ambience ?? "home"
        if scene != sceneID {
            sceneID = scene
            Task { [sound] in await sound.setScene(scene) }
        }
    }
}
