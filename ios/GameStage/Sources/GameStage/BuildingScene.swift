import CoreGraphics
import CoreText
import SceneKit
import simd

extension StageOptions {
    /// The building shows its few models very small.
    static var building: StageOptions {
        var o = StageOptions.standard
        o.maxTexture = 256
        return o
    }
}

/// Timings and sizes, from the web game's hostConfig.ts.
enum BuildingConfig {
    static let floors = 8
    static let floorHeight: Float = 2, baseHeight: Float = 1.6, roofHeight: Float = 1.2
    static let width: Float = 9, depth: Float = 6, front: Float = 3
    static let fieldOfView: Float = 34
    static let panYaw: Float = 7 * .pi / 180, panPeriod: Float = 28
    static let bobFloors: Float = 0.35, bobPeriod: Float = 19
    static let zoomDistance: Float = 0.62
    static let zoomIn: Float = 0.9, lightAt: Float = 0.5, hold: Float = 1.7, zoomOut: Float = 1.1, flicker: Float = 0.7
    static let rushQueue = 2, rush: Float = 2.2
    static let lightFade: Float = 0.5, emptyGlow: Float = 0.32, dimLevel: Float = 0.35
    static let winnerHold: Float = 3.2, winnerZoom: Float = 0.7
    static var height: Float { baseHeight + Float(floors) * floorHeight + roofHeight }
    static func floorY(_ floor: Int) -> Float { baseHeight + (Float(floor) - 0.5) * floorHeight }
}

private func rgb(_ hex: String, _ intensity: Float = 1) -> SIMD4<Float> { SIMD4(linearHex(hex) * intensity, 1) }

private func shaded(_ mesh: MeshBuilder, lit: Bool = true, doubleSided: Bool = false) -> SCNGeometry {
    let geometry = mesh.geometry()
    geometry.materials = [flatMaterial(cgColor("#ffffff"))]
    geometry.materials[0].isDoubleSided = doubleSided
    DuskShader.apply(to: geometry, lit: lit)
    return geometry
}

private func smooth(_ x: Float) -> Float { let t = min(1, max(0, x)); return t * t * (3 - 2 * t) }
/// Ease-out with a little overshoot, so shutters swing open and settle.
private func backOut(_ x: Float) -> Float { let t = min(1, max(0, x)) - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t }
private func approach(_ value: Float, _ target: Float, _ step: Float) -> Float {
    value + max(-step, min(step, target - value))
}

/// The family building at dusk, built in code and merged into a few draw calls.
final class BuildingScene: StageScene {
    private struct Flat {
        var level: Float = 0, target: Float = 0, flicker: Float = 0
        var money: Float = 0, moneyTarget: Float = 0
        /// Shutters: 0 closed (empty flat), 1 swung open (a family lives here).
        var open: Float = 0
        var posed: Float = -1
        let glass: SCNGeometry
        let shutters = SCNNode()
        /// Soft glow around the player's own floor and the winner's.
        let halo = SCNNode()
        var openings: [(pivot: SIMD3<Float>, dir: Float, leaf: MeshBuilder, width: Float)] = []
    }

    private(set) var data: [Int: BuildingFloor] = [:]
    private var flats: [Flat] = []
    private var queue: [Int] = []
    private var moving: (floor: Int, t: Float, speed: Float, lit: Bool)?
    private var winnerVisit: (floor: Int, left: Float)?
    private var focusFloor: Int?
    private var focusY = BuildingConfig.floorY(4)
    private var focusT: Float = 0
    private var focusSpeed: Float = 1
    private var clock: Float = 0
    private var applied = false
    private var still = false

    /// Small things that move, redrawn as one mesh.
    private let lifeNode = SCNNode()
    private var life: [(Float, inout MeshBuilder) -> Void] = []
    private var tvs: [(SCNGeometry, Float)] = []
    private var lampHalo: SCNNode?
    private var stutter: Float = 0
    private var tuktuk: SCNNode?
    private var tuk: (x: Float, direction: Float, wait: Float) = (-60, 1, 3)
    private var catByShop: SCNNode?, catOnCar: SCNNode?
    private var tags: [Int: (node: SCNNode, key: String, size: CGSize)] = [:]
    /// Floors whose light has come on, so their tag may show.
    private var arrived: Set<Int> = []

    init() {
        let rig = LightRig(sky: .zero, ground: .zero, points: [], exposure: 1)
        let framing = Framing(target: .zero, from: SIMD3(0, 0, 1), fit: .one, fitTall: 1, maxDistance: 1, minDistance: 1)
        super.init(id: "building", framing: framing, rig: rig, background: cgColor("#3a2f5c"))
        cameraNode.camera?.zNear = 1
        cameraNode.camera?.zFar = 400
        buildSky()
        var solid = MeshBuilder(), glow = MeshBuilder()
        buildStreet(&solid, &glow)
        buildNeighbours(&solid, &glow)
        buildShell(&solid)
        buildGround(&solid, &glow)
        buildRoof(&solid)
        buildFlats(&solid)
        buildLife()
        scene.rootNode.addChildNode(SCNNode(geometry: shaded(solid)))
        scene.rootNode.addChildNode(SCNNode(geometry: shaded(glow, lit: false)))
        scene.rootNode.addChildNode(lifeNode)
        let dot = flatMaterial(softDot() as Any)
        dot.blendMode = .add
        dot.writesToDepthBuffer = false
        dot.readsFromDepthBuffer = false
        dot.multiply.contents = cgColor("#19c46b")
        for i in flats.indices {
            let plane = SCNPlane(width: CGFloat(BuildingConfig.width * 1.35), height: CGFloat(BuildingConfig.floorHeight * 1.9))
            plane.materials = [dot]
            flats[i].halo.geometry = plane
            flats[i].halo.simdPosition = SIMD3(0, BuildingConfig.floorY(i + 1), BuildingConfig.front + 0.3)
            flats[i].halo.castsShadow = false
            flats[i].halo.renderingOrder = 30
            flats[i].halo.isHidden = true
            scene.rootNode.addChildNode(flats[i].halo)
        }
        for i in flats.indices { paint(i) }
        redrawLife()
    }

    // MARK: - State

    func apply(_ floors: [BuildingFloor]) {
        var next: [Int: BuildingFloor] = [:]
        for f in floors where (1...BuildingConfig.floors).contains(f.floor) { next[f.floor] = f }
        let first = !applied
        applied = true
        // Only the host screen names families without marking one as "mine".
        let host = !next.values.contains { $0.isMine }
        let old = data
        data = next
        for floor in 1...BuildingConfig.floors {
            let i = floor - 1
            let new = next[floor], before = old[floor]
            guard let new, new.isLit else {
                flats[i].target = 0
                flats[i].moneyTarget = 0
                flats[i].flicker = 0
                arrived.remove(floor)
                queue.removeAll { $0 == floor }
                continue
            }
            let entering = before?.isLit != true
            let winning = new.isWinner && before?.isWinner != true
            if entering && first && host && new.name != nil {
                setLight(floor, flicker: false)
                snap(i)
            } else if entering && !first && host && new.name != nil && !new.isWinner && !still {
                queue.append(floor)
            } else if queue.contains(floor) || (moving?.floor == floor && moving?.lit == false) {
                if new.isWinner { queue.removeAll { $0 == floor }; setLight(floor, flicker: true) }
            } else {
                setLight(floor, flicker: entering || winning)
            }
            if winning && !first && !still {
                winnerVisit = (floor, BuildingConfig.zoomIn + BuildingConfig.winnerHold)
                focusFloor = floor
                focusSpeed = BuildingConfig.winnerZoom
            }
        }
        if let v = winnerVisit, next[v.floor]?.isWinner != true { winnerVisit = nil; focusFloor = nil }
        updateTags()
    }

