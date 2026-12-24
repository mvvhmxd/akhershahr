import SwiftUI

/// Decides which scene the surface shows: builds them lazily and keeps the apartment plus the two most recent.
@MainActor final class StageController {
    static let cachedScenes = 2

    let surface = StageSurface()
    private let builder: SceneBuilder
    private var state = StageState()
    private var apartment: StageScene?
    /// Situation scenes, oldest first.
    private(set) var cache: [StageScene] = []
    private(set) var failed: Set<String> = []
    private var working = false
    private var playedReaction = 0

    init(builder: SceneBuilder = SceneBuilder(options: .forDevice)) {
        self.builder = builder
        surface.background = { [weak self] in self?.apartment }
        surface.onMemoryWarning = { [weak self] in self?.dropCache() }
    }

    private var wanted: String? {
        guard StageContent.timing.enabled, let id = StageContent.table?.sceneID(icon: state.icon, cardID: state.cardID),
              !failed.contains(id) else { return nil }
        return id
    }

    func update(_ new: StageState) {
        state = new
        applyToApartment()
        for stage in cache { applyMood(to: stage) }
        surface.refresh()
        advanceView()
    }

    private func applyToApartment() {
        guard let stage = apartment, let flat = stage.apartment else { return }
        flat.update(day: state.day, meterLow: state.meterLow)
        applyMood(to: stage)
        flat.focus = state.who
        guard state.reactionID != playedReaction else { return }
        playedReaction = state.reactionID
        guard let reaction = state.reaction, !surface.reduceMotion else { return }
        // As on the web: the person it happened to, or the whole family.
        let names = (state.reactionWho ?? state.who).flatMap { Family.member($0) == nil ? nil : [$0] } ?? Family.members.map(\.name)
        for (i, name) in names.enumerated() {
            guard let member = Family.member(name), let rig = stage.characters.first(where: { $0.name == name }) else { continue }
            rig.play(reaction == .good ? member.good : member.bad, delay: i == 0 ? 0 : 0.12 * Float(i) + .random(in: 0..<0.2))
        }
    }

    /// The meter is the home's, so only the flat goes dim when it runs low.
    private func applyMood(to stage: StageScene) {
        let home = stage.apartment != nil
        stage.apartment?.setTime(state.timeOfDay)
        stage.setMood(time: state.timeOfDay, meterLow: home && state.meterLow, morale: Float(state.morale / 100))
    }

    func dropCache() {
        cache.removeAll { $0 !== surface.current }
    }

    /// Runs one step at a time towards what the latest state asks for, so changes never overlap.
    private func advanceView() {
        guard !working else { return }
        working = true
        Task { [weak self] in
            while await self?.step() == true {}
            self?.working = false
        }
    }

    /// One load or one view change. Returns false once the view matches the state.
    private func step() async -> Bool {
        guard let home = apartment else {
            apartment = await builder.apartment(day: state.day, meterLow: state.meterLow, time: state.timeOfDay).value
            applyToApartment()
            return true
        }
        let fade = StageContent.timing.fadeMs / 1000
        guard let id = wanted else {
            guard surface.current !== home else { return false }
            await surface.show(home, fade: fade)
            return true
        }
        guard let index = cache.firstIndex(where: { $0.id == id }) else {
            do {
                let stage = try await builder.situation(id, who: state.who).value
                while cache.count >= Self.cachedScenes, let old = cache.firstIndex(where: { $0 !== surface.current }) {
                    cache.remove(at: old)
                }
                applyMood(to: stage)
                cache.append(stage)
            } catch {
                stageLog.error("Scene \(id, privacy: .public) failed to load: \(String(describing: error), privacy: .public)")
                failed.insert(id)
            }
            return true
        }
        let stage = cache.remove(at: index)
        cache.append(stage)
        if await placeActor(in: stage) { return true }
        guard surface.current !== stage else { return false }
        await surface.show(stage, fade: fade)
        return true
    }

    /// Swaps who stands in the scene when the next card there is about someone else.
    private func placeActor(in stage: StageScene) async -> Bool {
        guard let slot = stage.actorSlot, let fallback = stage.defaultActor else { return false }
        let name = SceneBuilder.actorName(state.who, default: fallback)
        guard stage.characters.first?.name != name, !failed.contains("actor:\(name)") else { return false }
        do {
            let rig = try await builder.character(name, rig: stage.rig).value
            slot.childNodes.forEach { $0.removeFromParentNode() }
            slot.addChildNode(rig.root)
            stage.characters = [rig]
            stage.restyle()
            surface.refresh()
        } catch {
            stageLog.error("Actor \(name, privacy: .public) unavailable: \(String(describing: error), privacy: .public)")
            failed.insert("actor:\(name)")
        }
        return true
    }
}

struct StageRepresentable {
    var state: StageState
    var insets: StageInsets
    var reduceMotion: Bool
    var active: Bool

    @MainActor private func apply(_ controller: StageController) {
        controller.surface.reduceMotion = reduceMotion
        controller.surface.active = active
        controller.surface.insets = insets
        controller.update(state)
    }
}

#if canImport(UIKit)
extension StageRepresentable: UIViewRepresentable {
    func makeCoordinator() -> StageController { StageController() }
    func makeUIView(context: Context) -> StageSurface { context.coordinator.surface }
    func updateUIView(_ view: StageSurface, context: Context) { apply(context.coordinator) }
    static func dismantleUIView(_ view: StageSurface, coordinator: StageController) { view.stop() }
}
#else
extension StageRepresentable: NSViewRepresentable {
    func makeCoordinator() -> StageController { StageController() }
    func makeNSView(context: Context) -> StageSurface { context.coordinator.surface }
    func updateNSView(_ view: StageSurface, context: Context) { apply(context.coordinator) }
    static func dismantleNSView(_ view: StageSurface, coordinator: StageController) { view.stop() }
}
#endif
