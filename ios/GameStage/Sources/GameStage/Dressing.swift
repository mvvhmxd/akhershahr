import SceneKit
import simd

/// Builds the small things of a place out of simple rounded shapes, merged by surface.
struct Dresser {
    var parts: [Surface: MeshBuilder] = [:]
    var signs: [SituationTable.Sign] = []
    var random = Mulberry(29)

    mutating func roll(_ a: Float, _ b: Float) -> Float { a + Float(random.next()) * (b - a) }

    private func color(_ hex: String) -> SIMD4<Float> { SIMD4(linearHex(hex), 1) }

    // MARK: - Shapes

    /// A box with chamfered edges, so it catches light along them.
    mutating func box(_ c: SIMD3<Float>, _ size: SIMD3<Float>, _ hex: String, _ surface: Surface = .paint, yaw: Float = 0, pitch: Float = 0, roll: Float = 0, bevel: Float? = nil) {
        let h = size / 2
        let b = min(bevel ?? 0.018, h.min() * 0.6)
        let tint = color(hex)
        var m = MeshBuilder()
        let axes: [SIMD3<Float>] = [SIMD3(1, 0, 0), SIMD3(0, 1, 0), SIMD3(0, 0, 1)]
        // A vertex of the chamfered box: the corner `s`, on the face normal to axis `a`.
        func vertex(_ s: SIMD3<Float>, _ a: Int) -> SIMD3<Float> {
            var p = s * (h - SIMD3(repeating: b))
            p[a] = s[a] * h[a]
            return p
        }
        func face(_ p: [SIMD3<Float>]) {
            // Wind each polygon outwards.
            let centre = p.reduce(.zero, +) / Float(p.count)
            let outward = simd_dot(simd_cross(p[1] - p[0], p[2] - p[0]), centre) >= 0
            let q = outward ? p : p.reversed()
            for i in 1..<(q.count - 1) { m.triangle(q[0], q[i], q[i + 1], color: tint) }
        }
        for a in 0..<3 {
            let u = (a + 1) % 3, v = (a + 2) % 3
            for side: Float in [-1, 1] {
                face([(-1, -1), (1, -1), (1, 1), (-1, 1)].map { (i: (Float, Float)) in vertex(side * axes[a] + i.0 * axes[u] + i.1 * axes[v], a) })
            }
            // The four chamfers running along axis `a`.
            for (i, j): (Float, Float) in [(-1, -1), (1, -1), (1, 1), (-1, 1)] {
                let s0 = -axes[a] + i * axes[u] + j * axes[v], s1 = axes[a] + i * axes[u] + j * axes[v]
                face([vertex(s0, u), vertex(s1, u), vertex(s1, v), vertex(s0, v)])
            }
        }
        for x: Float in [-1, 1] { for y: Float in [-1, 1] { for z: Float in [-1, 1] {
            let s = SIMD3(x, y, z)
            face([vertex(s, 0), vertex(s, 1), vertex(s, 2)])
        } } }
        let q = simd_quatf(angle: yaw, axis: axes[1]) * simd_quatf(angle: pitch, axis: axes[0]) * simd_quatf(angle: roll, axis: axes[2])
        parts[surface, default: MeshBuilder()].append(m, simd_float4x4(translation: c, rotation: q, scale: .one))
    }

    /// Upright (or tipped) cylinder or cone; `at` is its centre.
    mutating func tube(_ at: SIMD3<Float>, _ radius: Float, _ height: Float, _ hex: String, _ surface: Surface = .paint, top: Float? = nil, segments: Int = 10, pitch: Float = 0, roll: Float = 0) {
        let q = simd_quatf(angle: pitch, axis: SIMD3(1, 0, 0)) * simd_quatf(angle: roll, axis: SIMD3(0, 0, 1))
        parts[surface, default: MeshBuilder()].cylinder(top ?? radius, radius, height, segments: segments, simd_float4x4(translation: at, rotation: q, scale: .one), color: color(hex))
    }

