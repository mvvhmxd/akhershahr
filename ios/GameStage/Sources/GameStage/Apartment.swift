import CoreGraphics
import SceneKit
import simd

/// The Shubra flat behind the cards: procedural room, furniture, family and the street under the window.
final class Apartment {
    private struct Mood {
        var hemi: Float, sky: String, ground: String, sun: Float, sunColor: String, skyTop: String, skyBottom: String
        static var morning: Mood { Mood(hemi: 1.05, sky: "#fff1d6", ground: "#8c7b68", sun: 2.4, sunColor: "#ffd7a0", skyTop: "#8fbbe0", skyBottom: "#f4d9ac") }
        static var day: Mood { Mood(hemi: 1.0, sky: "#f6f1e6", ground: "#85796c", sun: 1.9, sunColor: "#fff0d8", skyTop: "#a3c6de", skyBottom: "#ecdfc2") }

        /// Evening starts from the day mood; the grade turns it into lamplight.
        static func at(_ time: StageTime) -> Mood { time == .morning ? .morning : .day }

        var base: MoodBase {
            MoodBase(rig: rig, sunColor: sunColor, sunIntensity: sun, background: linearHex("#3a332d"))
        }

        var rig: LightRig {
            LightRig(sky: linearHex(sky) * hemi, ground: linearHex(ground) * hemi,
                     points: [.init(position: SIMD3(2, 2.6, 2.5), color: linearHex("#ffe7c4") * 0.6, distance: 12, decay: 2)],
                     exposure: 1.05)
        }
    }

    private struct Vehicle { var node: SCNNode; var speed: Float; var active = false; var direction: Float = 1 }

    private let calendar = matteMaterial(cgColor("#f7f2e7"), repeating: false)
    private let meter = flatMaterial(cgColor("#0e2a1b"))
    private let sky = flatMaterial(cgColor("#8fbbe0"))
    private let ring = SCNNode()
    private var vehicles: [Vehicle] = []
    private var nextCar: Float = 4
    private var time: Float = 0
    private var day = 0
    private var meterLow: Bool?
    private var shownTime = StageTime.day
    private weak var stage: StageScene?
    /// Lit windows across the street, shown in the evening.
    private let windows = SCNNode()
    /// Family member the card on show is about.
    var focus: String?

    func update(day: Int, meterLow: Bool) {
        if day != self.day {
            self.day = day
            if let image = Textures.calendar(day: day) { calendar.diffuse.contents = image }
        }
        if meterLow != self.meterLow {
            self.meterLow = meterLow
            if let image = Textures.meter(low: meterLow) { meter.diffuse.contents = image }
        }
    }

    /// Morning and day are the web game's two moods; evening is lamplight with dusk outside the window.
    func setTime(_ value: StageTime) {
        guard value != shownTime else { return }
        shownTime = value
        let mood = Mood.at(value)
        stage?.base = mood.base
        paintSky(mood)
        stage?.restyle()
    }

    private func paintSky(_ mood: Mood) {
        let evening = shownTime == .evening
        if let image = Textures.sky(evening ? "#1d2150" : mood.skyTop, evening ? "#c46a52" : mood.skyBottom) { sky.diffuse.contents = image }
        windows.isHidden = !evening
    }

    func advance(_ dt: Float, characters: [CharacterRig]) {
        time += dt
        placeRing(characters: characters, opacity: 0.55 + sin(time * 4) * 0.2, rate: min(1, dt * 6))
        nextCar -= dt
        if nextCar <= 0 {
            nextCar = 5 + .random(in: 0..<9)
            if let i = vehicles.indices.filter({ !vehicles[$0].active }).randomElement() {
                let d: Float = Bool.random() ? 1 : -1
                vehicles[i].active = true
                vehicles[i].direction = d
                vehicles[i].node.isHidden = false
                vehicles[i].node.simdPosition = SIMD3(-d * 26, -1.2, d > 0 ? -8.6 : -10.4)
                vehicles[i].node.simdEulerAngles = SIMD3(0, d > 0 ? 0 : .pi, 0)
            }
        }
        for i in vehicles.indices where vehicles[i].active {
            vehicles[i].node.simdPosition.x += vehicles[i].direction * vehicles[i].speed * dt
            vehicles[i].node.simdPosition.y = -1.2 + abs(sin(time * 9)) * 0.02
            if abs(vehicles[i].node.simdPosition.x) > 27 {
                vehicles[i].active = false
                vehicles[i].node.isHidden = true
            }
        }
    }

