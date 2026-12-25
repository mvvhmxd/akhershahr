import GameNet
import SwiftUI

@main
struct EndOfMonthApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var model: GameModel
    /// Read here, on the app, this is the phase of all its scenes together.
    @Environment(\.scenePhase) private var scenePhase

    init() {
        Typography.register()
        _model = State(initialValue: LaunchOptions.makeModel())
    }

    var body: some Scene {
        WindowGroup { RootView(model: model) }
            .onChange(of: scenePhase) { _, phase in
                model.scenePhaseChanged(phase)
                HostCenter.shared.scenePhaseChanged(phase)
            }
    }
}

enum LaunchOptions {
    /// Under unit tests the app's own model uses a throwaway save and no sound.
    @MainActor
    static func makeModel() -> GameModel {
        if ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil {
            return GameModel(store: SaveStore(url: URL.temporaryDirectory.appending(path: "host-save.json")), sound: SilentSound())
        }
        let model = GameModel(store: SaveStore(), sound: SoundPlayer())
        model.lineSource = FamilyLineClient(baseURL: AppConfig.serverURL)
        return model
    }
}
