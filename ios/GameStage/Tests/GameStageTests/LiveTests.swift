import SwiftUI
import Testing
@testable import GameStage

#if canImport(AppKit)
import AppKit

/// Drives the real views inside an off-screen window: scene switches, the cache, fallbacks and release.
@MainActor @Suite(.serialized) struct LiveTests {
    private func window(_ view: NSView) -> NSWindow {
        let window = NSWindow(contentRect: CGRect(x: -3000, y: -3000, width: 390, height: 844), styleMask: .borderless, backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        view.frame = CGRect(x: 0, y: 0, width: 390, height: 844)
        window.contentView?.addSubview(view)
        return window
    }

    private func wait(_ condition: () -> Bool) async -> Bool {
        for _ in 0..<400 {
            if condition() { return true }
            try? await Task.sleep(for: .milliseconds(20))
        }
        return false
    }

    @Test func switchesScenesKeepingAFewAndReleasesEverything() async {
        weak var weakController: StageController?
        weak var weakSurface: StageSurface?
        weak var weakScene: StageScene?
        do {
            let controller = StageController()
            let window = window(controller.surface)
            weakController = controller
            weakSurface = controller.surface
            controller.update(StageState())
            #expect(await wait { controller.surface.current?.id == "apartment" })
            weakScene = controller.surface.current
            for icon in ["people", "school", "food", "fuel"] {
                controller.update(StageState(icon: icon))
                let id = StageContent.table?.sceneID(icon: icon, cardID: nil)
                #expect(id != nil)
                #expect(await wait { controller.surface.current?.id == id }, "\(icon)")
                #expect(controller.cache.count <= StageController.cachedScenes)
            }
            controller.dropCache()
            #expect(controller.cache.count == 1)
            controller.update(StageState(reaction: .good, reactionID: 1))
            #expect(await wait { controller.surface.current?.id == "apartment" })
            #expect(controller.surface.current?.isBusy == true)
            controller.surface.reduceMotion = true
            #expect(controller.surface.current?.isBusy == false)
            controller.surface.stop()
            controller.surface.removeFromSuperview()
            window.close()
        }
        #expect(await wait { weakController == nil && weakSurface == nil && weakScene == nil })
    }

    @Test func theReactionCanPlayOnSomeoneOtherThanTheCardsPerson() async {
        let controller = StageController()
        let window = window(controller.surface)
        defer { controller.surface.stop(); window.close() }
        controller.surface.reduceMotion = false
        func reacting() -> Set<String> { Set((controller.surface.current?.characters ?? []).filter(\.isReacting).map(\.name)) }
        controller.update(StageState(who: "hanan", reaction: .good, reactionID: 1, reactionWho: "youssef"))
        #expect(await wait { controller.surface.current?.id == "apartment" })
        #expect(reacting() == ["youssef"])
        // Without it the reaction is the card person's, as before. The first one is let run out.
        // An off-screen window may get no frames, so time is moved on by hand.
        for _ in 0..<600 where !reacting().isEmpty { controller.surface.current?.advance(1 / 30) }
        #expect(reacting().isEmpty)
        controller.update(StageState(who: "hanan", reaction: .bad, reactionID: 2))
        #expect(reacting() == ["hanan"])
    }

    @Test func aSceneThatFailsToLoadLeavesTheApartment() async {
        let controller = StageController(builder: SceneBuilder(failing: ["ahwa"]))
        let window = window(controller.surface)
        defer { controller.surface.stop(); window.close() }
        controller.update(StageState(icon: "people"))
        #expect(await wait { controller.failed.contains("ahwa") && controller.surface.current?.id == "apartment" })
    }

    @Test func buildingLoadsShowsAndIsReleased() async {
        weak var weakController: BuildingController?
        weak var weakSurface: StageSurface?
        weak var weakScene: StageScene?
        do {
            let controller = BuildingController()
            let window = window(controller.surface)
            weakController = controller
            weakSurface = controller.surface
            controller.update([BuildingFloor(floor: 1, isLit: true, isMine: true)])
            #expect(await wait { controller.surface.current != nil })
            weakScene = controller.surface.current
            controller.stop()
            controller.surface.removeFromSuperview()
            window.close()
        }
        #expect(await wait { weakController == nil && weakSurface == nil && weakScene == nil })
    }

    @Test func theSwiftUIViewsLayOut() async {
        for view in [NSHostingView(rootView: AnyView(StageView(state: StageState(), topInset: 100, bottomInset: 300))),
                     NSHostingView(rootView: AnyView(BuildingView(floors: [BuildingFloor(floor: 1, isLit: true)])))] {
            let window = window(view)
            view.layoutSubtreeIfNeeded()
            try? await Task.sleep(for: .milliseconds(1500))
            window.close()
        }
    }
}
#endif
