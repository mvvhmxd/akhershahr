import Foundation
import Testing
@testable import GameStage

private func modelNames() -> [String] {
    let root = StageContent.url("models")
    let files = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil)!.compactMap { $0 as? URL }
    return files.filter { $0.pathExtension == "glb" }
        .map { "\($0.deletingLastPathComponent().lastPathComponent)/\($0.deletingPathExtension().lastPathComponent)" }.sorted()
}

/// Skins and clip names every model must have.
private let clips: [String: [String]] = [
    "family/hanan": ["clap", "complain_01", "idle", "walk"],
    "family/mahmoud": ["cheer", "frustrated_01", "idle", "scratch", "walk"],
    "family/mariam": ["fold_arms", "idle", "jump"],
    "family/teta": ["agree", "idle", "laugh_01"],
    "family/youssef": ["cheer", "frustrated_02", "idle"],
]

@Suite struct GLBTests {
    @Test func bundlesEveryModel() {
        // 5 family, 6 home, 16 scenes, 3 street.
        #expect(modelNames().count == 30)
    }

    @Test(arguments: modelNames()) func loads(name: String) throws {
        let doc = try GLBDocument(contentsOf: StageContent.url("models/\(name).glb"))
        let primitives = doc.meshes.flatMap { $0 }
        #expect(!primitives.isEmpty)
        for p in primitives {
            #expect(!p.indices.isEmpty)
            #expect(p.positions.allSatisfy { $0.x.isFinite && $0.y.isFinite && $0.z.isFinite })
        }
        let bounds = doc.restBounds()
        #expect((bounds.max - bounds.min).min() > 0)
        #expect((bounds.max - bounds.min).max() < 100)
        if let expected = clips[name] {
            #expect(doc.skins.count == 1)
            #expect(doc.skins.first?.joints.count == 41)
            #expect(doc.animations.map(\.name).sorted() == expected)
            #expect(doc.animations.allSatisfy { $0.duration > 0 })
            // The rest pose stands upright.
            #expect(bounds.max.y - bounds.min.y > bounds.max.x - bounds.min.x)
        } else {
            #expect(doc.skins.isEmpty)
            #expect(doc.animations.isEmpty)
        }
        if name.hasPrefix("scenes/") {
            #expect(primitives.allSatisfy { $0.colors != nil })
        } else {
            #expect(primitives.allSatisfy { $0.uvs != nil && $0.normals != nil })
            #expect(doc.images.count == 1)
            #expect(decodeImage(doc.images[0], maxPixels: 512)?.width == 512)
        }
    }

    @Test func rejectsBrokenFilesWithoutCrashing() throws {
        let good = try Data(contentsOf: StageContent.url("models/family/teta.glb"))
        #expect(throws: (any Error).self) { try GLBDocument(data: Data()) }
        #expect(throws: (any Error).self) { try GLBDocument(data: Data("not a model at all, just text".utf8)) }
        for length in [11, 19, 40, good.count / 2, good.count - 7] {
            #expect(throws: (any Error).self) { try GLBDocument(data: good.prefix(length)) }
        }
        // Flipped bytes anywhere in the JSON must throw or parse, never trap.
        let jsonLength = good.withUnsafeBytes { Int($0.loadUnaligned(fromByteOffset: 12, as: UInt32.self)) }
        for offset in stride(from: 20, to: 20 + jsonLength, by: 97) where good[offset] >= 48 && good[offset] <= 57 {
            var bad = good
            bad[offset] = 57
            _ = try? GLBDocument(data: bad)
        }
    }
}