    func freeze(characters: [CharacterRig]) {
        placeRing(characters: characters, opacity: 0.6, rate: 1)
        for i in vehicles.indices {
            vehicles[i].active = false
            vehicles[i].node.isHidden = true
        }
    }

    private func placeRing(characters: [CharacterRig], opacity: Float, rate: Float) {
        let target = characters.first { $0.name == focus }
        if let target {
            ring.simdPosition = SIMD3(target.root.simdPosition.x, 0.012, target.root.simdPosition.z)
        }
        ring.opacity += CGFloat((target == nil ? 0 : opacity) - Float(ring.opacity)) * CGFloat(rate)
        ring.isHidden = ring.opacity < 0.01
    }

    // MARK: - Building the flat

    static func build(day: Int, meterLow: Bool, time: StageTime, options: StageOptions,
                      asset: (String) throws -> ModelAsset,
                      character: (String, LightRig, Float) throws -> CharacterRig) -> StageScene {
        let mood = Mood.at(time)
        let stage = StageScene(id: StageScene.apartmentID,
                               framing: Framing(target: SIMD3(-0.35, 0.92, -0.45), from: SIMD3(1.85, 2.2, 5.4), fit: SIMD2(5.4, 2.3),
                                                fitTall: 4.7, maxDistance: 10.5, minDistance: 3.5),
                               rig: mood.rig, background: cgColor("#3a332d"))
        stage.addSun(color: mood.sunColor, intensity: mood.sun, from: SIMD3(-3.5, 7, -12), to: SIMD3(-0.6, 0, 0.6), halfSize: 5, far: 30, mapSize: options.shadowMapSize)
        let flat = Apartment()
        flat.stage = stage
        flat.shownTime = time
        stage.apartment = flat
        stage.base = mood.base
        flat.update(day: day, meterLow: meterLow)
        flat.buildRoom(stage, mood: mood, merge: options.merge, high: options.high)

        for (i, entry) in Family.members.enumerated() {
            do {
                let c = try character(entry.name, stage.rig, Float(i) * 0.21)
                let p = entry.member.position
                c.root.simdPosition = SIMD3(p.x, 0, p.y)
                c.root.simdEulerAngles = SIMD3(0, atan2(1.85 - p.x, 5.4 - p.y) * 0.75 + Family.modelYaw, 0)
                let shade = contactBlob(at: SIMD3(p.x, 0.011, p.y), radius: SIMD2(repeating: 0.36), strength: 0.45)
                stage.scene.rootNode.addChildNode(shade)
                stage.scene.rootNode.addChildNode(c.root)
                stage.characters.append(c)
            } catch {
                stageLog.error("Model \(entry.name, privacy: .public) failed to load: \(String(describing: error), privacy: .public)")
            }
        }

        /// Places a model at `position`, re-fitted to `size`.
        @discardableResult
        func place(_ name: String, size: Float, height: Bool, position: SIMD3<Float>, yaw: Float, shadow: Bool) -> SCNNode? {
            do {
                let a = try asset(name)
                let instance = a.instantiate(lit: stage.rig, castsShadow: shadow)
                let pivot = SCNNode()
                pivot.addChildNode(fitted(instance.root, document: a.document, size: size, height: height))
                pivot.simdPosition = position
                pivot.simdEulerAngles = SIMD3(0, yaw, 0)
                stage.scene.rootNode.addChildNode(pivot)
                return pivot
            } catch {
                stageLog.error("Model \(name, privacy: .public) failed to load: \(String(describing: error), privacy: .public)")
                return nil
            }
        }
        place("home/sofa", size: 2.0, height: false, position: SIMD3(-2.72, 0, -0.55), yaw: .pi / 2, shadow: true)
        place("home/tablia", size: 0.78, height: false, position: SIMD3(-0.45, 0, 0.3), yaw: 0, shadow: true)
        place("home/tv", size: 0.62, height: false, position: SIMD3(1.55, 0.62, -2.28), yaw: 0, shadow: true)
        place("home/fridge", size: 1.72, height: true, position: SIMD3(2.72, 0, -2.18), yaw: 0, shadow: true)
        place("home/gas_cylinder", size: 0.55, height: true, position: SIMD3(2.85, 0, -1.2), yaw: 0, shadow: true)
        place("home/cat", size: 0.42, height: false, position: SIMD3(-1.0, 0, 1.35), yaw: 0.6, shadow: true)
        place("street/building", size: 15, height: true, position: SIMD3(-1.4, -1.2, -15), yaw: 0, shadow: false)
        // Vehicles wait, hidden, until traffic sends one past the window.
        for (name, length, yaw, speed) in [("street/microbus", Float(5.2), Float(0), Float(6)), ("street/tuktuk", 2.6, .pi / 2, 9)] {
            guard let body = place(name, size: length, height: false, position: .zero, yaw: yaw, shadow: false) else { continue }
            let carrier = SCNNode()
            carrier.addChildNode(body)
            carrier.isHidden = true
            stage.scene.rootNode.addChildNode(carrier)
            flat.vehicles.append(Vehicle(node: carrier, speed: speed))
        }
        if options.high { stage.add(Dresser.dressing(StageScene.apartmentID), options: options) }
        // Shade where furniture meets the floor.
        for (centre, radius) in [(SIMD2<Float>(-2.72, -0.55), SIMD2<Float>(0.62, 1.25)), (SIMD2(-0.45, 0.3), SIMD2(0.55, 0.55)),
                                 (SIMD2(1.55, -2.25), SIMD2(0.85, 0.45)), (SIMD2(2.72, -2.1), SIMD2(0.55, 0.55)),
                                 (SIMD2(2.85, -1.2), SIMD2(0.3, 0.3)), (SIMD2(-1.0, 1.35), SIMD2(0.26, 0.22))] {
            stage.scene.rootNode.addChildNode(contactBlob(at: SIMD3(centre.x, 0.01, centre.y), radius: radius, strength: 0.45))
        }
        // The tube on the back wall blooms, and dust turns in the light from the window.
        let tube = Halo(position: SIMD3(0.9, 2.57, -2.44), size: SIMD2(1.8, 0.4), color: linearHex("#e8f0ff"), day: 0.1, evening: 0.26)
        // A neighbour's lamp across the light well.
        let neighbour = Halo(position: SIMD3(-0.7, 1.75, -2.75), size: SIMD2(1.2, 1.1), color: linearHex("#ffb45a"), day: 0, evening: 0.34)
        let candle = Halo(position: SIMD3(-0.45, 0.55, 0.42), size: SIMD2(0.42, 0.5), color: linearHex("#ffb04a"), day: 0, evening: 0, twinkle: 7, cut: 0.9)
        let effects = SceneEffects(halos: [tube, neighbour, candle], details: Detail.forScene(StageScene.apartmentID))
        stage.effects = effects
        stage.scene.rootNode.addChildNode(effects.node)
        var lit = MeshBuilder()
        var random = Mulberry(19)
        for row in 0..<7 {
            for column in 0..<9 where random.next() < 0.3 {
                lit.quad(SIMD3(-5.4 + Float(column), 0.2 + Float(row) * 0.85, -13.2), SIMD3(0.17, 0, 0), SIMD3(0, 0.24, 0),
                         color: SIMD4(linearHex(random.next() < 0.5 ? "#ffcf8a" : "#ffb060"), 1))
            }
        }
        let glow = lit.geometry()
        glow.materials = [flatMaterial(cgColor("#ffffff"))]
        flat.windows.geometry = glow
        flat.windows.castsShadow = false
        stage.scene.rootNode.addChildNode(flat.windows)
        flat.paintSky(mood)
        return stage
    }