    private func setLight(_ floor: Int, flicker: Bool) {
        guard let d = data[floor] else { return }
        let i = floor - 1
        let level: Float = d.isOffline && !d.isWinner ? BuildingConfig.dimLevel : 1
        if flicker { flats[i].flicker = BuildingConfig.flicker }
        flats[i].target = level
        flats[i].moneyTarget = d.isMine || d.isWinner ? 1 : 0
        arrived.insert(floor)
    }

    private func snap(_ i: Int) {
        flats[i].level = flats[i].target
        flats[i].money = flats[i].moneyTarget
        flats[i].flicker = 0
        flats[i].open = flats[i].target >= 0.2 ? 1 : 0
        paint(i)
    }

    override var isBusy: Bool {
        moving != nil || !queue.isEmpty || winnerVisit != nil || (focusT > 0 && focusT < 1) || (focusT > 0 && focusFloor == nil)
            || flats.contains { $0.level != $0.target || $0.flicker > 0 || $0.open != ($0.target >= 0.2 ? 1 : 0) }
    }

    /// Reduce Motion: everyone is in, nothing moves.
    override func freeze() {
        still = true
        for floor in queue + (moving.map { [$0.floor] } ?? []) { setLight(floor, flicker: false) }
        queue = []
        moving = nil
        winnerVisit = nil
        focusFloor = nil
        focusT = 0
        for i in flats.indices { snap(i) }
        updateTags()
    }

    override func advance(_ dt: Float) {
        still = false
        clock += dt
        stepMoveIn(dt)
        if var visit = winnerVisit {
            visit.left -= dt
            winnerVisit = visit.left > 0 ? visit : nil
            if visit.left <= 0 { focusFloor = nil }
        }
        let fade = dt / BuildingConfig.lightFade
        for i in flats.indices {
            var f = flats[i]
            let changing = f.level != f.target || f.money != f.moneyTarget || f.flicker > 0
            f.level = approach(f.level, f.target, fade)
            f.money = approach(f.money, f.moneyTarget, fade * 0.6)
            f.flicker = max(0, f.flicker - dt)
            let wantOpen: Float = f.target >= 0.2 && f.flicker < BuildingConfig.flicker * 0.5 ? 1 : 0
            f.open = approach(f.open, wantOpen, dt / (wantOpen > 0 ? 0.9 : 0.6))
            let moved = f.open != f.posed
            flats[i] = f
            if changing || moved { paint(i) }
        }
        let zoomRate = focusSpeed / (focusFloor != nil ? BuildingConfig.zoomIn : BuildingConfig.zoomOut)
        focusT = approach(focusT, focusFloor != nil ? 1 : 0, dt * zoomRate)
        if let focusFloor { focusY = BuildingConfig.floorY(focusFloor) }
        stepStreet(dt)
        redrawLife()
    }

    private func stepMoveIn(_ dt: Float) {
        if moving == nil, !queue.isEmpty {
            let floor = queue.removeFirst()
            let speed: Float = queue.count + 1 >= BuildingConfig.rushQueue ? BuildingConfig.rush : 1
            moving = (floor, 0, speed, false)
            focusFloor = floor
            focusSpeed = speed
        }
        guard var m = moving else { return }
        m.t += dt * m.speed
        if !m.lit && m.t >= BuildingConfig.lightAt {
            m.lit = true
            setLight(m.floor, flicker: true)
            updateTags()
        }
        if m.t >= BuildingConfig.zoomIn + BuildingConfig.hold, winnerVisit == nil {
            focusFloor = nil
            focusSpeed = m.speed
        }
        moving = m.t >= BuildingConfig.zoomIn + BuildingConfig.hold + BuildingConfig.zoomOut ? nil : m
    }

    /// Window light and shutter pose of one floor.
    private func paint(_ i: Int) {
        var f = flats[i]
        var k = f.level
        if f.flicker > 0 {
            let phase = (BuildingConfig.flicker - f.flicker) * 30
            if !(sin(phase) > -0.2 || f.flicker < 0.15) { k *= 0.15 }
        }
        // Every household has its own bulbs.
        let warmths = ["#ffc47a", "#ffe2b8", "#ff9a48", "#ffcf8c", "#f4e8d4", "#ffab5a"]
        let warm = linearHex(warmths[(i * 5 + 1) % warmths.count]), money = linearHex("#19c46b"), empty = linearHex("#6f86b0")
        let lit = warm + (money - warm) * f.money
        let on = min(1, k * 3)
        let intensity = BuildingConfig.emptyGlow * (1 - on) + k * (1.25 + f.money * 0.6)
        DuskShader.setEmission(f.glass, (empty + (lit - empty) * on) * intensity)
        let glow = StageQuality.device == .high ? f.money * min(1, k) * 0.55 : 0
        f.halo.isHidden = glow < 0.01
        f.halo.opacity = CGFloat(glow)
        if f.open != f.posed {
            let t = f.target >= 0.2 ? backOut(f.open) : smooth(f.open)
            var mesh = MeshBuilder()
            for o in f.openings {
                let swing = simd_float4x4(translation: o.pivot, rotation: simd_quatf(angle: o.dir * t * 1.95, axis: SIMD3(0, 1, 0)), scale: .one)
                mesh.append(o.leaf, swing * transform(SIMD3(-o.dir * o.width / 2, 0, 0)))
            }
            f.shutters.geometry = shaded(mesh)
            f.posed = f.open
        }
        flats[i] = f
    }

    // MARK: - Camera and tags

