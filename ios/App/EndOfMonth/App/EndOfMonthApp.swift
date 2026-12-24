import GameNet
import SwiftUI

@main
struct EndOfMonthApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var model: GameModel

    init() {
        Typography.register()
        _model = State(initialValue: LaunchOptions.makeModel())
    }

    var body: some Scene {
        WindowGroup { RootView(model: model) }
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
