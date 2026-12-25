import CoreGraphics
import Foundation
import SceneKit
import simd

/// Carries a freshly built object graph from the builder to its new owner, which is then the only user.
/// Geometry buffers, materials and textures inside are shared with the builder's cache but never mutated.
struct Handoff<T>: @unchecked Sendable { let value: T }

private final class DecodeResults: @unchecked Sendable {
    private let lock = NSLock()
    private(set) var values: [DecodedModel?]
    init(count: Int) { values = Array(repeating: nil, count: count) }
    func set(_ value: DecodedModel?, at index: Int) { lock.withLock { values[index] = value } }
}

/// Parses models, decodes textures and assembles scenes away from the main thread.
actor SceneBuilder {
    let options: StageOptions
    private var assets: [String: ModelAsset] = [:]

    /// Scene ids that fail to load, so tests can check the fallback.
    private let failing: Set<String>

    init(options: StageOptions = .standard, failing: Set<String> = []) {
        self.options = options
        self.failing = failing
    }

    /// Models used by more than one scene are kept; the scenery of a single situation is not.
    private func asset(_ name: String) throws -> ModelAsset {
        if let a = assets[name] { return a }
        let a = try ModelAsset(name: name, options: options)
        if options.share && !name.hasPrefix("scenes/") { assets[name] = a }
        return a
    }

    /// Parses and decodes several models at once; whatever fails is retried, and reported, by `asset`.
    private func prewarm(_ names: [String]) {
        let wanted = names.filter { assets[$0] == nil }
        guard options.share, wanted.count > 1 else { return }
        let results = DecodeResults(count: wanted.count)
        let options = options
        DispatchQueue.concurrentPerform(iterations: wanted.count) { i in
            results.set(try? DecodedModel(name: wanted[i], options: options), at: i)
        }
        for case let model? in results.values {
            assets[model.name] = try? ModelAsset(model: model)
        }
    }

    func building() -> Handoff<BuildingScene> {
        defer { SCNTransaction.flush() }
        prewarm(["home/cat", "street/microbus", "street/tuktuk"])
        let stage = BuildingScene()
        stage.addModels { try asset($0) }
        return Handoff(value: stage)
    }

    func character(_ name: String, rig: LightRig) throws -> Handoff<CharacterRig> {
        defer { SCNTransaction.flush() }
        return Handoff(value: try makeCharacter(name, rig: rig))
    }

    private func makeCharacter(_ name: String, rig: LightRig, phase: Float = 0) throws -> CharacterRig {
        guard let m = Family.member(name) else { throw GLBError("unknown family member \(name)") }
        return CharacterRig(name: name, asset: try asset("family/\(name)"), height: m.height, lit: rig, phase: phase)
    }

    /// Never fails: a model that cannot be loaded is logged and left out.
    func apartment(day: Int, meterLow: Bool, time: StageTime = .day) -> Handoff<StageScene> {
        defer { SCNTransaction.flush() }
        prewarm(Family.members.map { "family/\($0.name)" }
            + ["sofa", "tablia", "tv", "fridge", "gas_cylinder", "cat"].map { "home/\($0)" }
            + ["building", "microbus", "tuktuk"].map { "street/\($0)" })
        let stage = Apartment.build(day: day, meterLow: meterLow, time: time, options: options,
                                    asset: { try self.asset($0) },
                                    character: { try self.makeCharacter($0, rig: $1, phase: $2) })
        stage.setMood(time: time, meterLow: meterLow, morale: 0.65)
        stage.restyle()
        stage.setQuality(options.high ? .high : .reduced)
        return Handoff(value: stage)
    }

    func situation(_ id: String, who: String?) throws -> Handoff<StageScene> {
        guard !failing.contains(id), let def = StageContent.table?.scenes[id] else { throw GLBError("unknown scene \(id)") }
        defer { SCNTransaction.flush() }
        func v(_ a: [Float]) -> SIMD3<Float> { SIMD3(a[0], a[1], a[2]) }
        let l = def.light
        let rig = LightRig(
            sky: linearHex(l.sky) * l.hemi, ground: linearHex(l.ground) * l.hemi,
            points: l.lamps.prefix(3).map { .init(position: v($0.at), color: linearHex($0.color) * $0.intensity, distance: $0.distance, decay: 1.6) },
            exposure: 1.05 * def.exposure)
        let c = def.camera
        let stage = StageScene(id: id, framing: Framing(target: v(c.target), from: v(c.from), fit: SIMD2(c.fit[0], c.fit[1]),
                                                        fitTall: c.fitTall, maxDistance: c.maxDistance, minDistance: c.minDistance),
                               rig: rig, background: cgColor(def.background))
        stage.addSun(color: l.sun, intensity: l.sunIntensity, from: v(l.sunFrom), to: v(l.sunTarget), halfSize: 8, far: 40, mapSize: options.shadowMapSize)
        stage.base = MoodBase(rig: rig, sunColor: l.sun, sunIntensity: l.sunIntensity, background: linearHex(def.background))
        var glows: [(position: SIMD3<Float>, color: SIMD3<Float>)] = []
        var scenery: [MeshBuilder] = []

        // Keyed by texture, glow and sidedness: what still needs separate draw calls after merging.
        var merged: [String: (mesh: MeshBuilder, material: SCNMaterial)] = [:]
        var order: [String] = []
        for m in def.models {
            let asset = try asset(m.model)
            var placement = transform(v(m.at), yaw: m.yaw)
            guard options.merge && asset.document.skins.isEmpty else {
                var node = asset.instantiate(lit: rig, castsShadow: true).root
                if let size = m.size { node = fitted(node, document: asset.document, size: size, height: m.axis == "y") }
                let pivot = SCNNode()
                pivot.addChildNode(node)
                pivot.simdTransform = placement
                stage.scene.rootNode.addChildNode(pivot)
                continue
            }
            // Static: bake every primitive into scene space, grouped by material.
            if let size = m.size {
                let b = asset.document.restBounds()
                let extent = b.max - b.min
                let reference = m.axis == "y" ? extent.y : max(extent.x, extent.z)
                let s = reference > 0 ? size / reference : 1
                let centre = (b.min + b.max) / 2
                placement = placement * simd_float4x4(translation: SIMD3(-centre.x, -b.min.y, -centre.z) * s,
                                                      rotation: simd_quatf(ix: 0, iy: 0, iz: 0, r: 1), scale: SIMD3(repeating: s))
            }
            let world = asset.document.restWorld()
            for (i, n) in asset.document.nodes.enumerated() {
                guard let mesh = n.mesh else { continue }
                for p in asset.document.meshes[mesh] {
                    let source = p.material.map { asset.document.materials[$0] } ?? GLBDocument.Material()
                    // Untextured colours go into the vertex colours, so one material serves them all.
                    let textured = p.material.flatMap { source.image == nil ? nil : asset.materials[$0] }
                    let key = "\(textured.map { "\(ObjectIdentifier($0))" } ?? "-")|\(source.emissive)|\(source.doubleSided)"
                    if merged[key] == nil {
                        let material: SCNMaterial
                        if let textured {
                            material = textured
                        } else {
                            material = matteMaterial(cgColor("#ffffff"), doubleSided: source.doubleSided)
                            ModelAsset.setEmission(material, source.emissive)
                        }
                        merged[key] = (MeshBuilder(), material)
                        order.append(key)
                    }
                    let start = merged[key]!.mesh.positions.count
                    merged[key]!.mesh.add(p, transform: placement * world[i], tint: textured == nil ? source.baseColor : .one)
                    if source.emissive.max() > 0 {
                        for position in merged[key]!.mesh.positions[start...] { glows.append((position, source.emissive)) }
                    }
                }
            }
        }
        for key in order {
            let entry = merged[key]!
            scenery.append(entry.mesh)
            // Plain colours are split by what they are made of, so each gets its own texture.
            if key.hasPrefix("-|SIMD3<Float>(0.0, 0.0, 0.0)") && options.high {
                for (surface, part) in entry.mesh.bySurface() {
                    let geometry = part.geometry()
                    geometry.materials = [surfaceMaterial(surface, doubleSided: entry.material.isDoubleSided)]
                    stage.add(geometry, shadow: true)
                    geometry.setValue(NSNumber(value: surface.specular), forKey: "gsSpec")
                }
                continue
            }
            let geometry = entry.mesh.geometry()
            geometry.materials = [entry.material]
            stage.add(geometry, shadow: true)
        }
        let dressing = Dresser.dressing(id)
        if options.high {
            stage.add(dressing, options: options)
            scenery += dressing.parts.values
        }
        Signs.add(def.signs ?? [], to: stage, options: options)
        stage.framing.headline = def.signs?.map { $0.at[1] + $0.size[1] / 2 }.max()

        if let actor = def.actor {
            let slot = SCNNode()
            slot.simdPosition = v(actor.at)
            slot.simdEulerAngles = SIMD3(0, actor.yaw + Family.modelYaw, 0)
            stage.scene.rootNode.addChildNode(slot)
            stage.actorSlot = slot
            stage.defaultActor = actor.member
            let name = Self.actorName(who, default: actor.member)
            do {
                let character = try makeCharacter(name, rig: rig)
                slot.addChildNode(character.root)
                stage.characters = [character]
            } catch {
                stageLog.error("Actor \(name, privacy: .public) unavailable: \(String(describing: error), privacy: .public)")
            }
        }
        if let occlusion = floorOcclusion(scenery) { stage.scene.rootNode.addChildNode(occlusion) }
        var halos = lampHalos(glows)
        for s in def.signs ?? [] {
            halos.append(Halo(position: v(s.at) + SIMD3(0, 0, 0.05), size: SIMD2(s.size[0] * 1.5, s.size[1] * 2.6),
                              color: linearHex(s.bg) * 0.6 + SIMD3(repeating: 0.15), day: 0, evening: 0.3))
        }
        let effects = SceneEffects(halos: halos, details: Detail.forScene(id))
        stage.effects = effects
        stage.scene.rootNode.addChildNode(effects.node)
        stage.restyle()
        stage.setQuality(options.high ? .high : .reduced)
        return Handoff(value: stage)
    }

    /// The card's family member, or the scene's default for whole-family cards.
    static func actorName(_ who: String?, default fallback: String) -> String {
        who.flatMap { Family.member($0) == nil ? nil : $0 } ?? fallback
    }
}