    override func place(size: CGSize, insets: StageInsets, time: Float) {
        let free = insets.freeRect(in: size)
        let fullH = Float(max(1, size.height))
        let w = max(80, Float(free.width)), h = max(80, Float(free.height))
        let halfTan = tan(BuildingConfig.fieldOfView * .pi / 360)
        // Height fit leaves room for the street below; width fit takes in the balconies and a sliver of each neighbour.
        let byHeight = (BuildingConfig.height * 0.5 / 0.86) / halfTan + BuildingConfig.depth / 2
        let byWidth = (BuildingConfig.width + 1.2) / (1.5 * halfTan * w / h) + BuildingConfig.depth / 2
        let z = smooth(focusT)
        let full = max(byHeight, byWidth)
        let distance = full * (1 + (BuildingConfig.zoomDistance - 1) * z)
        let t = still ? 0 : time
        let bob = sin(t / BuildingConfig.bobPeriod * 2 * .pi) * BuildingConfig.bobFloors * BuildingConfig.floorHeight * (1 - z)
        let ty = BuildingConfig.height * 0.47 * (1 - z) + focusY * z + bob
        let yaw = BuildingConfig.panYaw * sin(t / BuildingConfig.panPeriod * 2 * .pi)
        let position = SIMD3(sin(yaw) * distance, ty + 1.6 * (1 - z), cos(yaw) * distance)
        cameraNode.simdTransform = lookAt(position, SIMD3(0, ty, 0))
        let fov = 2 * atan(halfTan * fullH / h)
        let centre = SIMD2(Float(free.minX) + Float(free.width) / 2, Float(free.minY) + Float(free.height) / 2)
        cameraNode.camera?.projectionTransform = SCNMatrix4(offCentreProjection(size: size, verticalFOV: fov, centre: centre, near: 1, far: 400))

        // Tags keep a readable size in points, never taller than most of a floor.
        let focal = h / 2 / halfTan
        let back = simd_normalize(position - SIMD3(0, ty, 0))
        let base = min(24, max(12, Float(min(size.width, size.height)) * 0.022))
        for (floor, tag) in tags {
            let anchor = SIMD3<Float>(0, BuildingConfig.floorY(floor), BuildingConfig.front + 0.3)
            let depth = max(1, simd_dot(position - anchor, back))
            let scale = min(1.25, max(0.85, 34 / simd_distance(position, anchor) * 0.55))
            let points = min(base * scale * 1.75, 2 * focal / depth * 0.68)
            let perPoint = depth / focal
            tag.node.simdOrientation = cameraNode.simdOrientation
            tag.node.simdPosition = anchor
            tag.node.simdScale = SIMD3(Float(tag.size.width / tag.size.height) * points * perPoint, points * perPoint, 1)
        }
    }

    private func updateTags() {
        for floor in 1...BuildingConfig.floors {
            guard let d = data[floor], d.isLit, let name = d.name, !name.isEmpty, arrived.contains(floor) else {
                tags.removeValue(forKey: floor)?.node.removeFromParentNode()
                continue
            }
            let key = "\(name)|\(d.isWinner)"
            if tags[floor]?.key != key {
                tags.removeValue(forKey: floor)?.node.removeFromParentNode()
                guard let image = Self.tagImage(name, winner: d.isWinner) else { continue }
                let plane = SCNPlane(width: 1, height: 1)
                let material = flatMaterial(image)
                material.readsFromDepthBuffer = false
                material.writesToDepthBuffer = false
                plane.materials = [material]
                let node = SCNNode(geometry: plane)
                node.renderingOrder = 100
                scene.rootNode.addChildNode(node)
                tags[floor] = (node, key, CGSize(width: image.width, height: image.height))
            }
            tags[floor]?.node.opacity = d.isOffline && !d.isWinner ? 0.55 : 1
        }
    }

    /// A rounded name tag, as on the web host: paper and ink, or the money colour for the winner.
    static func tagImage(_ name: String, winner: Bool) -> CGImage? {
        let size: CGFloat = 56
        let font = StageFonts.font(display: false, weight: 800, size: size)
        let color = cgColor(winner ? "#ffffff" : "#2b2622")
        var line = textLine(name, font: font, color: color)
        let widest = size * 9
        if line.width > widest, let cut = CTLineCreateTruncatedLine(line, Double(widest), .end, textLine("…", font: font, color: color)) {
            line = cut
        }
        let height = size * 1.75, border = size * 0.1, shadow = size * 0.14
        let width = max(height, line.width + size * 1.6)
        return drawImage(Int(width.rounded(.up)), Int((height + shadow).rounded(.up)), opaque: false) { g in
            let body = CGRect(x: 0, y: 0, width: width, height: height)
            func capsule(_ r: CGRect) -> CGPath { CGPath(roundedRect: r, cornerWidth: r.height / 2, cornerHeight: r.height / 2, transform: nil) }
            g.setFillColor(CGColor(gray: 0, alpha: 0.45)); g.addPath(capsule(body.offsetBy(dx: 0, dy: shadow))); g.fillPath()
            g.setFillColor(cgColor(winner ? "#0a4f2b" : "#2b2622")); g.addPath(capsule(body)); g.fillPath()
            g.setFillColor(cgColor(winner ? "#19c46b" : "#f6f2ea")); g.addPath(capsule(body.insetBy(dx: border, dy: border))); g.fillPath()
            line.draw(in: g, center: CGPoint(x: width / 2, y: height / 2))
        }
    }

    // MARK: - The street

    private func node(_ geometry: SCNGeometry, at position: SIMD3<Float> = .zero) -> SCNNode {
        let n = SCNNode(geometry: geometry)
        n.simdPosition = position
        scene.rootNode.addChildNode(n)
        return n
    }

    private func buildSky() {
        let top = linearHex("#141a3a"), mid = linearHex("#3a2f5c"), horizon = linearHex("#c4705a")
        var dome = MeshBuilder()
        let around = 32, down = 24
        func vertex(_ i: Int, _ j: Int) -> (SIMD3<Float>, SIMD4<Float>) {
            let a = Float(i) / Float(around) * 2 * .pi, t = Float(j) / Float(down) * .pi
            let d = SIMD3(sin(t) * sin(a), cos(t), sin(t) * cos(a))
            let y = d.y
            let c = y > 0.18 ? mid + (top - mid) * min(1, (y - 0.18) / 0.5) : horizon + (mid - horizon) * min(1, max(0, y + 0.02) / 0.2)
            return (d * 190 - SIMD3(0, 10, 0), SIMD4(c, 1))
        }
        for j in 0..<down {
            for i in 0..<around {
                for (p, q) in [(0, 0), (1, 1), (0, 1), (0, 0), (1, 0), (1, 1)] {
                    let v = vertex(i + p, j + q)
                    dome.indices.append(UInt32(dome.positions.count))
                    dome.positions.append(v.0)
                    dome.normals.append(SIMD3(0, 1, 0))
                    dome.uvs.append(.zero)
                    dome.colors.append(v.1)
                }
            }
        }
        var stars = MeshBuilder()
        var rnd = Mulberry(3)
        for _ in 0..<260 {
            let a = Float(rnd.next()) * 2 * .pi, e = 0.25 + Float(rnd.next()) * 1.2
            stars.disc(SIMD3(cos(a) * cos(e) * 170, sin(e) * 170, sin(a) * cos(e) * 170 - 20), 0.16, segments: 4, color: rgb("#fff4e0", 0.8))
        }
        let moonAt = SIMD3<Float>(-26, 50, -120)
        var moon = MeshBuilder()
        moon.disc(moonAt, 1.7, segments: 32, color: rgb("#fff3d6"))
        for (mesh, order) in [(dome, -3), (stars, -2), (moon, -1)] {
            let geometry = shaded(mesh, lit: false, doubleSided: true)
            geometry.materials[0].writesToDepthBuffer = false
            // The sky ignores the street's fog.
            geometry.shaderModifiers = [.fragment: DuskShader.source.replacingOccurrences(of: "smoothstep(55.0, 150.0, -_surface.position.z)", with: "0.0")]
            node(geometry).renderingOrder = order
        }
        let halo = SCNPlane(width: 6.8, height: 6.8)
        halo.cornerRadius = 3.4
        halo.materials = [flatMaterial(cgColor("#fff3d6"))]
        let haloNode = node(halo, at: moonAt - SIMD3(0, 0, 0.5))
        haloNode.opacity = 0.09
        haloNode.renderingOrder = -1
    }

