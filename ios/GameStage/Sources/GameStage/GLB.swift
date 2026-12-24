import Foundation
import simd

/// A parsed binary glTF 2.0 file: plain values, safe to hand between threads.
struct GLBDocument: Sendable {
    struct Node: Sendable {
        var name: String
        var children: [Int]
        var translation: SIMD3<Float>
        var rotation: simd_quatf
        var scale: SIMD3<Float>
        var mesh: Int?
        var skin: Int?
    }
    struct Primitive: Sendable {
        var positions: [SIMD3<Float>]
        var normals: [SIMD3<Float>]?
        var uvs: [SIMD2<Float>]?
        /// Linear RGBA.
        var colors: [SIMD4<Float>]?
        var indices: [UInt32]
        var joints: [SIMD4<UInt16>]?
        var weights: [SIMD4<Float>]?
        var material: Int?
    }
    struct Material: Sendable {
        var baseColor = SIMD4<Float>(1, 1, 1, 1)
        var image: Int?
        var metallic: Float = 1
        var roughness: Float = 1
        /// Linear, already multiplied by KHR_materials_emissive_strength.
        var emissive = SIMD3<Float>(0, 0, 0)
        var doubleSided = false
    }
    struct Skin: Sendable {
        var joints: [Int]
        var inverseBind: [simd_float4x4]
    }
    enum Path: String, Sendable { case translation, rotation, scale }
    struct Channel: Sendable {
        var node: Int
        var path: Path
        var step: Bool
        var times: [Float]
        var values: [SIMD4<Float>]
    }
    struct Animation: Sendable {
        var name: String
        var channels: [Channel]
        var duration: Float
    }

    var nodes: [Node]
    var roots: [Int]
    var meshes: [[Primitive]]
    var materials: [Material]
    /// Encoded image files (JPEG/PNG), decoded later at the size the screen needs.
    var images: [Data]
    var skins: [Skin]
    var animations: [Animation]
}

struct GLBError: Error, CustomStringConvertible {
    let description: String
    init(_ d: String) { description = d }
}

// MARK: - JSON shape

private struct JRoot: Decodable {
    struct Scene: Decodable { var nodes: [Int]? }
    struct Node: Decodable {
        var name: String?, children: [Int]?, translation: [Float]?, rotation: [Float]?, scale: [Float]?, matrix: [Float]?
        var mesh: Int?, skin: Int?
    }
    struct Prim: Decodable { var attributes: [String: Int]; var indices: Int?; var material: Int?; var mode: Int? }
    struct Mesh: Decodable { var primitives: [Prim] }
    struct TexRef: Decodable { var index: Int }
    struct PBR: Decodable { var baseColorFactor: [Float]?; var baseColorTexture: TexRef?; var metallicFactor: Float?; var roughnessFactor: Float? }
    struct Strength: Decodable { var emissiveStrength: Float? }
    struct Ext: Decodable { var KHR_materials_emissive_strength: Strength? }
    struct Material: Decodable { var pbrMetallicRoughness: PBR?; var emissiveFactor: [Float]?; var doubleSided: Bool?; var extensions: Ext? }
    struct Texture: Decodable { var source: Int? }
    struct Image: Decodable { var bufferView: Int? }
    struct Accessor: Decodable {
        var bufferView: Int?, byteOffset: Int?, componentType: Int, count: Int, type: String, normalized: Bool?
    }
    struct View: Decodable { var byteOffset: Int?; var byteLength: Int; var byteStride: Int? }
    struct Skin: Decodable { var joints: [Int]; var inverseBindMatrices: Int? }
    struct Sampler: Decodable { var input: Int; var output: Int; var interpolation: String? }
    struct Target: Decodable { var node: Int?; var path: String }
    struct Channel: Decodable { var sampler: Int; var target: Target }
    struct Animation: Decodable { var name: String?; var channels: [Channel]; var samplers: [Sampler] }

