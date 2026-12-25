import Foundation

/// `situations.json`: which scene a card moves to, and what each scene holds.
struct SituationTable: Decodable, Sendable {
    struct Lamp: Decodable, Sendable { var color: String; var intensity: Float; var distance: Float; var at: [Float] }
    struct Light: Decodable, Sendable {
        var sky: String, ground: String, hemi: Float, sun: String, sunIntensity: Float
        var sunFrom: [Float], sunTarget: [Float]
        var lamps: [Lamp]
    }
    struct Camera: Decodable, Sendable {
        var target: [Float], from: [Float], fit: [Float]
        var fitTall: Float, maxDistance: Float, minDistance: Float
    }
    struct Model: Decodable, Sendable { var model: String; var at: [Float]; var yaw: Float; var size: Float?; var axis: String? }
    struct Actor: Decodable, Sendable { var member: String; var at: [Float]; var yaw: Float }
    struct Sign: Decodable, Sendable {
        var text: String, at: [Float], yaw: Float, size: [Float], bg: String, fg: String
        var font: String?, border: String?, pitch: Float?
    }
    struct Scene: Decodable, Sendable {
        var background: String
        var exposure: Float
        var light: Light
        var camera: Camera
        var models: [Model]
        var actor: Actor?
        var signs: [Sign]?
    }

    var icons: [String: String]
    var cards: [String: String]?
    var scenes: [String: Scene]

    /// The scene id for a card, or nil for the apartment. A card override beats the icon.
    func sceneID(icon: String?, cardID: String?) -> String? {
        if let cardID, let override = cards?[cardID] { return scenes[override] == nil ? nil : override }
        guard let icon, let id = icons[icon], scenes[id] != nil else { return nil }
        return id
    }

    /// Wrong-length vectors would crash the scene builder, so reject the table up front.
    func problems() -> [String] {
        var out: [String] = []
        for (id, s) in scenes {
            var threes = [s.light.sunFrom, s.light.sunTarget, s.camera.target, s.camera.from]
            threes += s.light.lamps.map(\.at) + s.models.map(\.at) + (s.signs ?? []).map(\.at)
            if let a = s.actor { threes.append(a.at) }
            if threes.contains(where: { $0.count != 3 }) { out.append("\(id): expected 3 numbers") }
            if s.camera.fit.count != 2 || (s.signs ?? []).contains(where: { $0.size.count != 2 }) { out.append("\(id): expected 2 numbers") }
        }
        return out
    }
}

struct StageConfig: Decodable, Sendable {
    struct Situations: Decodable, Sendable { var enabled: Bool; var fadeMs: Double; var preloadDelayMs: Double }
    var situations: Situations
}

enum StageContent {
    static func url(_ path: String) -> URL { Bundle.module.bundleURL.appendingStageResource(path) }

    static func load<T: Decodable>(_ type: T.Type, _ path: String) throws -> T {
        try JSONDecoder().decode(type, from: Data(contentsOf: url(path)))
    }

    static let table: SituationTable? = {
        do {
            let t = try load(SituationTable.self, "content/situations.json")
            let problems = t.problems()
            guard problems.isEmpty else {
                stageLog.error("Situation scenes off: \(problems.joined(separator: "; "), privacy: .public)")
                return nil
            }
            return t
        } catch {
            stageLog.error("Situation scenes off: \(String(describing: error), privacy: .public)")
            return nil
        }
    }()

    static let timing: StageConfig.Situations = {
        var t = (try? load(StageConfig.self, "content/config.json"))?.situations
            ?? .init(enabled: true, fadeMs: 350, preloadDelayMs: 200)
        // A fade shorter than 100 ms reads as a pop, longer than 900 ms drags.
        t.fadeMs = min(900, max(100, t.fadeMs))
        t.preloadDelayMs = min(10_000, max(0, t.preloadDelayMs))
        return t
    }()
}

private extension URL {
    /// Resource bundles are flat on iOS and nest under Contents/Resources on macOS.
    func appendingStageResource(_ path: String) -> URL {
        (Bundle.module.resourceURL ?? self).appendingPathComponent(path)
    }
}