    private func buildStreet(_ b: inout MeshBuilder, _ g: inout MeshBuilder) {
        let front = BuildingConfig.front
        func box(_ m: inout MeshBuilder, _ color: SIMD4<Float>, _ size: SIMD3<Float>, _ at: SIMD3<Float>) {
            m.box(size, transform(at), color: color)
        }
        box(&b, rgb("#2e2924"), SIMD3(300, 0.02, 300), SIMD3(0, -0.02, 0))
        box(&b, rgb("#6e655c"), SIMD3(120, 0.18, 4.2), SIMD3(0, 0.09, front + 2.1))
        box(&b, rgb("#9a9086"), SIMD3(120, 0.2, 0.2), SIMD3(0, 0.1, front + 4.25))
        box(&b, rgb("#26252a"), SIMD3(120, 0.04, 8), SIMD3(0, 0, front + 8.3))
        for x in stride(from: Float(-40), through: 40, by: 3.2) { box(&b, rgb("#d8d2c4"), SIMD3(1.4, 0.05, 0.14), SIMD3(x, 0.02, front + 8.3)) }
        box(&b, rgb("#6e655c"), SIMD3(120, 0.18, 3), SIMD3(0, 0.09, front + 13.8))
        for x in stride(from: Float(-20), through: 20, by: 1.4) { box(&b, rgb("#5d564e"), SIMD3(0.03, 0.01, 4.2), SIMD3(x, 0.185, front + 2.1)) }
        let pole = rgb("#2b2a30")
        for x: Float in [-16, -7.2, 7.2, 16] {
            b.cylinder(0.09, 0.13, 6, segments: 8, transform(SIMD3(x, 3, front + 3.6)), color: pole)
            box(&b, pole, SIMD3(0.08, 0.08, 1.7), SIMD3(x, 6, front + 2.85))
            box(&b, pole, SIMD3(0.5, 0.14, 0.3), SIMD3(x, 5.9, front + 2.1))
            box(&g, rgb("#ffe2a0", 2.2), SIMD3(0.36, 0.06, 0.22), SIMD3(x, 5.82, front + 2.1))
        }
        for (x, color, taxi) in [(Float(-3.6), "#b8402f", false), (6.4, "#3b6a9a", false), (-13.2, "#f1efe8", true)] {
            let z = front + 5.6
            box(&b, rgb(color), SIMD3(3.2, 0.6, 1.5), SIMD3(x, 0.6, z))
            box(&b, rgb(color), SIMD3(1.8, 0.55, 1.36), SIMD3(x - 0.15, 1.17, z))
            box(&b, rgb("#1d2230"), SIMD3(1.84, 0.4, 1.38), SIMD3(x - 0.15, 1.18, z))
            box(&b, rgb(color), SIMD3(1.6, 0.06, 1.4), SIMD3(x - 0.15, 1.45, z))
            for (dx, dz): (Float, Float) in [(-1, -0.72), (1, -0.72), (-1, 0.72), (1, 0.72)] {
                b.cylinder(0.3, 0.3, 0.22, segments: 12, transform(SIMD3(x + dx, 0.3, z + dz), pitch: .pi / 2), color: rgb("#151417"))
            }
            for dz: Float in [-0.5, 0.5] {
                box(&g, rgb("#fff1c8", 1.2), SIMD3(0.04, 0.14, 0.3), SIMD3(x + 1.61, 0.7, z + dz))
                box(&g, rgb("#ff4a3a", 0.9), SIMD3(0.04, 0.12, 0.26), SIMD3(x - 1.61, 0.72, z + dz))
            }
            if taxi {
                for k in 0..<10 { box(&b, rgb(k % 2 == 1 ? "#f1efe8" : "#1a1a1a"), SIMD3(0.3, 0.12, 1.52), SIMD3(x - 1.35 + Float(k) * 0.3, 0.72, z)) }
                box(&g, rgb("#ffe8a0", 0.8), SIMD3(0.5, 0.14, 0.3), SIMD3(x - 0.15, 1.55, z))
            }
        }
        let cableY = BuildingConfig.baseHeight + 2.2 * BuildingConfig.floorHeight
        sag(&b, SIMD3(-7.2, 5.4, front + 3.6), SIMD3(-BuildingConfig.width / 2, cableY, front + 0.05), 0.8)
        sag(&b, SIMD3(7.2, 5.4, front + 3.6), SIMD3(BuildingConfig.width / 2, cableY + 1.2, front + 0.05), 0.9)
        sag(&b, SIMD3(-7.2, 5.6, front + 3.6), SIMD3(7.2, 5.6, front + 3.6), 0.7)
    }

    /// A sagging cable as a few straight pieces.
    private func sag(_ b: inout MeshBuilder, _ a: SIMD3<Float>, _ c: SIMD3<Float>, _ drop: Float, radius: Float = 0.025) {
        var previous = a
        for i in 1...8 {
            let t = Float(i) / 8
            var p = a + (c - a) * t
            p.y -= drop * 4 * t * (1 - t)
            let d = p - previous
            let q = simd_quatf(from: SIMD3(0, 1, 0), to: simd_normalize(d))
            b.cylinder(radius, radius, simd_length(d), segments: 4, simd_float4x4(translation: (p + previous) / 2, rotation: q, scale: .one), color: rgb("#141216"))
            previous = p
        }
    }

