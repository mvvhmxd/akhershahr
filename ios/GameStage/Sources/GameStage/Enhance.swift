import CoreGraphics
import Foundation
import SceneKit
import simd

/// The time of day the flat and the streets are lit for.
public enum StageTime: Equatable, Sendable { case morning, day, evening }

/// High adds the extra light, soft shadows, glows, props and small moving details. Reduced is close to the web look.
enum StageQuality: Sendable {
    case high, reduced

    /// Low Power Mode, a hot device or an older one gets the reduced look.
    static var device: StageQuality {
        let info = ProcessInfo.processInfo
        let hot = info.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue
        // Phones with under 4 GB or fewer than six cores are five or more years old.
        let old = info.physicalMemory < 3_500_000_000 || info.activeProcessorCount < 6
        return info.isLowPowerModeEnabled || hot || old ? .reduced : .high
    }
}

/// What a scene's light is derived from, so the time of day can change on a built scene.
struct MoodBase {
    var rig: LightRig
    var sunColor: String
    var sunIntensity: Float
    var background: SIMD3<Float>
}

extension MoodBase {
    /// The base relit for a time of day; `meterLow` dims a home whose prepaid meter is running out.
    func graded(time: StageTime, meterLow: Bool) -> (rig: LightRig, sunColor: SIMD3<Float>, sunIntensity: Float, background: SIMD3<Float>) {
        var rig = rig, sun = linearHex(sunColor), intensity = sunIntensity, back = background
        switch time {
        case .morning:
            sun = sun * 0.4 + linearHex("#ffc585") * 0.6
            intensity *= 1.08
            rig.sky *= SIMD3(1.05, 1.0, 0.93)
        case .day:
            break
        case .evening:
            sun = linearHex("#ffb678")
            intensity *= 0.34
            rig.sky *= SIMD3(0.52, 0.49, 0.57)
            rig.ground *= SIMD3(0.66, 0.55, 0.47)
            for i in rig.points.indices { rig.points[i].color *= 1.7 }
            if rig.points.isEmpty {
                rig.points = [.init(position: SIMD3(1.4, 2.8, 1.4), color: linearHex("#ffb566") * 4, distance: 9, decay: 1.6)]
            }
            // A second lamp by the sofa makes a warm pool.
            rig.points.append(.init(position: SIMD3(-2.3, 1.5, -0.6), color: linearHex("#ffa650") * 2.2, distance: 4.5, decay: 1.6))
            back *= SIMD3(0.52, 0.46, 0.52)
        }
        if meterLow {
            intensity *= 0.2
            rig.sky *= SIMD3(0.3, 0.33, 0.45)
            rig.ground *= SIMD3(0.32, 0.3, 0.33)
            // The bulbs are off; a candle on the low table is what is left.
            rig.points = [.init(position: SIMD3(-0.45, 1.0, 0.55), color: linearHex("#ff9a3c") * 2.4, distance: 5.5, decay: 1.6)]
            back *= 0.6
        }
        let dim: Float = (time == .evening ? 0.6 : 1) * (meterLow ? 0.35 : 1)
        // An image-based ambient made in code: the light arriving from +x, -x, +y, -y, +z and -z.
        rig.cube = [linearHex("#ffd9ad") * 0.16 * dim, linearHex("#9db4ff") * 0.2 * dim,
                    linearHex("#eef2ff") * 0.06 * dim, linearHex("#d9a06a") * 0.22 * dim,
                    linearHex("#ffe6cc") * 0.14 * max(dim, 0.4), .zero]
        rig.key = sun
        return (rig, sun, intensity, back)
    }
}

// MARK: - Effects

/// A soft round dot: the shape of every glow, mote and puff.
func softDot() -> CGImage? {
    drawImage(64, 64, opaque: false) { g in
        let colors = [CGColor(gray: 1, alpha: 1), CGColor(gray: 1, alpha: 0.4), CGColor(gray: 1, alpha: 0)] as CFArray
        let gradient = CGGradient(colorsSpace: sRGBSpace, colors: colors, locations: [0, 0.35, 1])!
        let c = CGPoint(x: 32, y: 32)
        g.drawRadialGradient(gradient, startCenter: c, startRadius: 0, endCenter: c, endRadius: 32, options: [])
    }
}