    var scene: Int?, scenes: [Scene]?, nodes: [Node]?, meshes: [Mesh]?, materials: [Material]?
    var textures: [Texture]?, images: [Image]?, accessors: [Accessor]?, bufferViews: [View]?
    var skins: [Skin]?, animations: [Animation]?
}

private extension Array {
    func at(_ i: Int, _ what: String) throws -> Element {
        guard indices.contains(i) else { throw GLBError("\(what) index \(i) out of range") }
        return self[i]
    }
}

// MARK: - Reader

private struct Reader {
    let json: JRoot
    let bin: Data

    func viewData(_ i: Int) throws -> (Data, Int?) {
        let v = try (json.bufferViews ?? []).at(i, "bufferView")
        let start = v.byteOffset ?? 0
        guard start >= 0, v.byteLength >= 0, start <= bin.count - v.byteLength else { throw GLBError("bufferView past end of buffer") }
        return (bin.subdata(in: (bin.startIndex + start)..<(bin.startIndex + start + v.byteLength)), v.byteStride)
    }

    /// Reads an accessor as rows of up to `limit` floats, applying the normalisation rules.
    func rows(_ index: Int, _ body: (_ row: Int, _ values: UnsafeMutableBufferPointer<Float>) -> Void) throws -> (count: Int, width: Int) {
        let a = try (json.accessors ?? []).at(index, "accessor")
        let widths = ["SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16]
        let sizes = [5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4]
        guard let width = widths[a.type], let size = sizes[a.componentType], let view = a.bufferView else {
            throw GLBError("unsupported accessor")
        }
        let (data, stride) = try viewData(view)
        let step = stride ?? size * width
        let offset = a.byteOffset ?? 0
        guard a.count >= 0, step > 0, offset >= 0,
              a.count == 0 || (a.count - 1) <= (data.count - offset - size * width) / step, data.count >= offset + (a.count == 0 ? 0 : size * width) else {
            throw GLBError("accessor past end of view")
        }
        let normalized = a.normalized ?? false
        var values = [Float](repeating: 0, count: 16)
        data.withUnsafeBytes { raw in
            for r in 0..<a.count {
                for c in 0..<width {
                    let p = offset + r * step + c * size
                    let v: Float
                    switch a.componentType {
                    case 5126: v = raw.loadUnaligned(fromByteOffset: p, as: Float.self)
                    case 5125: v = Float(raw.loadUnaligned(fromByteOffset: p, as: UInt32.self))
                    case 5123: let x = Float(raw.loadUnaligned(fromByteOffset: p, as: UInt16.self)); v = normalized ? x / 65535 : x
                    case 5122: let x = Float(raw.loadUnaligned(fromByteOffset: p, as: Int16.self)); v = normalized ? max(x / 32767, -1) : x
                    case 5121: let x = Float(raw.loadUnaligned(fromByteOffset: p, as: UInt8.self)); v = normalized ? x / 255 : x
                    default: let x = Float(raw.loadUnaligned(fromByteOffset: p, as: Int8.self)); v = normalized ? max(x / 127, -1) : x
                    }
                    values[c] = v
                }
                values.withUnsafeMutableBufferPointer { body(r, $0) }
            }
        }
        return (a.count, width)
    }

    func vec4s(_ i: Int, fill: Float = 0) throws -> [SIMD4<Float>] {
        var out: [SIMD4<Float>] = []
        let width = try (json.accessors ?? []).at(i, "accessor").type
        let n = width == "SCALAR" ? 1 : width == "VEC2" ? 2 : width == "VEC3" ? 3 : 4
        _ = try rows(i) { _, v in
            var r = SIMD4<Float>(0, 0, 0, fill)
            for c in 0..<n { r[c] = v[c] }
            out.append(r)
        }
        return out
    }

    func finite(_ v: [SIMD4<Float>]) throws -> [SIMD4<Float>] {
        guard v.allSatisfy({ $0.x.isFinite && $0.y.isFinite && $0.z.isFinite && $0.w.isFinite }) else { throw GLBError("non-finite values") }
        return v
    }

    func vec3s(_ i: Int) throws -> [SIMD3<Float>] { try finite(vec4s(i)).map { SIMD3($0.x, $0.y, $0.z) } }
}

extension GLBDocument {
    init(contentsOf url: URL) throws {
        try self.init(data: Data(contentsOf: url, options: .mappedIfSafe))
    }