    private func buildNeighbours(_ b: inout MeshBuilder, _ g: inout MeshBuilder) {
        var rnd = Mulberry(11)
        func box(_ m: inout MeshBuilder, _ color: SIMD4<Float>, _ x: Float, _ y: Float, _ z: Float, _ w: Float, _ h: Float, _ d: Float) {
            m.box(SIMD3(w, h, d), transform(SIMD3(x, y, z)), color: color)
        }
        let blocks: [(Float, Int, Float, Float)] = [(-11.4, 7, 9.6, -1.2), (11.6, 8, 10, -1), (-21, 5, 9, -4), (21.5, 6, 9, -3.5), (-30, 9, 9, -8), (31, 7, 9, -8), (0, 6, 12, -16)]
        let walls = ["#8a6f5f", "#76675f", "#9a8070", "#6f6060"], windows = ["#ffcf8a", "#ffb870", "#a9c4ff", "#ffe0a8"]
        for (n, (x, floors, w, z)) in blocks.enumerated() {
            let h = 1.6 + Float(floors) * 2 + 0.6
            box(&b, rgb(walls[n % walls.count]), x, h / 2, z, w, h, 8)
            let fz = z + 4
            box(&b, rgb("#5a4a40"), x, h + 0.15, z, w + 0.3, 0.3, 8.3)
            if n < 2 { b.cylinder(0.6, 0.6, 1.1, segments: 12, transform(SIMD3(x + (n > 0 ? -2 : 2), h + 0.85, z - 1)), color: rgb("#d9dde0")) }
            let cols = max(2, Int((w / 2.6).rounded()))
            for r in 0..<floors {
                let base = 1.6 + Float(r) * 2, y = base + 1.05
                box(&b, rgb("#4e4038"), x, base, fz + 0.1, w, 0.1, 0.25)
                for c in 0..<cols {
                    let wx = x - w / 2 + (Float(c) + 0.5) * (w / Float(cols))
                    if rnd.next() < 0.42 {
                        let color = windows[Int(rnd.next() * 4)]
                        let intensity = Float(((0.9 + rnd.next() * 0.6) * 10).rounded() / 10)
                        box(&g, rgb(color, intensity), wx, y, fz + 0.03, 0.9, 1.05, 0.05)
                    } else {
                        box(&b, rgb("#262330"), wx, y, fz + 0.03, 0.9, 1.05, 0.05)
                    }
                    if rnd.next() < 0.3 { box(&b, rgb("#e8e6df"), wx + 0.75, y - 0.35, fz + 0.2, 0.6, 0.38, 0.4) }
                }
                if rnd.next() < 0.5 {
                    let bx = x - w / 2 + (Float(Int(rnd.next() * CGFloat(cols))) + 0.5) * (w / Float(cols))
                    box(&b, rgb("#7d6c5d"), bx, base + 0.05, fz + 0.35, 1.8, 0.1, 0.7)
                    box(&b, rgb("#2b2622"), bx, base + 0.75, fz + 0.68, 1.8, 0.05, 0.05)
                }
            }
            if abs(x) < 25 {
                if n % 2 == 0 { box(&g, rgb("#ffd9a0", 0.8), x, 0.8, fz + 0.03, w * 0.7, 1.2, 0.05) }
                else { box(&b, rgb("#8d9296"), x, 0.8, fz + 0.03, w * 0.7, 1.2, 0.05) }
            }
        }
    }

    private func buildShell(_ b: inout MeshBuilder) {
        let w = BuildingConfig.width, d = BuildingConfig.depth, front = BuildingConfig.front
        let top = BuildingConfig.baseHeight + Float(BuildingConfig.floors) * BuildingConfig.floorHeight
        let plaster = ["#d2ad7f", "#c99f72", "#d8b98e"]
        for i in 1...BuildingConfig.floors {
            let y0 = BuildingConfig.baseHeight + Float(i - 1) * BuildingConfig.floorHeight
            b.box(SIMD3(w, BuildingConfig.floorHeight, d), transform(SIMD3(0, y0 + BuildingConfig.floorHeight / 2, 0)), color: rgb(plaster[i % 3]))
            b.box(SIMD3(w + 0.24, 0.14, d + 0.24), transform(SIMD3(0, y0 + 0.07, 0)), color: rgb("#efe0c4"))
            if i % 3 == 1 { b.box(SIMD3(0.9, 0.9, 0.02), transform(SIMD3(-2.6, y0 + 0.55, front + 0.01)), color: rgb("#b8956c")) }
        }
        for sx: Float in [-1, 1] { b.box(SIMD3(0.4, top + 0.2, 0.4), transform(SIMD3(sx * (w / 2 - 0.1), (top + 0.2) / 2, front - 0.1)), color: rgb("#e2c9a2")) }
        b.box(SIMD3(w + 0.4, 0.3, d + 0.4), transform(SIMD3(0, top + 0.15, 0)), color: rgb("#b78f63"))
    }

    private func buildGround(_ b: inout MeshBuilder, _ g: inout MeshBuilder) {
        let w = BuildingConfig.width, d = BuildingConfig.depth, h = BuildingConfig.baseHeight, fz = BuildingConfig.front
        func box(_ m: inout MeshBuilder, _ color: SIMD4<Float>, _ x: Float, _ y: Float, _ z: Float, _ sx: Float, _ sy: Float, _ sz: Float) {
            m.box(SIMD3(sx, sy, sz), transform(SIMD3(x, y, z)), color: color)
        }
        box(&b, rgb("#a88c6c"), 0, h / 2, 0, w, h, d)
        box(&b, rgb("#7f6a52"), 0, 0.15, 0, w + 0.1, 0.3, d + 0.1)
        box(&g, rgb("#ffd9a0", 0.9), -2.3, 0.82, fz + 0.03, 3.6, 1.15, 0.05)
        box(&b, rgb("#8d9296"), -2.3, 1.3, fz + 0.08, 3.7, 0.32, 0.12)
        for (i, c) in ["#c8402f", "#e8a83a", "#5a8a3a", "#d65a2a"].enumerated() { box(&b, rgb(c), -3.6 + Float(i) * 0.72, 0.36, fz + 0.5, 0.6, 0.32, 0.45) }
        box(&b, rgb("#4a3426"), 2.4, 0.875, fz + 0.04, 1.3, 1.35, 0.08)
        box(&b, rgb("#c9b48f"), 2.4, 0.1, fz + 0.25, 1.7, 0.2, 0.5)
        box(&g, rgb("#ffe2a0", 2), 2.4, 1.48, fz + 0.12, 0.18, 0.24, 0.12)
        sign("بقالة الأمل", pixels: (512, 76), size: SIMD2(3.4, 0.5), at: SIMD3(-2.3, h - 0.07, fz + 0.15), background: "#1f5f8b", gain: 0.45)
        sign("١٢", pixels: (128, 72), size: SIMD2(0.62, 0.36), at: SIMD3(3.45, 1.15, fz + 0.03), background: "#1f4f7a", gain: 0.3)
    }

    private func sign(_ text: String, pixels: (Int, Int), size: SIMD2<Float>, at: SIMD3<Float>, background: String, gain: Float) {
        let w = CGFloat(pixels.0), h = CGFloat(pixels.1)
        guard let image = drawImage(pixels.0, pixels.1, { g in
            g.setFillColor(cgColor(background)); g.fill(CGRect(x: 0, y: 0, width: w, height: h))
            let inset = max(2, h * 0.05)
            g.setStrokeColor(CGColor(gray: 1, alpha: 0.6)); g.setLineWidth(inset)
            g.stroke(CGRect(x: inset, y: inset, width: w - inset * 2, height: h - inset * 2))
            textLine(text, font: StageFonts.font(display: true, weight: 400, size: (h * 0.62).rounded()), color: cgColor("#ffffff"))
                .draw(in: g, center: CGPoint(x: w / 2, y: h * 0.52))
        }) else { return }
        var mesh = MeshBuilder()
        mesh.quad(at, SIMD3(size.x / 2, 0, 0), SIMD3(0, size.y / 2, 0))
        let geometry = mesh.geometry()
        geometry.materials = [flatMaterial(image)]
        DuskShader.apply(to: geometry, gain: gain)
        _ = node(geometry)
    }

