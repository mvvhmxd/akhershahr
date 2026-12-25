import Foundation
import GameCore

/// Everything kept between launches: settings, the month in progress and a little history.
struct SaveData: Codable, Sendable, Equatable {
    var v = 1
    var lang: Lang = .ar
    var muted = false
    var liveLines = true
    var run: RunState?
    var best: Double?
    var played = 0
    var seenHint = false
    /// The month of the room this phone is in, kept apart from the solo month.
    var roomRun: RunState?
    var roomCode: String?

    init() {}

    /// Each field is read on its own: one bad field (or a bad run) never costs the others.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        lang = (try? c.decode(Lang.self, forKey: .lang)) ?? .ar
        muted = (try? c.decode(Bool.self, forKey: .muted)) ?? false
        liveLines = (try? c.decode(Bool.self, forKey: .liveLines)) ?? true
        run = try? c.decode(RunState.self, forKey: .run)
        best = try? c.decode(Double.self, forKey: .best)
        played = (try? c.decode(Int.self, forKey: .played)) ?? 0
        seenHint = (try? c.decode(Bool.self, forKey: .seenHint)) ?? false
        roomRun = try? c.decode(RunState.self, forKey: .roomRun)
        roomCode = try? c.decode(String.self, forKey: .roomCode)
    }
}

/// Writes the save file in the background, in order; an older snapshot never replaces a newer one.
actor SaveWriter {
    private let url: URL
    private var written = 0

    init(url: URL) { self.url = url }

    func write(_ data: SaveData, sequence: Int) {
        guard sequence > written else { return }
        do {
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try JSONEncoder().encode(data).write(to: url, options: .atomic)
            written = sequence
        } catch {
            // Full or protected storage: the month continues in memory and the next save retries.
        }
    }
}

@MainActor
final class SaveStore {
    let url: URL
    private let writer: SaveWriter
    private var sequence = 0
    private var latest: SaveData?

    init(url: URL = SaveStore.defaultURL) {
        self.url = url
        writer = SaveWriter(url: url)
    }

    static var defaultURL: URL {
        URL.applicationSupportDirectory.appending(path: "save.json")
    }

    /// The only file read at launch. A missing or unreadable file is a fresh start.
    func load() -> SaveData {
        guard let data = try? Data(contentsOf: url), let save = try? JSONDecoder().decode(SaveData.self, from: data) else {
            return SaveData()
        }
        return save
    }

    func save(_ data: SaveData) {
        sequence += 1
        latest = data
        let number = sequence
        Task(priority: .userInitiated) { [writer] in await writer.write(data, sequence: number) }
    }

    /// Returns once the newest snapshot is on disk.
    func flush() async {
        guard let latest else { return }
        await writer.write(latest, sequence: sequence)
    }
}