    init(data: Data) throws {
        func u32(_ o: Int) throws -> Int {
            guard o >= 0, o + 4 <= data.count else { throw GLBError("truncated file") }
            return data.withUnsafeBytes { Int($0.loadUnaligned(fromByteOffset: o, as: UInt32.self)) }
        }
        guard try u32(0) == 0x4654_6C67, try u32(4) == 2 else { throw GLBError("not a glTF 2.0 binary") }
        let jsonLength = try u32(12)
        guard try u32(16) == 0x4E4F_534A, 20 + jsonLength <= data.count else { throw GLBError("bad JSON chunk") }
        let base = data.startIndex
        let json = try JSONDecoder().decode(JRoot.self, from: data.subdata(in: (base + 20)..<(base + 20 + jsonLength)))
        var bin = Data()
        let next = 20 + jsonLength
        if next + 8 <= data.count {
            let length = try u32(next)
            guard next + 8 + length <= data.count else { throw GLBError("bad BIN chunk") }
            bin = data.subdata(in: (base + next + 8)..<(base + next + 8 + length))
        }
        let r = Reader(json: json, bin: bin)

        let jnodes = json.nodes ?? []
        nodes = try jnodes.enumerated().map { i, n in
            var t = SIMD3<Float>(0, 0, 0), s = SIMD3<Float>(1, 1, 1)
            var q = simd_quatf(ix: 0, iy: 0, iz: 0, r: 1)
            if let m = n.matrix, m.count == 16 {
                let cols = (0..<4).map { SIMD4<Float>(m[$0 * 4], m[$0 * 4 + 1], m[$0 * 4 + 2], m[$0 * 4 + 3]) }
                t = SIMD3(cols[3].x, cols[3].y, cols[3].z)
                let a = cols[0..<3].map { SIMD3<Float>($0.x, $0.y, $0.z) }
                s = SIMD3(simd_length(a[0]), simd_length(a[1]), simd_length(a[2]))
                if s.min() > 0 { q = simd_quatf(simd_float3x3(a[0] / s.x, a[1] / s.y, a[2] / s.z)) }
            }
            if let v = n.translation, v.count == 3 { t = SIMD3(v[0], v[1], v[2]) }
            if let v = n.scale, v.count == 3 { s = SIMD3(v[0], v[1], v[2]) }
            if let v = n.rotation, v.count == 4 { q = simd_quatf(ix: v[0], iy: v[1], iz: v[2], r: v[3]) }
            for c in n.children ?? [] where !jnodes.indices.contains(c) { throw GLBError("child index out of range") }
            return Node(name: n.name ?? "node\(i)", children: n.children ?? [], translation: t, rotation: q, scale: s, mesh: n.mesh, skin: n.skin)
        }
        // A node with two parents (or a cycle) would recurse forever later on.
        var parents = [Int](repeating: 0, count: nodes.count)
        for n in nodes { for c in n.children { parents[c] += 1 } }
        guard parents.allSatisfy({ $0 <= 1 }) else { throw GLBError("node hierarchy is not a tree") }
        let sceneNodes = try json.scenes.map { try $0.at(json.scene ?? 0, "scene").nodes ?? [] }
        roots = sceneNodes ?? parents.indices.filter { parents[$0] == 0 }
        for i in roots where !nodes.indices.contains(i) || parents[i] != 0 { throw GLBError("bad scene root") }

        materials = try (json.materials ?? []).map { m in
            var out = Material()
            let p = m.pbrMetallicRoughness
            if let c = p?.baseColorFactor, c.count == 4 { out.baseColor = SIMD4(c[0], c[1], c[2], c[3]) }
            if let t = p?.baseColorTexture { out.image = try (json.textures ?? []).at(t.index, "texture").source }
            out.metallic = p?.metallicFactor ?? 1
            out.roughness = p?.roughnessFactor ?? 1
            if let e = m.emissiveFactor, e.count == 3 {
                out.emissive = SIMD3(e[0], e[1], e[2]) * (m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1)
            }
            out.doubleSided = m.doubleSided ?? false
            return out
        }
        images = try (json.images ?? []).map { img in
            guard let v = img.bufferView else { throw GLBError("external images are not supported") }
            return try r.viewData(v).0
        }
        for m in materials { if let i = m.image { _ = try images.at(i, "image") } }

        let materialCount = materials.count
        meshes = try (json.meshes ?? []).map { mesh in
            try mesh.primitives.map { p in
                guard (p.mode ?? 4) == 4 else { throw GLBError("only triangle lists are supported") }
                guard let pi = p.attributes["POSITION"] else { throw GLBError("primitive without positions") }
                let positions = try r.vec3s(pi)
                var out = Primitive(positions: positions, indices: [], material: p.material)
                if let m = p.material, !(0..<materialCount).contains(m) { throw GLBError("material index out of range") }
                if let i = p.attributes["NORMAL"] { out.normals = try r.vec3s(i) }
                if let i = p.attributes["TEXCOORD_0"] { out.uvs = try r.finite(r.vec4s(i)).map { SIMD2($0.x, $0.y) } }
                if let i = p.attributes["COLOR_0"] { out.colors = try r.finite(r.vec4s(i, fill: 1)) }
                if let i = p.attributes["JOINTS_0"] { out.joints = try r.vec4s(i).map { SIMD4<UInt16>(UInt16($0.x), UInt16($0.y), UInt16($0.z), UInt16($0.w)) } }
                if let i = p.attributes["WEIGHTS_0"] { out.weights = try r.finite(r.vec4s(i)) }
                if let i = p.indices {
                    var idx: [UInt32] = []
                    _ = try r.rows(i) { _, v in idx.append(UInt32(v[0])) }
                    out.indices = idx
                } else {
                    out.indices = (0..<UInt32(positions.count)).map { $0 }
                }
                let n = positions.count
                guard out.indices.count % 3 == 0, out.indices.allSatisfy({ $0 < n }),
                      out.normals.map({ $0.count == n }) ?? true, out.uvs.map({ $0.count == n }) ?? true,
                      out.colors.map({ $0.count == n }) ?? true, out.joints.map({ $0.count == n }) ?? true,
                      out.weights.map({ $0.count == n }) ?? true else { throw GLBError("inconsistent primitive") }
                return out
            }
        }

        skins = try (json.skins ?? []).map { s in
            var inverse = [simd_float4x4](repeating: matrix_identity_float4x4, count: s.joints.count)
            if let a = s.inverseBindMatrices {
                var all: [simd_float4x4] = []
                let info = try r.rows(a) { _, v in
                    all.append(simd_float4x4(SIMD4(v[0], v[1], v[2], v[3]), SIMD4(v[4], v[5], v[6], v[7]),
                                             SIMD4(v[8], v[9], v[10], v[11]), SIMD4(v[12], v[13], v[14], v[15])))
                }
                guard info.width == 16, all.count >= s.joints.count else { throw GLBError("bad inverse bind matrices") }
                inverse = Array(all.prefix(s.joints.count))
            }
            guard s.joints.allSatisfy({ (0..<(json.nodes?.count ?? 0)).contains($0) }) else { throw GLBError("joint index out of range") }
            return Skin(joints: s.joints, inverseBind: inverse)
        }
        let allMeshes = Dictionary(uniqueKeysWithValues: meshes.enumerated().map { ($0.offset, $0.element) })
        for n in nodes {
            if let m = n.mesh { _ = try meshes.at(m, "mesh") }
            if let k = n.skin {
                let skin = try skins.at(k, "skin")
                for p in allMeshes[n.mesh ?? -1] ?? [] {
                    guard p.joints?.allSatisfy({ Int($0.max()) < skin.joints.count }) ?? true else { throw GLBError("vertex joint out of range") }
                }
            }
        }

        let nodeCount = nodes.count
        animations = try (json.animations ?? []).enumerated().map { ai, a in
            var duration: Float = 0
            var channels: [Channel] = []
            for c in a.channels {
                guard let node = c.target.node, let path = Path(rawValue: c.target.path) else { continue }
                guard (0..<nodeCount).contains(node) else { throw GLBError("animation node out of range") }
                let s = try a.samplers.at(c.sampler, "sampler")
                let times = try r.finite(r.vec4s(s.input)).map(\.x)
                var values = try r.finite(r.vec4s(s.output))
                let cubic = s.interpolation == "CUBICSPLINE"
                // Cubic keys are (in-tangent, value, out-tangent); keep the values only.
                if cubic { values = stride(from: 1, to: values.count, by: 3).map { values[$0] } }
                guard !times.isEmpty, values.count == times.count else { throw GLBError("bad animation sampler") }
                duration = max(duration, times[times.count - 1])
                channels.append(Channel(node: node, path: path, step: s.interpolation == "STEP", times: times, values: values))
            }
            return Animation(name: a.name ?? "animation\(ai)", channels: channels, duration: duration)
        }
    }