    private func buildRoof(_ b: inout MeshBuilder) {
        let top = BuildingConfig.baseHeight + Float(BuildingConfig.floors) * BuildingConfig.floorHeight + 0.3
        let w = BuildingConfig.width, d = BuildingConfig.depth, front = BuildingConfig.front
        func box(_ b: inout MeshBuilder, _ color: String, _ x: Float, _ y: Float, _ z: Float, _ sx: Float, _ sy: Float, _ sz: Float) {
            b.box(SIMD3(sx, sy, sz), transform(SIMD3(x, y, z)), color: rgb(color))
        }
        box(&b, "#9c8a70", 0, top + 0.27, front - 0.09, w, 0.55, 0.18)
        box(&b, "#9c8a70", -w / 2 + 0.09, top + 0.27, 0, 0.18, 0.55, d)
        box(&b, "#9c8a70", w / 2 - 0.09, top + 0.27, 0, 0.18, 0.55, d)
        box(&b, "#b9a888", 2.6, top + 0.8, -1.2, 2.6, 1.6, 2.2)
        box(&b, "#4a3426", 2.2, top + 0.6, -0.08, 0.7, 1.2, 0.05)
        for x: Float in [-2.6, -1.2] {
            b.cylinder(0.55, 0.55, 1, segments: 14, transform(SIMD3(x, top + 1.05, -1.4)), color: rgb("#d9dde0"))
            box(&b, "#2b2622", x, top + 0.25, -1.4, 1, 0.5, 0.9)
        }
        for (x, z, yaw): (Float, Float, Float) in [(-3.4, 1.4, 0.5), (0.6, 1.8, -0.3), (3.6, 1.6, 0.2)] {
            dish(&b, 0.5, SIMD3(x, top + 0.9, z), pitch: -1.1, yaw: yaw)
            b.cylinder(0.03, 0.03, 0.8, segments: 5, transform(SIMD3(x, top + 0.4, z)), color: rgb("#2b2622"))
        }
        let a = SIMD3<Float>(-4.2, top + 1.3, 2.6), c = SIMD3<Float>(4.2, top + 1.3, 2.6)
        sag(&b, a, c, 0.25, radius: 0.015)
        let colors = ["#e8c43a", "#c8402f", "#3b6a9a", "#f3f0e8", "#8a4a6a"]
        for i in 0..<7 {
            let t = Float(i + 1) / 8
            var p = a + (c - a) * t
            p.y -= 0.25 * 4 * t * (1 - t)
            life.append { time, mesh in
                let swing = transform(p, pitch: 0.22 * sin(time * 1.6 + Float(i) * 0.8))
                mesh.box(SIMD3(0.4, 0.5, 0.02), swing * transform(SIMD3(0, -0.26, 0)), color: rgb(colors[i % colors.count]))
            }
        }
    }

    /// A satellite dish: the cap of a sphere. One-sided, as on the web, so it is only seen from its back.
    private func dish(_ b: inout MeshBuilder, _ radius: Float, _ at: SIMD3<Float>, pitch: Float, yaw: Float) {
        let q = simd_quatf(angle: pitch, axis: SIMD3(1, 0, 0)) * simd_quatf(angle: yaw, axis: SIMD3(0, 1, 0))
        b.sphere(radius, around: 14, down: 6, polar: .pi / 2.4, simd_float4x4(translation: at, rotation: q, scale: .one), color: rgb("#d6d6d0"))
    }

    /// Each floor's flat: glass that lights, shutters, balcony and props.
    private func buildFlats(_ b: inout MeshBuilder) {
        let z = BuildingConfig.front
        var rnd = Mulberry(7)
        let shutterColors = ["#2f6b4f", "#7a4b2e", "#3f5f7a", "#2f6b4f", "#6b3f3f", "#4f6b3a", "#7a4b2e", "#3f5f7a"]
        let laundry = ["#e8c43a", "#c8402f", "#3b6a9a", "#f3f0e8", "#8a4a6a"]
        // Openings on each floor: x, width, height, sill height above the floor.
        let openings: [(Float, Float, Float, Float)] = [(-2.9, 1.15, 1.15, 0.5), (0, 1.4, 1.6, 0.06), (2.9, 1.15, 1.15, 0.5)]
        func box(_ b: inout MeshBuilder, _ color: String, _ x: Float, _ y: Float, _ z: Float, _ sx: Float, _ sy: Float, _ sz: Float) {
            b.box(SIMD3(sx, sy, sz), transform(SIMD3(x, y, z)), color: rgb(color))
        }
        for i in 1...BuildingConfig.floors {
            let y0 = BuildingConfig.baseHeight + Float(i - 1) * BuildingConfig.floorHeight
            var glass = MeshBuilder()
            var leaves: [(pivot: SIMD3<Float>, dir: Float, leaf: MeshBuilder, width: Float)] = []
            for (x, w, h, s) in openings {
                let cy = y0 + s + h / 2
                box(&b, "#2a2228", x, cy, z, w + 0.06, h + 0.06, 0.1)
                box(&b, "#5a4636", x, cy + h / 2 + 0.05, z + 0.05, w + 0.22, 0.1, 0.12)
                box(&b, "#5a4636", x - w / 2 - 0.05, cy, z + 0.05, 0.1, h + 0.1, 0.1)
                box(&b, "#5a4636", x + w / 2 + 0.05, cy, z + 0.05, 0.1, h + 0.1, 0.1)
                if s > 0.2 { box(&b, "#efe0c4", x, y0 + s - 0.04, z + 0.1, w + 0.3, 0.08, 0.22) }
                glass.quad(SIMD3(x, cy, z + 0.055), SIMD3(w / 2, 0, 0), SIMD3(0, h / 2, 0), color: rgb("#3b4256"))
                box(&b, "#5a4636", x, cy, z + 0.065, 0.05, h, 0.03)
                let leaf = Self.shutterLeaf(w / 2, h, color: rgb(shutterColors[(i - 1) % shutterColors.count]))
                for dir: Float in [-1, 1] { leaves.append((SIMD3(x + dir * (w / 2), cy, z + 0.1), dir, leaf, w / 2)) }
            }
            let geometry = shaded(glass)
            var flat = Flat(glass: geometry)
            flat.openings = leaves
            scene.rootNode.addChildNode(SCNNode(geometry: geometry))
            scene.rootNode.addChildNode(flat.shutters)
            flats.append(flat)

            let by = y0 + 0.03
            box(&b, "#b8a586", 0, by, z + 0.48, 2.6, 0.12, 0.95)
            box(&b, "#2b2622", 0, by + 0.82, z + 0.93, 2.6, 0.05, 0.05)
            for sx: Float in [-1.3, 1.3] { box(&b, "#2b2622", sx, by + 0.82, z + 0.48, 0.05, 0.05, 0.95) }
            for k in 0...12 { box(&b, "#2b2622", -1.3 + Float(k) * (2.6 / 12), by + 0.42, z + 0.93, 0.025, 0.8, 0.025) }
            for sx: Float in [-1.3, 1.3] { for k in 1..<4 { box(&b, "#2b2622", sx, by + 0.42, z + 0.93 - Float(k) * 0.22, 0.025, 0.8, 0.025) } }
            let r = rnd.next()
            if r < 0.45 {
                let ly = by + 1.55
                box(&b, "#141216", 0, ly, z + 0.86, 2.4, 0.015, 0.015)
                var cloth = MeshBuilder()
                for k in 0..<4 {
                    let width = Float(((0.3 + rnd.next() * 0.15) * 20).rounded() / 20)
                    box(&cloth, laundry[(i + k) % laundry.count], -0.9 + Float(k) * 0.6, -0.22, 0, width, 0.4, 0.02)
                }
                let phase = Float(i) * 1.7
                life.append { [cloth] time, mesh in
                    mesh.append(cloth, transform(SIMD3(0, ly, z + 0.86), pitch: 0.16 * sin(time * 1.3 + phase) + 0.06 * sin(time * 3.1 + phase)))
                }
            }
            if r > 0.3 {
                for px: Float in r > 0.7 ? [-1.15, 1.15] : [-1.15] {
                    b.cylinder(0.12, 0.09, 0.22, segments: 8, transform(SIMD3(px, by + 0.17, z + 0.8)), color: rgb("#a85a3a"))
                    b.icosahedron(0.19, transform(SIMD3(px, by + 0.4, z + 0.8)), color: rgb("#3f7a3a"))
                }
            }
            if rnd.next() < 0.7 {
                let ax: Float = rnd.next() < 0.5 ? -2.9 : 2.9
                box(&b, "#e8e6df", ax + 0.15, y0 + 0.24, z + 0.24, 0.75, 0.45, 0.42)
                box(&b, "#9a9a96", ax + 0.15, y0 + 0.24, z + 0.455, 0.6, 0.3, 0.02)
            }
            if rnd.next() < 0.35 { dish(&b, 0.28, SIMD3(1.1, by + 1.15, z + 0.9), pitch: -1.2, yaw: 0.4) }
        }
    }