    mutating func ball(_ at: SIMD3<Float>, _ radius: Float, _ hex: String, _ surface: Surface = .paint, squash: Float = 1) {
        parts[surface, default: MeshBuilder()].sphere(radius, around: 8, down: 6, simd_float4x4(translation: at, rotation: simd_quatf(ix: 0, iy: 0, iz: 0, r: 1), scale: SIMD3(1, squash, 1)), color: color(hex))
    }

    /// A thin rod or cable between two points.
    mutating func wire(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ radius: Float, _ hex: String, _ surface: Surface = .paint) {
        let d = b - a, length = simd_length(d)
        guard length > 0.001 else { return }
        parts[surface, default: MeshBuilder()].cylinder(radius, radius, length, segments: 5,
            simd_float4x4(translation: (a + b) / 2, rotation: simd_quatf(from: SIMD3(0, 1, 0), to: d / length), scale: .one), color: color(hex))
    }

    mutating func cable(_ a: SIMD3<Float>, _ b: SIMD3<Float>, sag: Float, radius: Float = 0.012, _ hex: String = "#1a171a") {
        var previous = a
        for i in 1...8 {
            let t = Float(i) / 8
            var p = a + (b - a) * t
            p.y -= sag * 4 * t * (1 - t)
            wire(previous, p, radius, hex)
            previous = p
        }
    }

    // MARK: - Things

    mutating func teaGlass(_ at: SIMD3<Float>) {
        tube(at + SIMD3(0, 0.008, 0), 0.055, 0.012, "#e8e4da", segments: 12)
        tube(at + SIMD3(0, 0.055, 0), 0.028, 0.08, "#8c2f14", top: 0.034)
        tube(at + SIMD3(0, 0.105, 0), 0.035, 0.02, "#d8d4c8", top: 0.037)
    }

    mutating func pot(_ at: SIMD3<Float>, _ hex: String = "#b9bcc0") {
        tube(at + SIMD3(0, 0.08, 0), 0.085, 0.16, hex, .metal, top: 0.07, segments: 14)
        ball(at + SIMD3(0, 0.165, 0), 0.055, hex, .metal, squash: 0.5)
        ball(at + SIMD3(0, 0.205, 0), 0.016, "#222222")
        wire(at + SIMD3(0.075, 0.07, 0), at + SIMD3(0.17, 0.16, 0), 0.014, hex, .metal)
        cable(at + SIMD3(-0.07, 0.04, 0), at + SIMD3(-0.07, 0.15, 0), sag: 0, radius: 0.012, "#222222")
    }

    mutating func shisha(_ at: SIMD3<Float>) {
        // A round glass base, a slim brass stem with its tray and clay head, and the hose looped back up.
        tube(at + SIMD3(0, 0.015, 0), 0.085, 0.03, "#c9a14a", .metal, segments: 14)
        ball(at + SIMD3(0, 0.14, 0), 0.125, "#3a9a90", .metal, squash: 0.95)
        tube(at + SIMD3(0, 0.29, 0), 0.035, 0.09, "#3a9a90", .metal, top: 0.028)
        tube(at + SIMD3(0, 0.52, 0), 0.016, 0.4, "#d8b45a", .metal)
        ball(at + SIMD3(0, 0.45, 0), 0.032, "#d8b45a", .metal)
        tube(at + SIMD3(0, 0.71, 0), 0.085, 0.016, "#d8b45a", .metal, segments: 14)
        tube(at + SIMD3(0, 0.77, 0), 0.028, 0.09, "#9a5530", top: 0.055)
        cable(at + SIMD3(0.02, 0.38, 0.02), at + SIMD3(0.2, 0.3, 0.13), sag: 0.24, radius: 0.012, "#2a2428")
        cable(at + SIMD3(0.2, 0.3, 0.13), at + SIMD3(0.06, 0.55, 0.05), sag: 0.02, radius: 0.012, "#2a2428")
    }

