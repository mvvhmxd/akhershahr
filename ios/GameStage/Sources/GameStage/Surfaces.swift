import CoreGraphics
import Foundation
import SceneKit
import simd

/// What a surface is made of. Each has a shared tiling texture and normal map drawn in code.
enum Surface: Int, CaseIterable, Sendable {
    case paint, plaster, wood, paving, asphalt, metal, fabric, brick

    /// Metres covered by one repeat of the texture.
    var tile: Float {
        switch self {
        case .paint: 1
        case .plaster: 3.1
        case .wood: 0.9
        case .paving: 1.7
        case .asphalt: 3.2
        case .metal: 0.8
        case .fabric: 0.45
        case .brick: 0.8
        }
    }

    var specular: Float {
        switch self {
        case .paint: 0.05
        case .plaster, .fabric, .brick: 0.01
        case .wood: 0.08
        case .paving: 0.06
        case .asphalt: 0.02
        case .metal: 0.3
        }
    }

    /// What an existing part of a model is, judged by how it faces and its colour (linear).
    static func guess(normal: SIMD3<Float>, height: Float, color: SIMD4<Float>, area: Float) -> Surface {
        let c = SIMD3(color.x, color.y, color.z)
        let hi = c.max(), lo = c.min()
        let grey = hi - lo < hi * 0.22
        if normal.y > 0.9 && height < 0.25 && area > 0.3 {
            // Dark ground is road or earth; a raised light strip is pavement; indoor floors keep their own tiles.
            return hi < 0.16 ? .asphalt : height > 0.05 && grey ? .paving : .plaster
        }
        if c.x > c.y && c.y >= c.z && c.x > c.z * 2.1 && c.x > 0.015 && c.x < 0.24 && c.y < c.x * 0.72 { return .wood }
        if abs(normal.y) < 0.3 && area > 0.6 { return .plaster }
        return .paint
    }
}

/// Tiling detail textures, made once and shared by every scene.
enum DetailTextures {
    struct Pair { let color: CGImage; let normal: CGImage }

    static let plaster = make(seed: 3) { u, v, n in
        // Fine grain, a few broad faded patches and hairline wear.
        let grain = n(u, v, 64) * 0.55 + n(u, v, 24) * 0.45
        let patch = n(u, v, 4) * 0.65 + n(u, v, 9) * 0.35
        let stain = max(0, patch - 0.6) * 0.3
        return (0.975 - stain + (grain - 0.5) * 0.05, grain * 0.5 + patch * 0.3)
    }
    static let wood = make(seed: 7) { u, v, n in
        let wave = n(u, v, 3) * 3
        let grain = 0.5 + 0.5 * sin((v * 22 + wave + n(u, v, 16) * 0.8) * 2 * .pi)
        let board: Float = (v * 4).truncatingRemainder(dividingBy: 1) < 0.025 ? 0.72 : 1
        return ((0.86 + grain * 0.14 + (n(u, v, 40) - 0.5) * 0.06) * board, grain * 0.25 + (board < 1 ? 0 : 0.6))
    }
    static let paving = make(seed: 11) { u, v, n in
        let x = (u * 4).truncatingRemainder(dividingBy: 1), y = (v * 4).truncatingRemainder(dividingBy: 1)
        let seam = min(min(x, 1 - x), min(y, 1 - y)) < 0.018
        let slab = n((u * 4).rounded(.down) / 4, (v * 4).rounded(.down) / 4, 4)
        let grime = max(0, n(u, v, 6) - 0.55) * 0.35
        let base: Float = seam ? 0.74 : 0.93 + (slab - 0.5) * 0.12 + (n(u, v, 64) - 0.5) * 0.07
        return (base - grime, seam ? 0 : 0.7 + n(u, v, 48) * 0.15)
    }
    static let asphalt = make(seed: 13) { u, v, n in
        let speck = n(u, v, 96)
        return (0.93 + (speck - 0.5) * 0.12 + (n(u, v, 5) - 0.5) * 0.1, speck * 0.22)
    }
    static let metal = make(seed: 17) { u, v, n in
        let brush = n(u * 0.12, v, 64)
        let wear = max(0, n(u, v, 7) - 0.62) * 0.45
        return (0.95 + (brush - 0.5) * 0.08 - wear, brush * 0.25)
    }
    static let fabric = make(seed: 19) { u, v, n in
        let weave = 0.5 + 0.25 * (sin(u * 40 * 2 * .pi) + sin(v * 40 * 2 * .pi))
        return (0.9 + weave * 0.1 + (n(u, v, 24) - 0.5) * 0.08, weave * 0.5)
    }

    static let brick = make(seed: 23) { u, v, n in
        let row = (v * 8).rounded(.down)
        let x = (u * 4 + (row.truncatingRemainder(dividingBy: 2)) * 0.5).truncatingRemainder(dividingBy: 1)
        let y = (v * 8).truncatingRemainder(dividingBy: 1)
        let mortar = min(x, 1 - x) < 0.04 || min(y, 1 - y) < 0.09
        let value: Float = mortar ? 1 : 0.78 + (n(u, v, 16) - 0.5) * 0.24 + (n(u, v, 64) - 0.5) * 0.1
        return (value, mortar ? 0.15 : 0.8 + n(u, v, 32) * 0.2)
    }

    static func pair(_ surface: Surface) -> Pair? {
        switch surface {
        case .paint: nil
        case .plaster: plaster
        case .wood: wood
        case .paving: paving
        case .asphalt: asphalt
        case .metal: metal
        case .fabric: fabric
        case .brick: brick
        }
    }

