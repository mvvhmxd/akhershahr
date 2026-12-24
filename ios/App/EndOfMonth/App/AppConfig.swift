import Foundation

enum AppConfig {
    /// The one place the game server is named. Tests and local runs override it with the launch argument
    /// `-serverURL http://127.0.0.1:8787`.
    static var serverURL: URL {
        UserDefaults.standard.string(forKey: "serverURL").flatMap(URL.init(string:))
            ?? URL(string: "https://a5er-elshahr.up.railway.app")!
    }

    /// The public address put into shared links.
    static let siteURL = URL(string: "https://a5er-elshahr.up.railway.app")!

    static func roomLink(_ code: String) -> URL {
        siteURL.appending(path: "/").appending(queryItems: [URLQueryItem(name: "room", value: code)])
    }
}
