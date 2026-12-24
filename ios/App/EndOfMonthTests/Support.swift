import GameCore
import XCTest
@testable import EndOfMonth

@MainActor
enum Support {
    /// The app bundle when hosted by the app; a folder of the same files when run from a package harness.
    nonisolated static var resources: Bundle {
        ProcessInfo.processInfo.environment["AKHER_RESOURCES"].flatMap(Bundle.init(path:)) ?? .main
    }

    nonisolated static func saveURL() -> URL {
        URL.temporaryDirectory.appending(path: "akher-tests/\(UUID().uuidString)/save.json")
    }

    static func model(url: URL? = nil) async -> GameModel {
        let model = GameModel(store: SaveStore(url: url ?? saveURL()), sound: SilentSound(),
                              loadLibrary: { try GameLibrary.load(bundle: resources) }, tapGuard: .zero)
        await model.start()
        return model
    }

    /// One tap: whatever the screen on show offers. `choice` varies which option is taken.
    static func step(_ model: GameModel, choice: Int) {
        switch model.page {
        case .title: model.continueMonth()
        case .morning: model.startDay()
        case .card(let page):
            let open = page.options.filter(\.enabled)
            // Never give up the flat on purpose, so most months reach payday.
            let pool = open.filter { $0.id != "__end" }
            let from = pool.isEmpty ? open : pool
            model.pick(from[(choice * 7 + model.pageID) % from.count].id)
        case .note: model.afterNote()
        case .evening: model.sleep()
        case .ending, .multi, .join, .wait, .shared: break
        }
    }

    /// Plays until the screen satisfies `stop`, or returns false after a month and a half of taps.
    @discardableResult
    static func play(_ model: GameModel, choice: Int, until stop: (Page) -> Bool) -> Bool {
        for _ in 0..<600 {
            if stop(model.page) { return true }
            step(model, choice: choice)
        }
        return false
    }
}