    mutating func backgammon(_ at: SIMD3<Float>, yaw: Float) {
        let turn = simd_quatf(angle: yaw, axis: SIMD3(0, 1, 0))
        box(at + SIMD3(0, 0.02, 0), SIMD3(0.5, 0.035, 0.36), "#6b3f22", .wood, yaw: yaw)
        box(at + SIMD3(0, 0.04, 0), SIMD3(0.45, 0.008, 0.31), "#d9bb84", .wood, yaw: yaw)
        box(at + SIMD3(0, 0.046, 0), SIMD3(0.018, 0.006, 0.31), "#4a2a16", .wood, yaw: yaw)
        for k in 0..<6 {
            for side: Float in [-1, 1] {
                let p = turn.act(SIMD3(-0.19 + Float(k) * 0.035 + (k > 2 ? 0.17 : 0), 0, side * 0.09))
                box(at + p + SIMD3(0, 0.046, 0), SIMD3(0.018, 0.003, 0.12), k % 2 == 0 ? "#7a2e22" : "#2e4a3c", yaw: yaw, bevel: 0)
            }
        }
        for _ in 0..<9 {
            let p = turn.act(SIMD3(roll(-0.2, 0.2), 0, roll(-0.12, 0.12)))
            tube(at + p + SIMD3(0, 0.056, 0), 0.018, 0.014, random.next() < 0.5 ? "#f0e8d8" : "#1e1a18", segments: 8)
        }
        box(at + turn.act(SIMD3(0.06, 0, 0.02)) + SIMD3(0, 0.063, 0), SIMD3(repeating: 0.028), "#f7f3ea", yaw: 0.6)
    }

    mutating func stool(_ at: SIMD3<Float>, seat: String = "#7b4a2a", height: Float = 0.42) {
        box(at + SIMD3(0, height, 0), SIMD3(0.34, 0.05, 0.34), seat, .wood)
        for x: Float in [-0.13, 0.13] { for z: Float in [-0.13, 0.13] { box(at + SIMD3(x, height / 2, z), SIMD3(0.045, height, 0.045), seat, .wood) } }
    }

    mutating func crate(_ at: SIMD3<Float>, yaw: Float = 0, produce: String? = nil, width: Float = 0.5, leaf: Bool = false) {
        let turn = simd_quatf(angle: yaw, axis: SIMD3(0, 1, 0))
        for y: Float in [0.05, 0.14, 0.23] {
            for side: Float in [-1, 1] {
                box(at + turn.act(SIMD3(0, y, side * 0.17)), SIMD3(width, 0.06, 0.025), "#b98a52", .wood, yaw: yaw)
                box(at + turn.act(SIMD3(side * width / 2, y, 0)), SIMD3(0.025, 0.06, 0.34), "#a87a46", .wood, yaw: yaw)
            }
        }
        for x: Float in [-1, 1] { for z: Float in [-1, 1] { box(at + turn.act(SIMD3(x * width / 2, 0.14, z * 0.17)), SIMD3(0.045, 0.28, 0.045), "#8a5f35", .wood, yaw: yaw) } }
        if let produce {
            heap(at + SIMD3(0, 0.22, 0), produce, count: 16, spread: SIMD2(width * 0.38, 0.11), radius: 0.062)
            if leaf { heap(at + SIMD3(0, 0.28, 0), "#4f8a2e", count: 4, spread: SIMD2(width * 0.3, 0.09), radius: 0.035) }
        }
    }

    /// A pile of round things.
    mutating func heap(_ at: SIMD3<Float>, _ hex: String, count: Int, spread: SIMD2<Float>, radius: Float) {
        for i in 0..<count {
            let up = i < count * 2 / 3 ? Float(0) : radius * 1.2
            let inner: Float = up > 0 ? 0.6 : 1
            ball(at + SIMD3(roll(-1, 1) * spread.x * inner, up + roll(0, 0.02), roll(-1, 1) * spread.y * inner), radius * roll(0.85, 1.1), hex, squash: 0.92)
        }
    }