    /// One shutter leaf centred on its origin: a frame with tilted slats.
    private static func shutterLeaf(_ w: Float, _ h: Float, color: SIMD4<Float>) -> MeshBuilder {
        var m = MeshBuilder()
        let t: Float = 0.05
        m.box(SIMD3(w, t, 0.05), transform(SIMD3(0, h / 2 - t / 2, 0)), color: color)
        m.box(SIMD3(w, t, 0.05), transform(SIMD3(0, -h / 2 + t / 2, 0)), color: color)
        m.box(SIMD3(t, h, 0.05), transform(SIMD3(-w / 2 + t / 2, 0, 0)), color: color)
        m.box(SIMD3(t, h, 0.05), transform(SIMD3(w / 2 - t / 2, 0, 0)), color: color)
        let n = Int((h / 0.085).rounded())
        for k in 0..<n {
            m.box(SIMD3(w - t * 2, 0.07, 0.015), transform(SIMD3(0, -h / 2 + t + (Float(k) + 0.5) * ((h - 2 * t) / Float(n)), 0), pitch: -0.5), color: color)
        }
        return m
    }

    /// Trees, lamp halos, pigeons on the parapet, a flock, and the television next door.
    private func buildLife() {
        var rnd = Mulberry(23)
        func random() -> Float { Float(rnd.next()) }
        let front = BuildingConfig.front
        var trunks = MeshBuilder()
        for (x, s): (Float, Float) in [(-10.2, 1), (10.6, 1.15), (-19, 0.9), (19.5, 1.05)] {
            let base = SIMD3<Float>(x, 0.18, front + 3.3)
            trunks.cylinder(0.1 * s, 0.16 * s, 2.6 * s, segments: 7, transform(base + SIMD3(0, 1.3 * s, 0)), color: rgb("#5a4030"))
            trunks.cylinder(0.49 * s, 0.49 * s, 0.1, segments: 10, transform(base + SIMD3(0, 0.02, 0)), color: rgb("#8a5a40"))
            var crown = MeshBuilder()
            for k in 0..<4 {
                let radius = (0.9 + random() * 0.5) * s
                let px = (random() - 0.5) * 1.4 * s, py = (0.4 + random() * 0.9) * s, pz = (random() - 0.5) * 0.9 * s
                crown.icosahedron(radius, transform(SIMD3(px, py, pz)), color: rgb(["#2f5a32", "#3a6a35", "#284d2c"][k % 3]))
            }
            let phase = random() * 6
            life.append { [crown] t, mesh in
                let q = simd_quatf(angle: 0.02 * sin(t * 0.7 + phase), axis: SIMD3(1, 0, 0))
                    * simd_quatf(angle: 0.035 * sin(t * 0.9 + phase) + 0.015 * sin(t * 2.3 + phase), axis: SIMD3(0, 0, 1))
                mesh.append(crown, simd_float4x4(translation: base + SIMD3(0, 2.4 * s, 0), rotation: q, scale: .one))
            }
        }
        _ = node(shaded(trunks))

        let glowImage = Self.glowImage()
        func halo(_ at: SIMD3<Float>, _ size: CGFloat, _ opacity: CGFloat) -> SCNNode {
            let plane = SCNPlane(width: size, height: size)
            let material = flatMaterial(glowImage as Any)
            material.blendMode = .add
            material.writesToDepthBuffer = false
            plane.materials = [material]
            let n = node(plane, at: at)
            n.opacity = opacity
            n.renderingOrder = 10
            return n
        }
        for x: Float in [-16, -7.2, 7.2, 16] { lampHalo = halo(SIMD3(x, 5.75, front + 2.1), 2.4, 0.55) }
        _ = halo(SIMD3(2.4, 1.48, front + 0.25), 1.2, 0.5)

        let top = BuildingConfig.baseHeight + Float(BuildingConfig.floors) * BuildingConfig.floorHeight + 0.85
        var pigeon = MeshBuilder()
        let grey = rgb("#7d8290")
        pigeon.sphere(0.09, around: 8, down: 6, simd_float4x4(diagonal: SIMD4(1.5, 1, 1, 1)), color: grey)
        pigeon.sphere(0.055, around: 8, down: 6, transform(SIMD3(0.13, 0.07, 0)), color: grey)
        pigeon.cylinder(0, 0.05, 0.14, segments: 4, simd_float4x4(translation: SIMD3(-0.17, 0, 0), rotation: simd_quatf(angle: .pi / 2, axis: SIMD3(0, 0, 1)), scale: .one), color: grey)
        for k in 0..<5 {
            let x0 = -3.6 + Float(k) * 1.7 + random() * 0.5
            let yaw = random() * 2 * .pi
            let phase = random() * 20, period = 4 + random() * 5
            life.append { [pigeon] t, mesh in
                let u = (t + phase).truncatingRemainder(dividingBy: period) / period
                let hop: Float = u > 0.9 ? sin((u - 0.9) / 0.1 * .pi) * 0.18 : 0
                let turned = yaw + ((t + phase) / period).rounded(.down) * 0.7
                mesh.append(pigeon, transform(SIMD3(x0 + sin((t + phase) * 0.2) * 0.25, top + 0.08 + hop, front - 0.05), yaw: turned))
            }
        }
        let dark = rgb("#1c1a26")
        for k in 0..<7 {
            let off = Float(k) * 0.55 + random() * 0.3, radius = 14 + random() * 5, height = 27 + random() * 4, flap = 7 + random() * 3
            life.append { t, mesh in
                let a = t * 0.12 + off
                let centre = SIMD3(cos(a) * radius, height + sin(t * 0.5 + Float(k)) * 0.8, -10 + sin(a) * radius * 0.5)
                let body = simd_float4x4(translation: centre, rotation: simd_quatf(angle: -a, axis: SIMD3(0, 1, 0)), scale: .one)
                let beat = sin(t * flap + Float(k)) * 0.6
                for side: Float in [1, -1] {
                    let wing = body * simd_float4x4(translation: .zero, rotation: simd_quatf(angle: side * beat, axis: SIMD3(0, 0, 1)), scale: .one)
                    func point(_ p: SIMD3<Float>) -> SIMD3<Float> { let r = wing * SIMD4(p, 1); return SIMD3(r.x, r.y, r.z) }
                    let tip = point(SIMD3(-0.55 * side, 0, 0)), lead = point(SIMD3(0, 0, -0.08)), trail = point(SIMD3(0, 0, 0.08))
                    mesh.triangle(lead, trail, tip, color: dark)
                    mesh.triangle(lead, tip, trail, color: dark)
                }
            }
        }
        for (x, y, z): (Float, Float, Float) in [(-12.6, 8.65, 2.86), (13.1, 12.65, 3.06)] {
            var mesh = MeshBuilder()
            mesh.quad(SIMD3(x, y, z), SIMD3(0.45, 0, 0), SIMD3(0, 0.525, 0), color: rgb("#000000"))
            let geometry = shaded(mesh)
            DuskShader.setEmission(geometry, linearHex("#7fa6ff"))
            _ = node(geometry)
            tvs.append((geometry, x))
        }
    }

