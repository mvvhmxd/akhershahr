import Foundation

/// A failed request. `status` 0 means the server was never heard from.
struct HTTPFailure: Error, Equatable {
    var status: Int
    var code: String

    static let network = HTTPFailure(status: 0, code: "network")

    /// Worth sending again (the web client's rule for progress).
    var isTransient: Bool { status == 0 || status == 429 || status >= 500 }

    var roomError: RoomError {
        switch code {
        case "network": .network
        case "room_not_found", "player_not_found": .notFound
        case "room_full": .full
        case "already_started": .alreadyStarted
        case "rate_limited": .rateLimited
        default: status == 429 ? .rateLimited : .server(code)
        }
    }

    /// Reads `{ "error": "<code>" }`. Anything that does not look like a machine code is not passed on.
    static func from(status: Int, body: Data) -> HTTPFailure {
        struct Body: Decodable { var error: String }
        let raw = (try? JSONDecoder().decode(Body.self, from: body))?.error ?? "server_error"
        let ok = !raw.isEmpty && raw.count <= 40 && raw.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "_") }
        return HTTPFailure(status: status, code: ok ? raw : "server_error")
    }
}

/// Request bodies can carry the host token, so they are never forwarded to a redirect target.
private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest) async -> URLRequest? { nil }
}

struct HTTP: Sendable {
    static let userAgent = "EndOfMonth-App/1.0 (GameNet)"

    let base: URL
    let session: URLSession

    init(base: URL) {
        self.base = base
        let config = URLSessionConfiguration.ephemeral // no cookies or cache on disk
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        // Replaces the defaults, which name the OS version and the user's languages.
        config.httpAdditionalHeaders = ["User-Agent": Self.userAgent, "Accept-Language": "*"]
        session = URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
    }

    func request(_ path: String, query: [URLQueryItem] = [], body: Data? = nil, timeout: TimeInterval) -> URLRequest {
        var url = base.appending(path: path)
        if !query.isEmpty { url.append(queryItems: query) }
        var request = URLRequest(url: url, timeoutInterval: timeout)
        if let body {
            request.httpMethod = "POST"
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "content-type")
        }
        return request
    }

    /// The body of a 2xx answer.
    func data(_ request: URLRequest) async throws(HTTPFailure) -> Data {
        let data: Data
        let response: URLResponse
        do { (data, response) = try await session.data(for: request) } catch { throw .network }
        guard let status = (response as? HTTPURLResponse)?.statusCode else { throw .network }
        guard (200..<300).contains(status) else { throw .from(status: status, body: data) }
        return data
    }
}