    /// Evaluates `f` (brightness, height) on a 256-pixel tile; `n(u, v, cells)` is noise that wraps.
    private static func make(seed: UInt32, _ f: (Float, Float, (Float, Float, Int) -> Float) -> (Float, Float)) -> Pair? {
        let size = 256
        var rnd = Mulberry(seed)
        let table = (0..<4096).map { _ in Float(rnd.next()) }
        func noise(_ u: Float, _ v: Float, _ cells: Int) -> Float {
            let x = u * Float(cells), y = v * Float(cells)
            let x0 = Int(x.rounded(.down)), y0 = Int(y.rounded(.down))
            let fx = x - Float(x0), fy = y - Float(y0)
            func at(_ i: Int, _ j: Int) -> Float { table[((((j % cells) + cells) % cells) * 131 + (((i % cells) + cells) % cells) * 7 + cells) & 4095] }
            let sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
            let a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx
            let b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx
            return a + (b - a) * sy
        }
        var color = [UInt8](repeating: 255, count: size * size * 4)
        var height = [Float](repeating: 0, count: size * size)
        for y in 0..<size {
            for x in 0..<size {
                let (value, h) = f(Float(x) / Float(size), Float(y) / Float(size), noise)
                let byte = UInt8(min(1, max(0, value)) * 255)
                let k = y * size + x
                color[k * 4] = byte; color[k * 4 + 1] = byte; color[k * 4 + 2] = byte
                height[k] = h
            }
        }
        var normal = [UInt8](repeating: 255, count: size * size * 4)
        for y in 0..<size {
            for x in 0..<size {
                let dx = height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]
                let dy = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]
                let n = simd_normalize(SIMD3(-dx * 1.6, -dy * 1.6, 1))
                let k = (y * size + x) * 4
                normal[k] = UInt8((n.x * 0.5 + 0.5) * 255)
                normal[k + 1] = UInt8((n.y * 0.5 + 0.5) * 255)
                normal[k + 2] = UInt8((n.z * 0.5 + 0.5) * 255)
            }
        }
        func image(_ bytes: [UInt8]) -> CGImage? {
            guard let provider = CGDataProvider(data: Data(bytes) as CFData) else { return nil }
            return CGImage(width: size, height: size, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: size * 4, space: sRGBSpace,
                           bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: provider,
                           decode: nil, shouldInterpolate: true, intent: .defaultIntent)
        }
        guard let c = image(color), let n = image(normal) else { return nil }
        return Pair(color: c, normal: n)
    }
}

/// A material for `surface`, tinted by vertex colours. `restyle` turns the detail off for the reduced look.
func surfaceMaterial(_ surface: Surface, doubleSided: Bool = false) -> SCNMaterial {
    let m = matteMaterial(cgColor("#ffffff"), doubleSided: doubleSided)
    if DetailTextures.pair(surface) != nil {
        m.name = "detail:\(surface.rawValue)"
        m.normal.wrapS = .repeat
        m.normal.wrapT = .repeat
        m.normal.mipFilter = .linear
        m.normal.maxAnisotropy = 8
        showDetail(m, true)
    }
    return m
}

func showDetail(_ material: SCNMaterial, _ on: Bool) {
    guard let name = material.name, name.hasPrefix("detail:"), let raw = Int(name.dropFirst(7)),
          let surface = Surface(rawValue: raw), let pair = DetailTextures.pair(surface) else { return }  
    material.diffuse.contents = on ? pair.color : cgColor("#ffffff")
    // The texture averages a little under white.
    material.diffuse.intensity = on ? 1.08 : 1
    material.normal.contents = on ? pair.normal : nil
}

extension MeshBuilder {
    mutating func add(_ other: MeshBuilder, vertex k: Int) {
        indices.append(UInt32(positions.count))
        positions.append(other.positions[k])
        normals.append(other.normals[k])
        uvs.append(other.uvs[k])
        colors.append(other.colors[k])
    }

    /// Unshares every triangle and lays texture coordinates on it from the side it mostly faces.
    func boxMapped(tile: Float) -> MeshBuilder {
        var out = MeshBuilder()
        for t in stride(from: 0, to: indices.count, by: 3) {
            let i = [Int(indices[t]), Int(indices[t + 1]), Int(indices[t + 2])]
            let n = abs(simd_cross(positions[i[1]] - positions[i[0]], positions[i[2]] - positions[i[0]]))
            for k in i {
                let p = positions[k]
                let uv = n.y >= n.x && n.y >= n.z ? SIMD2(p.x, p.z) : n.x >= n.z ? SIMD2(p.z, -p.y) : SIMD2(p.x, -p.y)
                out.indices.append(UInt32(out.positions.count))
                out.positions.append(p)
                out.normals.append(normals[k])
                out.uvs.append(uv / tile)
                out.colors.append(colors[k])
            }
        }
        return out
    }

    /// Splits by surface so each part gets its own texture.
    func bySurface() -> [(Surface, MeshBuilder)] {
        var parts = [Surface: MeshBuilder]()
        for t in stride(from: 0, to: indices.count, by: 3) {
            let i = [Int(indices[t]), Int(indices[t + 1]), Int(indices[t + 2])]
            let cross = simd_cross(positions[i[1]] - positions[i[0]], positions[i[2]] - positions[i[0]])
            let length = simd_length(cross)
            let normal = length > 0 ? cross / length : SIMD3<Float>(0, 1, 0)
            let surface = Surface.guess(normal: normal, height: positions[i[0]].y, color: colors[i[0]], area: length / 2)
            for k in i {
                // Appended in place: copying the part out and back would make this quadratic.
                parts[surface, default: MeshBuilder()].add(self, vertex: k)
            }
        }
        return Surface.allCases.compactMap { s in parts[s].map { (s, s == .paint ? $0 : $0.boxMapped(tile: s.tile)) } }
    }
}