    mutating func sack(_ at: SIMD3<Float>, _ hex: String = "#c8ad7f", filling: String? = nil) {
        tube(at + SIMD3(0, 0.17, 0), 0.19, 0.34, hex, .fabric, top: 0.16, segments: 12)
        tube(at + SIMD3(0, 0.36, 0), 0.175, 0.04, hex, .fabric, top: 0.19, segments: 12)
        if let filling { ball(at + SIMD3(0, 0.36, 0), 0.155, filling, squash: 0.45) }
        else { ball(at + SIMD3(0, 0.37, 0), 0.14, hex, .fabric, squash: 0.55) }
    }

    mutating func bottles(_ at: SIMD3<Float>, count: Int, step: Float = 0.085, _ colors: [String] = ["#2f7d4a", "#c43b2c", "#e0902c", "#2f5f9a"]) {
        for i in 0..<count {
            let p = at + SIMD3(Float(i) * step, 0, roll(-0.02, 0.02))
            let hex = colors[i % colors.count]
            tube(p + SIMD3(0, 0.1, 0), 0.033, 0.2, hex, .metal, segments: 8)
            tube(p + SIMD3(0, 0.23, 0), 0.028, 0.06, hex, .metal, top: 0.012, segments: 8)
            tube(p + SIMD3(0, 0.268, 0), 0.014, 0.018, "#e8e2d4", segments: 8)
        }
    }

    mutating func boxes(_ at: SIMD3<Float>, count: Int, size: SIMD3<Float>, _ colors: [String], step: Float? = nil) {
        var x: Float = 0
        for i in 0..<count {
            let s = size * SIMD3(roll(0.8, 1.15), roll(0.75, 1.2), 1)
            box(at + SIMD3(x + s.x / 2, s.y / 2, 0), s, colors[i % colors.count], yaw: roll(-0.06, 0.06), bevel: 0.006)
            x += step ?? s.x + 0.012
        }
    }

    mutating func books(_ at: SIMD3<Float>, count: Int, yaw: Float = 0) {
        let colors = ["#2f5f9a", "#a8322a", "#2f7d4a", "#d9a53a", "#6a3f7a"]
        var y: Float = 0
        for i in 0..<count {
            let t = roll(0.025, 0.045)
            box(at + SIMD3(0, y + t / 2, 0), SIMD3(0.24, t, 0.17), colors[(i * 2 + 1) % colors.count], yaw: yaw + roll(-0.2, 0.2), bevel: 0.005)
            box(at + SIMD3(0, y + t / 2, 0.003), SIMD3(0.225, t * 0.7, 0.17), "#efe8d6", yaw: yaw, bevel: 0)
            y += t
        }
    }

    mutating func papers(_ at: SIMD3<Float>, count: Int, yaw: Float = 0) {
        for i in 0..<count {
            box(at + SIMD3(roll(-0.015, 0.015), Float(i) * 0.006 + 0.004, roll(-0.015, 0.015)), SIMD3(0.21, 0.005, 0.29), i % 4 == 3 ? "#e9d9a8" : "#f4f1e8", yaw: yaw + roll(-0.25, 0.25), bevel: 0)
        }
    }

    mutating func clock(_ at: SIMD3<Float>, radius: Float = 0.17) {
        tube(at, radius, 0.035, "#4a3426", .wood, segments: 20, pitch: .pi / 2)
        tube(at + SIMD3(0, 0, 0.022), radius * 0.86, 0.006, "#f4efe2", segments: 20, pitch: .pi / 2)
        wire(at + SIMD3(0, 0, 0.03), at + SIMD3(radius * 0.4, radius * 0.25, 0.03), 0.008, "#1a1a1a")
        wire(at + SIMD3(0, 0, 0.032), at + SIMD3(-radius * 0.1, radius * 0.66, 0.032), 0.006, "#1a1a1a")
    }