/// A light source that blooms: lamps, lit openings and signs.
struct Halo {
    var position: SIMD3<Float>
    var size: SIMD2<Float>
    var color: SIMD3<Float>
    var day: Float
    var evening: Float
    /// Speed of a slow flicker, for strings of party bulbs.
    var twinkle: Float = 0
    /// Strength during a power cut, for candles.
    var cut: Float = 0
}

/// Small moving details.
enum Detail: Sendable {
    case steam(SIMD3<Float>)
    /// Dust turning in a shaft of light: centre and half-size of the shaft.
    case dust(SIMD3<Float>, SIMD3<Float>)
    /// Glints drifting on water: centre and half-size.
    case river(SIMD3<Float>, SIMD3<Float>)
    case exhaust(SIMD3<Float>)

    /// What suits each place.
    static func forScene(_ id: String) -> [Detail] {
        switch id {
        case StageScene.apartmentID: [.dust(SIMD3(-0.7, 1.3, -1.2), SIMD3(0.8, 0.9, 1.1))]
        case "ahwa": [.steam(SIMD3(-1.2, 1.0, -1.45)), .steam(SIMD3(1.6, 1.0, -1.3))]
        case "school": [.dust(SIMD3(1.6, 1.5, -1.6), SIMD3(0.9, 1.0, 1.0))]
        case "office": [.dust(SIMD3(-1.5, 1.6, -1.4), SIMD3(0.9, 0.9, 0.9))]
        case "stairwell": [.dust(SIMD3(0.2, 2.0, -1.0), SIMD3(0.8, 1.0, 0.8))]
        case "nile_felucca": [.river(SIMD3(0, -0.05, -6), SIMD3(8, 0, 3.5))]
        case "microbus": [.exhaust(SIMD3(-1.35, 0.4, -0.7))]
        default: []
        }
    }
}

/// The glows and particles of one scene, drawn as a single additive mesh.
final class SceneEffects {
    let node = SCNNode()
    private let halos: [Halo]
    private let details: [Detail]
    private let material: SCNMaterial
    private var clock: Float = 0
    var evening = false { didSet { redraw() } }
    /// The electricity has run out: every lamp is dark.
    var powerCut = false { didSet { if powerCut != oldValue { redraw() } } }
    /// Particles are dropped under Reduce Motion; the glows stay.
    var still = false { didSet { if still != oldValue { redraw() } } }

    init(halos: [Halo], details: [Detail]) {
        self.halos = halos
        self.details = details
        material = flatMaterial(softDot() as Any)
        material.blendMode = .add
        material.writesToDepthBuffer = false
        material.isDoubleSided = true
        node.name = "fx"
        node.castsShadow = false
        node.renderingOrder = 20
        redraw()
    }

    var isAnimated: Bool { !details.isEmpty || halos.contains { $0.twinkle > 0 } }

    func advance(_ dt: Float) {
        clock += dt
        if isAnimated { redraw() }
    }

    private func redraw() {
        var mesh = MeshBuilder()
        for (i, halo) in halos.enumerated() {
            var strength = powerCut ? halo.cut : evening ? halo.evening : halo.day
            if halo.twinkle > 0 && !still { strength *= 0.7 + 0.3 * sin(clock * halo.twinkle + Float(i) * 2.4) }
            if strength > 0.005 {
                mesh.quad(halo.position, SIMD3(halo.size.x / 2, 0, 0), SIMD3(0, halo.size.y / 2, 0), color: SIMD4(halo.color * strength, 1))
            }
        }
        if !still {
            for detail in details { draw(detail, into: &mesh) }
        }
        guard !mesh.isEmpty else { node.geometry = nil; return }
        let geometry = mesh.geometry()
        geometry.materials = [material]
        node.geometry = geometry
    }