    /// World matrix of every node in its rest pose.
    func restWorld() -> [simd_float4x4] {
        var world = [simd_float4x4](repeating: matrix_identity_float4x4, count: nodes.count)
        var stack = roots.map { ($0, matrix_identity_float4x4) }
        while let (i, parent) = stack.popLast() {
            let n = nodes[i]
            world[i] = parent * simd_float4x4(translation: n.translation, rotation: n.rotation, scale: n.scale)
            for c in n.children { stack.append((c, world[i])) }
        }
        return world
    }

    /// Bounding box of the drawn geometry in its rest pose, skinning applied.
    func restBounds() -> (min: SIMD3<Float>, max: SIMD3<Float>) {
        let world = restWorld()
        var lo = SIMD3<Float>(repeating: .greatestFiniteMagnitude), hi = -lo
        for (i, node) in nodes.enumerated() {
            guard let m = node.mesh else { continue }
            let jointMatrices = node.skin.map { s in zip(skins[s].joints, skins[s].inverseBind).map { world[$0] * $1 } }
            for p in meshes[m] {
                for (v, pos) in p.positions.enumerated() {
                    var matrix = world[i]
                    if let jm = jointMatrices, let j = p.joints?[v], let w = p.weights?[v] {
                        matrix = jm[Int(j.x)] * w.x + jm[Int(j.y)] * w.y + jm[Int(j.z)] * w.z + jm[Int(j.w)] * w.w
                    }
                    let h = matrix * SIMD4(pos, 1)
                    let q = SIMD3(h.x, h.y, h.z)
                    lo = simd_min(lo, q)
                    hi = simd_max(hi, q)
                }
            }
        }
        return lo.x <= hi.x ? (lo, hi) : (.zero, .zero)
    }
}

extension simd_float4x4 {
    init(translation t: SIMD3<Float>, rotation q: simd_quatf, scale s: SIMD3<Float>) {
        var m = simd_float4x4(q)
        m.columns.0 *= s.x
        m.columns.1 *= s.y
        m.columns.2 *= s.z
        m.columns.3 = SIMD4(t, 1)
        self = m
    }
}