    /// A framed picture of a simple landscape: no people.
    mutating func frame(_ at: SIMD3<Float>, _ w: Float, _ h: Float, sky: String = "#9fc4d8", land: String = "#7a9a5a") {
        box(at, SIMD3(w, h, 0.035), "#7a5228", .wood)
        box(at + SIMD3(0, 0, 0.014), SIMD3(w - 0.05, h - 0.05, 0.012), "#efe6d0", bevel: 0)
        box(at + SIMD3(0, h * 0.09, 0.022), SIMD3(w - 0.1, h * 0.5 - 0.03, 0.006), sky, bevel: 0)
        box(at + SIMD3(0, -h * 0.2, 0.022), SIMD3(w - 0.1, h * 0.28, 0.008), land, bevel: 0)
        ball(at + SIMD3(w * 0.18, h * 0.16, 0.026), min(w, h) * 0.07, "#f2c14e", squash: 1)
    }

    /// A shelf board on two brackets.
    mutating func shelf(_ at: SIMD3<Float>, _ width: Float) {
        box(at, SIMD3(width, 0.035, 0.2), "#8a5f35", .wood)
        for x: Float in [-width * 0.38, width * 0.38] { box(at + SIMD3(x, -0.07, -0.06), SIMD3(0.025, 0.12, 0.04), "#3a3430", .metal) }
    }

    mutating func jars(_ at: SIMD3<Float>, count: Int, step: Float = 0.14) {
        let fill = ["#c9842e", "#8a2f22", "#6a8a3a", "#d8c08a", "#4a2a1a"]
        for i in 0..<count {
            let p = at + SIMD3(Float(i) * step, 0, 0)
            tube(p + SIMD3(0, 0.07, 0), 0.052, 0.14, fill[i % fill.count], .metal, segments: 10)
            tube(p + SIMD3(0, 0.155, 0), 0.045, 0.03, "#b8a684", .metal, segments: 10)
        }
    }

    mutating func plant(_ at: SIMD3<Float>, size: Float = 1) {
        tube(at + SIMD3(0, 0.1 * size, 0), 0.09 * size, 0.2 * size, "#b0603c", top: 0.125 * size, segments: 12)
        for _ in 0..<9 {
            let p = at + SIMD3(roll(-0.13, 0.13), roll(0.23, 0.46), roll(-0.1, 0.1)) * size
            parts[.paint, default: MeshBuilder()].icosahedron(roll(0.06, 0.1) * size, simd_float4x4(translation: p, rotation: simd_quatf(angle: roll(0, 3), axis: SIMD3(0, 1, 0)), scale: SIMD3(1, 0.7, 1)), color: color(random.next() < 0.5 ? "#3f7a35" : "#5a9444"))
        }
    }

    mutating func bucket(_ at: SIMD3<Float>, _ hex: String = "#3f7fb0") {
        tube(at + SIMD3(0, 0.13, 0), 0.11, 0.26, hex, top: 0.145, segments: 12)
        tube(at + SIMD3(0, 0.262, 0), 0.15, 0.012, hex, segments: 12)
        cable(at + SIMD3(-0.14, 0.26, 0), at + SIMD3(0.14, 0.26, 0), sag: -0.09, radius: 0.007, "#8a8a8a")
    }

    mutating func broom(_ at: SIMD3<Float>, lean: Float = 0.18) {
        wire(at + SIMD3(0, 0.2, 0), at + SIMD3(lean, 1.35, -0.08), 0.017, "#c09258", .wood)
        tube(at + SIMD3(-0.015, 0.11, 0), 0.11, 0.2, "#d2a94e", .fabric, top: 0.03, segments: 10, roll: -lean * 0.8)
        tube(at + SIMD3(0, 0.19, 0), 0.045, 0.035, "#a8322a", roll: -lean * 0.8)
    }

