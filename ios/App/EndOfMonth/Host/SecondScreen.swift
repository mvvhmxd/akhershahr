import GameCore
import Observation
import SwiftUI

/// The one host room, and whether a second screen (cable or AirPlay) is showing it.
@MainActor
@Observable
final class HostCenter {
    static let shared = HostCenter()
    private(set) var host: HostModel?
    var secondScreens = 0

    func host(lang: Lang) -> HostModel {
        if let host {
            host.lang = lang
            return host
        }
        let made = HostModel(lang: lang)
        host = made
        return made
    }
}

/// What the television shows: the building beside the board, no controls.
struct SecondScreenView: View {
    var body: some View {
        Group {
            if let host = HostCenter.shared.host, host.stage != .idle {
                HStack(spacing: 48) {
                    BuildingBackdrop(floors: host.floors)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .clipShape(RoundedRectangle(cornerRadius: Metrics.radius, style: .continuous))
                    HostBoard(host: host, big: true)
                        .frame(maxWidth: .infinity)
                }
                .padding(48)
                .modifier(AppEnvironment(lang: host.lang))
            } else {
                VStack(spacing: 24) {
                    CalendarBadge(lang: .ar, side: 160)
                    Text(UIKey.title(.ar)).font(Typography.display(96, relativeTo: .largeTitle, lang: .ar))
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.paper.ignoresSafeArea())
    }
}

#if os(iOS)
/// Gives a connected display its own content instead of mirroring the phone.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
        if session.role == .windowExternalDisplayNonInteractive {
            configuration.delegateClass = SecondScreenDelegate.self
        }
        return configuration
    }
}

final class SecondScreenDelegate: NSObject, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = UIHostingController(rootView: SecondScreenView())
        window.isHidden = false
        self.window = window
        HostCenter.shared.secondScreens += 1
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        window = nil
        HostCenter.shared.secondScreens -= 1
    }
}
#endif
