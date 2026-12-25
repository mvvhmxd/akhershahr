import Foundation

/// The shape of `src/content/ambience.json`.
struct AmbienceConfig: Decodable, Sendable {
    struct Layer: Decodable, Sendable { let file: String; let gain: Float }
    struct Scene: Decodable, Sendable {
        let beds: [Layer]
        var accents: [Layer]?
        var accentEvery: [Double]?
    }

    let crossfade: Double
    let loopFade: Double
    let accentEvery: [Double]
    let accentGainJitter: Float
    let accentPan: Float
    let home: String
    let scenes: [String: Scene]

    /// The scene itself when it has an entry, otherwise home.
    func key(for scene: String?) -> String {
        if let scene, scenes[scene] != nil { return scene }
        return home
    }
}
