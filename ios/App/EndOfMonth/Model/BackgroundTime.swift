import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// The system's extra running time after the app leaves the screen.
@MainActor
protocol BackgroundTimeProviding {
    /// A token for `end`, or nil when no time was granted. `expired` runs if the time runs out first.
    func begin(expired: @escaping @MainActor @Sendable () -> Void) -> Int?
    func end(_ token: Int)
}

struct SystemBackgroundTime: BackgroundTimeProviding {
    func begin(expired: @escaping @MainActor @Sendable () -> Void) -> Int? {
        #if canImport(UIKit)
        let id = UIApplication.shared.beginBackgroundTask(expirationHandler: expired)
        return id == .invalid ? nil : id.rawValue
        #else
        return nil
        #endif
    }

    func end(_ token: Int) {
        #if canImport(UIKit)
        UIApplication.shared.endBackgroundTask(UIBackgroundTaskIdentifier(rawValue: token))
        #endif
    }
}

/// One grant of background time, handed back exactly once: when the work is done, when the time expires
/// or when the app returns, whichever comes first.
@MainActor
final class BackgroundAssertion {
    private var token: Int?
    private let time: any BackgroundTimeProviding

    init(_ time: any BackgroundTimeProviding, expired: @escaping @MainActor @Sendable () -> Void) {
        self.time = time
        token = time.begin { [weak self] in
            expired()
            self?.end()
        }
    }

    func end() {
        guard let token else { return }
        self.token = nil
        time.end(token)
    }
}