    private func draw(_ detail: Detail, into mesh: inout MeshBuilder) {
        func dot(_ p: SIMD3<Float>, _ w: Float, _ h: Float, _ color: SIMD3<Float>) {
            mesh.quad(p, SIMD3(w / 2, 0, 0), SIMD3(0, h / 2, 0), color: SIMD4(color, 1))
        }
        var rnd = Mulberry(41)
        func random() -> Float { Float(rnd.next()) }
        switch detail {
        case .steam(let at):
            for i in 0..<7 {
                let t = (clock * 0.28 + Float(i) / 7).truncatingRemainder(dividingBy: 1)
                let size = 0.09 + t * 0.14
                dot(at + SIMD3(sin(t * 5 + Float(i)) * 0.05 * t, t * 0.42, 0), size, size * 1.3, SIMD3(repeating: 0.16 * sin(t * .pi)))
            }
        case .dust(let centre, let half):
            for _ in 0..<45 {
                let x = random() * 2 - 1, y = random() * 2 - 1, z = random() * 2 - 1, phase = random() * 6.28
                let fall = (y - clock * 0.025 + 101).truncatingRemainder(dividingBy: 2) - 1
                let p = centre + SIMD3(x * half.x + sin(clock * 0.3 + phase) * 0.06, fall * half.y, z * half.z)
                dot(p, 0.022, 0.022, linearHex("#ffe6b0") * (0.22 + 0.2 * sin(clock * 0.9 + phase)))
            }
        case .river(let centre, let half):
            for _ in 0..<90 {
                let x = random() * 2, z = random() * 2 - 1, phase = random() * 6.28
                let slide = (x + clock * 0.035 * (1 + z * 0.3)).truncatingRemainder(dividingBy: 2) - 1
                dot(centre + SIMD3(slide * half.x, 0, z * half.z), 0.34, 0.028, linearHex("#ffc9a0") * max(0, 0.5 * sin(clock * 1.4 + phase)))
            }
        case .exhaust(let at):
            for i in 0..<6 {
                let t = (clock * 0.6 + Float(i) / 6).truncatingRemainder(dividingBy: 1)
                let size = 0.1 + t * 0.35
                dot(at + SIMD3(-t * 0.6, t * 0.18, 0), size, size, SIMD3(repeating: 0.09 * (1 - t)))
            }
        }
    }
}

// MARK: - Contact shadows

/// A node that multiplies the floor darker: vertex colours are the shade (1 = untouched).
private func shadeNode(_ mesh: MeshBuilder) -> SCNNode {
    let geometry = mesh.geometry()
    let material = flatMaterial(cgColor("#ffffff"))
    material.blendMode = .multiply
    material.writesToDepthBuffer = false
    material.isDoubleSided = true
    geometry.materials = [material]
    let node = SCNNode(geometry: geometry)
    node.name = "fx"
    node.castsShadow = false
    node.renderingOrder = 5
    return node
}

extension MeshBuilder {
    /// Appends one vertex of a flat effect.
    mutating func effectVertex(_ p: SIMD3<Float>, _ color: SIMD4<Float>) -> UInt32 {
        positions.append(p)
        normals.append(SIMD3(0, 1, 0))
        uvs.append(.zero)
        colors.append(color)
        return UInt32(positions.count - 1)
    }
}

/// A soft oval of shade, darkest in the middle.
func contactBlob(at centre: SIMD3<Float>, radius: SIMD2<Float>, strength: Float) -> SCNNode {
    var mesh = MeshBuilder()
    let segments = 20
    let rings: [(Float, Float)] = [(0, strength), (0.55, strength * 0.7), (1, 0)]
    for r in 1..<rings.count {
        for i in 0..<segments {
            let a = Float(i) / Float(segments) * 2 * .pi, b = Float(i + 1) / Float(segments) * 2 * .pi
            for (angle, ring) in [(a, rings[r - 1]), (b, rings[r]), (a, rings[r]), (a, rings[r - 1]), (b, rings[r - 1]), (b, rings[r])] {
                let p = centre + SIMD3(cos(angle) * radius.x * ring.0, 0, sin(angle) * radius.y * ring.0)
                mesh.indices.append(mesh.effectVertex(p, SIMD4(SIMD3(repeating: 1 - ring.1), 1)))
            }
        }
    }
    return shadeNode(mesh)
}