    mutating func slippers(_ at: SIMD3<Float>, yaw: Float, _ hex: String = "#8a3a5a") {
        let turn = simd_quatf(angle: yaw, axis: SIMD3(0, 1, 0))
        for side: Float in [-0.07, 0.07] {
            let p = at + turn.act(SIMD3(side, 0, roll(-0.03, 0.03)))
            box(p + SIMD3(0, 0.015, 0), SIMD3(0.095, 0.03, 0.22), "#3a3230", yaw: yaw, bevel: 0.012)
            box(p + turn.act(SIMD3(0, 0.045, 0.035)), SIMD3(0.1, 0.035, 0.07), hex, .fabric, yaw: yaw, bevel: 0.014)
        }
    }

    mutating func bag(_ at: SIMD3<Float>, _ hex: String, yaw: Float = 0) {
        box(at + SIMD3(0, 0.16, 0), SIMD3(0.3, 0.32, 0.16), hex, .fabric, yaw: yaw, bevel: 0.05)
        box(at + SIMD3(0, 0.11, 0.085), SIMD3(0.2, 0.14, 0.04), hex, .fabric, yaw: yaw, bevel: 0.015)
        cable(at + SIMD3(-0.08, 0.31, 0), at + SIMD3(0.08, 0.31, 0), sag: -0.08, radius: 0.012, "#2a2626")
    }

    mutating func cushion(_ at: SIMD3<Float>, _ hex: String, yaw: Float = 0, pitch: Float = 0, roll: Float = 0) {
        box(at, SIMD3(0.36, 0.32, 0.13), hex, .fabric, yaw: yaw, pitch: pitch, roll: roll, bevel: 0.06)
    }

    mutating func laundry(_ a: SIMD3<Float>, _ b: SIMD3<Float>, count: Int) {
        cable(a, b, sag: 0.08, radius: 0.008, "#2a2626")
        let colors = ["#e8c43a", "#c8402f", "#3b6a9a", "#f3f0e8", "#8a4a6a", "#4f8a5a"]
        for i in 0..<count {
            let t = (Float(i) + 0.7) / (Float(count) + 0.4)
            var p = a + (b - a) * t
            p.y -= 0.32 * t * (1 - t)
            let w = roll(0.2, 0.34), h = roll(0.3, 0.5)
            box(p + SIMD3(0, -h / 2 - 0.01, 0), SIMD3(w, h, 0.012), colors[(i * 5 + 2) % colors.count], .fabric, roll: roll(-0.07, 0.07), bevel: 0.004)
            box(p, SIMD3(0.03, 0.06, 0.03), "#b98a52", .wood)
        }
    }

    mutating func dish(_ at: SIMD3<Float>, radius: Float = 0.28, yaw: Float = -0.5) {
        let q = simd_quatf(angle: yaw, axis: SIMD3(0, 1, 0)) * simd_quatf(angle: 1.15, axis: SIMD3(1, 0, 0))
        parts[.metal, default: MeshBuilder()].cylinder(radius, radius * 0.5, radius * 0.22, segments: 14, simd_float4x4(translation: at, rotation: q, scale: .one), color: color("#d6d4cc"))
        wire(at, at + q.act(SIMD3(0, radius * 0.9, 0)), 0.01, "#55504c", .metal)
        wire(at, at + SIMD3(0, -0.3, -0.12), 0.018, "#55504c", .metal)
    }

    mutating func airConditioner(_ at: SIMD3<Float>) {
        box(at, SIMD3(0.7, 0.42, 0.3), "#dedbd2", .metal)
        tube(at + SIMD3(-0.13, 0, 0.152), 0.15, 0.012, "#77736c", .metal, segments: 16, pitch: .pi / 2)
        for k in 0..<5 { box(at + SIMD3(0.2, -0.13 + Float(k) * 0.065, 0.153), SIMD3(0.22, 0.022, 0.008), "#8a857c", bevel: 0) }
        cable(at + SIMD3(0.3, -0.2, 0.1), at + SIMD3(0.42, -0.9, -0.1), sag: 0.05)
    }