    private static func glowImage() -> CGImage? {
        drawImage(64, 64, opaque: false) { g in
            func stop(_ a: CGFloat) -> CGColor { cgColor("#ffc27a", a) }
            let gradient = CGGradient(colorsSpace: sRGBSpace, colors: [stop(1), stop(0.45), stop(0)] as CFArray, locations: [0, 0.25, 1])!
            let c = CGPoint(x: 32, y: 32)
            g.drawRadialGradient(gradient, startCenter: c, startRadius: 0, endCenter: c, endRadius: 32, options: [])
        }
    }

    /// The stuttering lamp, the televisions, the passing tuktuk and the cats.
    private func stepStreet(_ dt: Float) {
        stutter -= dt
        if stutter < -6 - (sin(clock * 0.13) + 1) * 4 { stutter = 0.9 }
        lampHalo?.opacity = stutter > 0 && sin(clock * 47) <= 0.1 ? 0.08 : 0.55
        for (geometry, phase) in tvs {
            let n = sin(clock * 9 + phase) * 0.5 + sin(clock * 23.7 + phase * 2) * 0.3 + sin(clock * 2.1 + phase) * 0.4
            DuskShader.setEmission(geometry, linearHex("#7fa6ff") * max(0, 0.75 + n * 0.45))
        }
        catByShop?.simdEulerAngles.y += ((.pi / 2 + (sin(clock * 0.23) > 0.3 ? 0.9 : sin(clock * 0.23) < -0.5 ? -0.9 : 0)) - (catByShop?.simdEulerAngles.y ?? 0)) * min(1, dt * 1.2)
        catOnCar?.simdEulerAngles.y = 0.9 + 0.5 * sin(clock * 0.4)
        guard let tuktuk else { return }
        if tuk.wait > 0 {
            tuk.wait -= dt
            tuktuk.isHidden = true
            return
        }
        tuktuk.isHidden = false
        tuk.x += tuk.direction * 6.5 * dt
        tuktuk.simdPosition = SIMD3(tuk.x, 0.04 + abs(sin(clock * 11)) * 0.02, BuildingConfig.front + (tuk.direction > 0 ? 9.9 : 6.8))
        tuktuk.simdEulerAngles.y = tuk.direction > 0 ? .pi / 2 : -.pi / 2
        if abs(tuk.x) > 60 {
            tuk.direction = -tuk.direction
            tuk.x = -60 * tuk.direction
            tuk.wait = 6 + (sin(clock) + 1) * 5
        }
    }

    private func redrawLife() {
        var mesh = MeshBuilder()
        for draw in life { draw(clock, &mesh) }
        lifeNode.geometry = shaded(mesh)
    }

    /// The optional dressing from the game's models. A model that fails to load is left out.
    func addModels(_ asset: (String) throws -> ModelAsset) {
        func model(_ name: String, long: Float) -> SCNNode? {
            do {
                let a = try asset(name)
                let tree = a.instantiate(lit: rig, castsShadow: false).root
                tree.enumerateHierarchy { n, _ in
                    guard let g = n.geometry else { return }
                    g.materials = g.materials.map { shared in
                        let own = shared.copy() as! SCNMaterial
                        own.lightingModel = .constant
                        return own
                    }
                    DuskShader.apply(to: g)
                }
                let holder = SCNNode()
                holder.addChildNode(fitted(tree, document: a.document, size: long, height: false))
                scene.rootNode.addChildNode(holder)
                return holder
            } catch {
                stageLog.error("Street model \(name, privacy: .public) unavailable: \(String(describing: error), privacy: .public)")
                return nil
            }
        }
        let front = BuildingConfig.front
        catByShop = model("home/cat", long: 0.5)
        catByShop?.simdPosition = SIMD3(-0.7, 0.18, front + 0.75)
        catByShop?.simdEulerAngles.y = .pi / 2
        catOnCar = model("home/cat", long: 0.5)
        catOnCar?.simdPosition = SIMD3(6.2, 1.48, front + 5.6)
        catOnCar?.simdEulerAngles.y = 0.9
        let bus = model("street/microbus", long: 5.2)
        bus?.simdPosition = SIMD3(15.5, 0.02, front + 5.7)
        bus?.simdEulerAngles.y = .pi / 2
        tuktuk = model("street/tuktuk", long: 2.6)
        tuktuk?.isHidden = true
    }
}