/// Baked ambient occlusion for the ground: looks down on the scenery and shades the floor under whatever
/// stands on or near it, as one mesh that follows the floor's steps.
func floorOcclusion(_ meshes: [MeshBuilder]) -> SCNNode? {
    let cell: Float = 0.08, x0: Float = -7, z0: Float = -5
    let nx = 176, nz = 120
    var floor = [Float](repeating: 0, count: nx * nz)
    var shade = [Float](repeating: 0, count: nx * nz)
    func samples(_ visit: (SIMD3<Float>, Bool) -> Void) {
        for mesh in meshes {
            for t in stride(from: 0, to: mesh.indices.count, by: 3) {
                let a = mesh.positions[Int(mesh.indices[t])], b = mesh.positions[Int(mesh.indices[t + 1])], c = mesh.positions[Int(mesh.indices[t + 2])]
                if min(a.y, min(b.y, c.y)) > 1.1 { continue }
                if max(a.x, max(b.x, c.x)) < x0 || min(a.x, min(b.x, c.x)) > x0 + Float(nx) * cell { continue }
                if max(a.z, max(b.z, c.z)) < z0 || min(a.z, min(b.z, c.z)) > z0 + Float(nz) * cell { continue }
                let cross = simd_cross(b - a, c - a)
                let up = cross.y > 0.9 * simd_length(cross)
                let longest = max(simd_distance(a, b), max(simd_distance(b, c), simd_distance(c, a)))
                let n = min(160, max(1, Int((longest / cell).rounded(.up))))
                for i in 0...n {
                    for j in 0...(n - i) {
                        let u = Float(i) / Float(n), v = Float(j) / Float(n)
                        visit(a + (b - a) * u + (c - a) * v, up)
                    }
                }
            }
        }
    }
    func index(_ p: SIMD3<Float>) -> Int? {
        let i = Int(((p.x - x0) / cell).rounded(.down)), j = Int(((p.z - z0) / cell).rounded(.down))
        return i >= 0 && i < nx && j >= 0 && j < nz ? j * nx + i : nil
    }
    samples { p, up in
        if up, p.y <= 0.2, let k = index(p) { floor[k] = max(floor[k], p.y) }
    }
    samples { p, _ in
        guard let k = index(p) else { return }
        let h = p.y - floor[k]
        if h > 0.03 && h < 0.9 { shade[k] = max(shade[k], 1 - h / 0.9) }
    }
    func blur(step: Int, count: Int, lines: Int, lineStep: Int) {
        let source = shade
        for l in 0..<lines {
            for i in 0..<count {
                var sum: Float = 0
                for d in -3...3 { sum += source[l * lineStep + min(count - 1, max(0, i + d)) * step] }
                shade[l * lineStep + i * step] = sum / 7
            }
        }
    }
    for _ in 0..<2 {
        blur(step: 1, count: nx, lines: nz, lineStep: nx)
        blur(step: nx, count: nz, lines: nx, lineStep: 1)
    }
    var mesh = MeshBuilder()
    var lookup = [Int](repeating: -1, count: nx * nz)
    func vertex(_ i: Int, _ j: Int) -> UInt32 {
        let k = j * nx + i
        if lookup[k] < 0 {
            let p = SIMD3(x0 + (Float(i) + 0.5) * cell, floor[k] + 0.006, z0 + (Float(j) + 0.5) * cell)
            lookup[k] = Int(mesh.effectVertex(p, SIMD4(SIMD3(repeating: 1 - min(1, shade[k]) * 0.6), 1)))
        }
        return UInt32(lookup[k])
    }
    for j in 0..<(nz - 1) {
        for i in 0..<(nx - 1) {
            let corners = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1]
            // Skip untouched floor, and cells that straddle a kerb.
            if corners.allSatisfy({ shade[$0] < 0.03 }) { continue }
            let heights = corners.map { floor[$0] }
            if heights.max()! - heights.min()! > 0.05 { continue }
            let a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1)
            mesh.indices += [a, c, b, b, c, d]
        }
    }
    return mesh.isEmpty ? nil : shadeNode(mesh)
}

/// Groups the glowing parts of a model into lamps, so each can bloom.
func lampHalos(_ glows: [(position: SIMD3<Float>, color: SIMD3<Float>)]) -> [Halo] {
    var groups: [(lo: SIMD3<Float>, hi: SIMD3<Float>, color: SIMD3<Float>)] = []
    for glow in glows {
        if let i = groups.firstIndex(where: { simd_length(simd_max(simd_max($0.lo - glow.position, glow.position - $0.hi), .zero)) < 0.16 }) {
            groups[i].lo = simd_min(groups[i].lo, glow.position)
            groups[i].hi = simd_max(groups[i].hi, glow.position)
        } else if groups.count < 90 {
            groups.append((glow.position, glow.position, glow.color))
        }
    }
    return groups.compactMap { g in
        let extent = g.hi - g.lo
        // Large glowing panels are screens and windows, not lamps.
        guard max(extent.x, extent.y) < 0.7 else { return nil }
        let size = max(extent.x, extent.y) * 1.6 + 0.3
        return Halo(position: (g.lo + g.hi) / 2 + SIMD3(0, 0, extent.z / 2 + 0.06), size: SIMD2(size, size),
                    color: g.color / max(1, g.color.max()), day: 0.14, evening: 0.55, twinkle: extent.max() < 0.12 ? 3.5 : 0)
    }
}