    private func buildRoom(_ stage: StageScene, mood: Mood, merge: Bool, high: Bool) {
        let height: Float = 3.6, x0: Float = -3.2, x1: Float = 3.2, back: Float = -2.6, front: Float = 9
        let depthCentre = (back + front) / 2

        // Meshes are collected per material; unmerged, every piece is its own draw call.
        var buckets: [(material: SCNMaterial, mesh: MeshBuilder, shadow: Bool)] = []
        func emit(_ material: SCNMaterial, shadow: Bool = false, _ body: (inout MeshBuilder) -> Void) {
            if merge, let i = buckets.firstIndex(where: { $0.material === material && $0.shadow == shadow }) {
                body(&buckets[i].mesh)
            } else {
                var mesh = MeshBuilder()
                body(&mesh)
                buckets.append((material, mesh, shadow))
            }
        }
        func colour(_ hex: String) -> SIMD4<Float> { SIMD4(linearHex(hex), 1) }
        let paint = matteMaterial(cgColor("#ffffff"))
        func box(_ size: SIMD3<Float>, _ position: SIMD3<Float>, _ hex: String, yaw: Float = 0, shadow: Bool = false) {
            emit(paint, shadow: shadow) { $0.box(size, transform(position, yaw: yaw), color: colour(hex)) }
        }

        let wall = matteMaterial(Textures.wall(worn: !high) ?? cgColor("#e6dfcf"))
        // Unlit, so multiplying only adds the grain and stains.
        let plaster = SCNMaterial()
        plaster.lightingModel = .constant
        plaster.diffuse.contents = DetailTextures.plaster?.color
        plaster.diffuse.wrapS = .repeat
        plaster.diffuse.wrapT = .repeat
        plaster.diffuse.mipFilter = .linear
        plaster.blendMode = .multiply
        plaster.writesToDepthBuffer = false
        enum Side { case back, left, right }
        /// A wall rectangle; `a` runs along the wall and the texture is shared by all pieces.
        func wallPiece(_ a0: Float, _ a1: Float, _ y0: Float, _ y1: Float, _ side: Side) {
            let ma = (a0 + a1) / 2, my = (y0 + y1) / 2
            let half = (a1 - a0) / 2
            let up = SIMD3<Float>(0, (y1 - y0) / 2, 0)
            let centre: SIMD3<Float>, right: SIMD3<Float>
            switch side {
            case .back: centre = SIMD3(ma, my, back); right = SIMD3(half, 0, 0)
            case .left: centre = SIMD3(x0, my, ma); right = SIMD3(0, 0, -half)
            case .right: centre = SIMD3(x1, my, ma); right = SIMD3(0, 0, half)
            }
            emit(wall) { $0.quad(centre, right, up, uv: (a0 / 3, 1 - y1 / height, a1 / 3, 1 - y0 / height)) }
            if high {
                // Worn plaster laid over the paint.
                emit(plaster) { mesh in
                    let inward = side == .back ? SIMD3<Float>(0, 0, 0.004) : SIMD3<Float>(side == .left ? 0.004 : -0.004, 0, 0)
                    mesh.quad(centre + inward, right, up, uv: (a0 / 3.1, -y1 / 3.1, a1 / 3.1, -y0 / 3.1))
                }
            }
        }
        let wx0: Float = -1.65, wx1: Float = -0.25, wy0: Float = 1.0, wy1: Float = 2.3
        wallPiece(x0, wx0, 0, height, .back)
        wallPiece(wx1, x1, 0, height, .back)
        wallPiece(wx0, wx1, 0, wy0, .back)
        wallPiece(wx0, wx1, wy1, height, .back)
        wallPiece(back, front, 0, height, .left)
        wallPiece(back, 0.5, 0, height, .right)
        wallPiece(1.45, front, 0, height, .right)
        wallPiece(0.5, 1.45, 2.15, height, .right)

        // Floor tiles and ceiling.
        let tiles = matteMaterial(Textures.tiles() ?? cgColor("#d8cdb8"))
        emit(tiles) {
            $0.quad(SIMD3(0, 0, depthCentre), SIMD3((x1 - x0) / 2, 0, 0), SIMD3(0, 0, -(front - back) / 2), uv: (0, 0, 4, 7))
        }
        emit(paint) {
            $0.quad(SIMD3(0, height, depthCentre), SIMD3((x1 - x0) / 2, 0, 0), SIMD3(0, 0, (front - back) / 2), color: colour("#e4dccb"))
        }
        // The front door, ajar onto a dark corridor.
        emit(flatMaterial(cgColor("#151216"))) { $0.quad(SIMD3(x1 + 0.6, 1.075, 0.975), SIMD3(0, 0, 0.475), SIMD3(0, 1.075, 0)) }
        box(SIMD3(0.05, 2.1, 0.92), SIMD3(x1 + 0.35, 1.05, 1.01), "#6b4a33", yaw: -0.9)
        // Skirting.
        box(SIMD3(x1 - x0, 0.1, 0.03), SIMD3(0, 0.05, back + 0.015), "#5f6f66")
        box(SIMD3(0.03, 0.1, front - back), SIMD3(x0 + 0.015, 0.05, depthCentre), "#5f6f66")

        // Window frame, sill and open green shutters.
        let cx = (wx0 + wx1) / 2, cy = (wy0 + wy1) / 2, ww = wx1 - wx0, wh = wy1 - wy0, t: Float = 0.06
        for (w, h, x, y) in [(ww + t * 2, t, cx, wy0 - t / 2), (ww + t * 2, t, cx, wy1 + t / 2),
                             (t, wh, wx0 - t / 2, cy), (t, wh, wx1 + t / 2, cy), (0.035, wh, cx, cy)] {
            box(SIMD3(w, h, 0.12), SIMD3(x, y, back), "#e9e2d0")
        }
        box(SIMD3(ww + 0.3, 0.05, 0.28), SIMD3(cx, wy0 - 0.03, back + 0.1), "#d8d0bd")
        for side: Float in [-1, 1] {
            let hinge = transform(SIMD3(side < 0 ? wx0 : wx1, cy, back - 0.07), yaw: side * -1.25)
            let offset = side * ww / 4
            emit(paint) { $0.box(SIMD3(ww / 2, wh, 0.03), hinge * transform(SIMD3(offset, 0, 0)), color: colour("#3f7d5c")) }
            for i in 0..<7 {
                emit(paint) { $0.box(SIMD3(ww / 2 - 0.06, 0.02, 0.04), hinge * transform(SIMD3(offset, -0.5 + Float(i) * 0.16, 0.012)), color: colour("#2f6248")) }
            }
        }

        // Rug, TV cabinet, fluorescent tube.
        emit(matteMaterial(Textures.rug() ?? cgColor("#8e2f2a"), repeating: false)) {
            $0.quad(SIMD3(-0.4, 0.006, 0.35), SIMD3(1.35, 0, 0), SIMD3(0, 0, -0.95))
        }
        box(SIMD3(1.25, 0.6, 0.42), SIMD3(1.55, 0.3, -2.36), "#7b5536", shadow: true)
        box(SIMD3(1.3, 0.07, 0.08), SIMD3(0.9, 2.62, back + 0.05), "#d9d6cc")
        box(SIMD3(1.18, 0.045, 0.045), SIMD3(0.9, 2.57, back + 0.1), "#f4f7ff")

        // Calendar, framed photo and the prepaid meter by the door.
        emit(calendar) { $0.quad(SIMD3(-2.45, 1.75, back + 0.012), SIMD3(0.21, 0, 0), SIMD3(0, 0.26, 0)) }
        box(SIMD3(0.62, 0.46, 0.03), SIMD3(0.55, 1.85, back + 0.02), "#a07a3c")
        emit(matteMaterial(Textures.photo() ?? cgColor("#c9b48e"), repeating: false)) {
            $0.quad(SIMD3(0.55, 1.85, back + 0.037), SIMD3(0.26, 0, 0), SIMD3(0, 0.18, 0))
        }
        box(SIMD3(0.05, 0.42, 0.3), SIMD3(x1 - 0.03, 1.55, 0.05), "#c9c4b8")
        emit(meter) { $0.quad(SIMD3(x1 - 0.058, 1.62, 0.05), SIMD3(0, 0, 0.11), SIMD3(0, 0.055, 0)) }

        // Outside: sky, street and a row of blocks behind the main building.
        if let image = Textures.sky(mood.skyTop, mood.skyBottom) { sky.diffuse.contents = image }
        emit(sky) { $0.quad(SIMD3(0, 10, -40), SIMD3(45, 0, 0), SIMD3(0, 20, 0)) }
        emit(paint) { $0.quad(SIMD3(0, -1.2, -10), SIMD3(40, 0, 0), SIMD3(0, 0, -6), color: colour("#5d5853")) }
        var rnd = Mulberry(7)
        var blocks: [(position: SIMD3<Float>, size: SIMD3<Float>)] = []
        var tints: [CGColor] = []
        for i in 0..<9 {
            let w = 4 + Float(rnd.next()) * 4
            let h = 9 + Float(rnd.next()) * 14
            tints.append(warmHSL(0.08, 0.18, 0.5 + rnd.next() * 0.15))
            let x = -22 + Float(i) * 5.5 + Float(rnd.next()) * 2
            let z = -24 - Float(rnd.next()) * 6
            blocks.append((SIMD3(x, -1.2 + h / 2, z), SIMD3(w, h, 4)))
        }
        let facades = matteMaterial(Textures.blocks(tints: tints, random: &rnd) ?? tints[0], repeating: false)
        for (i, b) in blocks.enumerated() {
            let u0 = (Float(i) * 64 + 1) / (64 * 9), u1 = (Float(i + 1) * 64 - 1) / (64 * 9)
            emit(facades) { $0.box(b.size, transform(b.position), color: .one, uv: (u0, 0, u1, 1)) }
        }

        for bucket in buckets {
            let geometry = bucket.mesh.geometry()
            geometry.materials = [bucket.material]
            if bucket.material.lightingModel == .constant {
                let node = SCNNode(geometry: geometry)
                node.castsShadow = false
                if bucket.material.blendMode == .multiply { node.name = "fx" }
                stage.scene.rootNode.addChildNode(node)
            } else {
                stage.add(geometry, shadow: bucket.shadow)
                // Glazed floor tiles catch the light.
                if bucket.material === tiles { geometry.setValue(NSNumber(value: Float(0.14)), forKey: "gsSpec") }
            }
        }

        // The focus ring under whoever the card is about.
        var mesh = MeshBuilder()
        let segments = 48
        for i in 0..<segments {
            let a = Float(i) / Float(segments) * 2 * .pi, b = Float(i + 1) / Float(segments) * 2 * .pi
            let base = UInt32(mesh.positions.count)
            for (angle, radius) in [(a, Float(0.34)), (a, 0.42), (b, 0.42), (b, 0.34)] {
                mesh.positions.append(SIMD3(cos(angle) * radius, 0, sin(angle) * radius))
                mesh.normals.append(SIMD3(0, 1, 0))
                mesh.uvs.append(.zero)
                mesh.colors.append(.one)
            }
            mesh.indices += [base, base + 2, base + 1, base, base + 3, base + 2]
        }
        let green = flatMaterial(cgColor("#19c46b"))
        green.writesToDepthBuffer = false
        green.isDoubleSided = true
        let geometry = mesh.geometry()
        geometry.materials = [green]
        ring.geometry = geometry
        ring.castsShadow = false
        ring.opacity = 0
        ring.isHidden = true
        stage.scene.rootNode.addChildNode(ring)
    }
}

/// HSL for warm hues (the first sextant of the wheel), which is all the facades use.
func warmHSL(_ h: CGFloat, _ s: CGFloat, _ l: CGFloat) -> CGColor {
    let c = (1 - abs(2 * l - 1)) * s
    let x = c * (1 - abs((h * 6).truncatingRemainder(dividingBy: 2) - 1))
    let m = l - c / 2
    return CGColor(colorSpace: sRGBSpace, components: [c + m, x + m, m, 1])!
}