    /// Bare brick where the plaster has fallen away, stepped like a real break.
    mutating func brickPatch(_ at: SIMD3<Float>, _ w: Float, _ h: Float) {
        var y: Float = 0
        while y < h {
            let width = w * roll(0.45, 1) * (1 - abs(y / h - 0.45))
            box(at + SIMD3(roll(-0.08, 0.08), y, 0), SIMD3(max(0.12, width), 0.1, 0.012), "#98604a", .brick, bevel: 0)
            y += 0.1
        }
    }

    /// Electricity boxes, pipes and loose cables that run over old walls.
    mutating func wallServices(x: Float, z: Float, top: Float) {
        tube(SIMD3(x, top / 2, z + 0.06), 0.035, top, "#8f8a80", .metal, segments: 8)
        for y in stride(from: Float(0.5), to: top, by: 0.9) { box(SIMD3(x, y, z + 0.06), SIMD3(0.1, 0.04, 0.09), "#6a655c", .metal) }
        box(SIMD3(x + 0.28, 1.75, z + 0.06), SIMD3(0.22, 0.3, 0.09), "#c9c4b4", .metal)
        cable(SIMD3(x + 0.28, 1.9, z + 0.08), SIMD3(x + 1.6, top - 0.25, z + 0.08), sag: 0.14)
        cable(SIMD3(x + 0.28, 1.9, z + 0.08), SIMD3(x - 1.3, top - 0.1, z + 0.08), sag: 0.2)
    }

    mutating func bunting(_ a: SIMD3<Float>, _ b: SIMD3<Float>, count: Int) {
        cable(a, b, sag: 0.22, radius: 0.006, "#e8e2d4")
        let colors = ["#c8402f", "#e8c43a", "#2f7d4a", "#2f5f9a", "#f3f0e8"]
        for i in 0..<count {
            let t = (Float(i) + 0.5) / Float(count)
            var p = a + (b - a) * t
            p.y -= 0.88 * t * (1 - t)
            var m = MeshBuilder()
            let tint = color(colors[i % colors.count])
            m.triangle(SIMD3(-0.08, 0, 0), SIMD3(0, -0.17, 0), SIMD3(0.08, 0, 0), color: tint)
            m.triangle(SIMD3(0.08, 0, 0), SIMD3(0, -0.17, 0), SIMD3(-0.08, 0, 0), color: tint)
            parts[.paint, default: MeshBuilder()].append(m, transform(p))
        }
    }

    /// New writing, listed in the package's Docs for review. No prices, brands or people.
    mutating func sign(_ text: String, _ at: SIMD3<Float>, _ w: Float, _ h: Float, bg: String, fg: String = "#ffffff", border: String? = nil) {
        signs.append(SituationTable.Sign(text: text, at: [at.x, at.y, at.z], yaw: 0, size: [w, h], bg: bg, fg: fg, font: nil, border: border, pitch: nil))
    }
}

extension StageScene {
    /// Adds the dressed things; the reduced look hides them all.
    func add(_ dresser: Dresser, options: StageOptions) {
        for surface in Surface.allCases {
            guard var mesh = dresser.parts[surface] else { continue }
            if surface != .paint { mesh = mesh.boxMapped(tile: surface.tile) }
            let geometry = mesh.geometry()
            geometry.materials = [surfaceMaterial(surface)]
            let node = add(geometry, shadow: true)
            node.name = "fx"
            geometry.setValue(NSNumber(value: surface.specular), forKey: "gsSpec")
        }
        Signs.add(dresser.signs, to: self, options: options, detail: true)
    }
}
