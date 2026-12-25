import CoreGraphics
import SceneKit
import simd

/// Accumulates triangles so that everything sharing a material becomes one draw call.
struct MeshBuilder {
    var positions: [SIMD3<Float>] = []
    var normals: [SIMD3<Float>] = []
    var uvs: [SIMD2<Float>] = []
    /// Linear RGBA.
    var colors: [SIMD4<Float>] = []
    var indices: [UInt32] = []

    var isEmpty: Bool { indices.isEmpty }

    /// Appends a primitive moved by `transform`. A primitive without normals gets flat ones, as three.js does.
    mutating func add(_ p: GLBDocument.Primitive, transform: simd_float4x4 = matrix_identity_float4x4, tint: SIMD4<Float> = .one) {
        let normalMatrix = simd_float3x3(SIMD3(transform.columns.0.x, transform.columns.0.y, transform.columns.0.z),
                                         SIMD3(transform.columns.1.x, transform.columns.1.y, transform.columns.1.z),
                                         SIMD3(transform.columns.2.x, transform.columns.2.y, transform.columns.2.z)).inverse.transpose
        func moved(_ v: SIMD3<Float>) -> SIMD3<Float> {
            let h = transform * SIMD4(v, 1)
            return SIMD3(h.x, h.y, h.z)
        }
        func vertex(_ i: Int, normal: SIMD3<Float>) {
            positions.append(moved(p.positions[i]))
            normals.append(normal)
            uvs.append(p.uvs?[i] ?? .zero)
            colors.append((p.colors?[i] ?? .one) * tint)
        }
        if let n = p.normals {
            let base = UInt32(positions.count)
            for i in p.positions.indices { vertex(i, normal: simd_normalize(normalMatrix * n[i])) }
            indices.append(contentsOf: p.indices.map { $0 + base })
        } else {
            for t in stride(from: 0, to: p.indices.count, by: 3) {
                let i = [Int(p.indices[t]), Int(p.indices[t + 1]), Int(p.indices[t + 2])]
                let cross = simd_cross(moved(p.positions[i[1]]) - moved(p.positions[i[0]]), moved(p.positions[i[2]]) - moved(p.positions[i[0]]))
                let length = simd_length(cross)
                let normal = length > 0 ? cross / length : SIMD3<Float>(0, 1, 0)
                for k in i {
                    indices.append(UInt32(positions.count))
                    vertex(k, normal: normal)
                }
            }
        }
    }

    /// A rectangle centred on `c` spanned by the half-vectors `r` (right) and `u` (up).
    /// `uv` is top-left based: (u0, v0) is the top-left corner.
    mutating func quad(_ c: SIMD3<Float>, _ r: SIMD3<Float>, _ u: SIMD3<Float>, uv: (u0: Float, v0: Float, u1: Float, v1: Float) = (0, 0, 1, 1), color: SIMD4<Float> = .one) {
        let base = UInt32(positions.count)
        positions += [c - r - u, c + r - u, c + r + u, c - r + u]
        normals += Array(repeating: simd_normalize(simd_cross(r, u)), count: 4)
        uvs += [SIMD2(uv.u0, uv.v1), SIMD2(uv.u1, uv.v1), SIMD2(uv.u1, uv.v0), SIMD2(uv.u0, uv.v0)]
        colors += Array(repeating: color, count: 4)
        indices += [base, base + 1, base + 2, base, base + 2, base + 3]
    }

    /// A solid box of `size`, centred on the origin of `transform`.
    mutating func box(_ size: SIMD3<Float>, _ transform: simd_float4x4, color: SIMD4<Float>, uv: (u0: Float, v0: Float, u1: Float, v1: Float) = (0, 0, 1, 1)) {
        let h = size / 2
        let faces: [(SIMD3<Float>, SIMD3<Float>, SIMD3<Float>)] = [
            (SIMD3(0, 0, h.z), SIMD3(h.x, 0, 0), SIMD3(0, h.y, 0)),
            (SIMD3(0, 0, -h.z), SIMD3(-h.x, 0, 0), SIMD3(0, h.y, 0)),
            (SIMD3(h.x, 0, 0), SIMD3(0, 0, -h.z), SIMD3(0, h.y, 0)),
            (SIMD3(-h.x, 0, 0), SIMD3(0, 0, h.z), SIMD3(0, h.y, 0)),
            (SIMD3(0, h.y, 0), SIMD3(h.x, 0, 0), SIMD3(0, 0, -h.z)),
            (SIMD3(0, -h.y, 0), SIMD3(h.x, 0, 0), SIMD3(0, 0, h.z)),
        ]
        func moved(_ v: SIMD3<Float>, _ w: Float) -> SIMD3<Float> {
            let r = transform * SIMD4(v, w)
            return SIMD3(r.x, r.y, r.z)
        }
        for (c, r, u) in faces { quad(moved(c, 1), moved(r, 0), moved(u, 0), uv: uv, color: color) }
    }

    func geometry() -> SCNGeometry {
        SCNGeometry(sources: [
            SCNGeometrySource.make(positions, .vertex),
            SCNGeometrySource.make(normals, .normal),
            SCNGeometrySource.make(uvs, .texcoord),
            SCNGeometrySource.make(colors, .color),
        ], elements: [SCNGeometryElement.make(indices, vertexCount: positions.count)])
    }
}

extension SCNGeometrySource {
    /// Tightly packed float source from an array of SIMD values.
    static func make<V: SIMD>(_ values: [V], _ semantic: Semantic) -> SCNGeometrySource where V.Scalar == Float {
        let n = V.scalarCount
        var flat: [Float] = []
        flat.reserveCapacity(values.count * n)
        for v in values { for i in 0..<n { flat.append(v[i]) } }
        return SCNGeometrySource(data: flat.withUnsafeBytes { Data($0) }, semantic: semantic, vectorCount: values.count,
                                 usesFloatComponents: true, componentsPerVector: n, bytesPerComponent: 4, dataOffset: 0, dataStride: 4 * n)
    }
}

extension SCNGeometryElement {
    static func make(_ indices: [UInt32], vertexCount: Int) -> SCNGeometryElement {
        if vertexCount <= Int(UInt16.max) {
            return SCNGeometryElement(indices: indices.map { UInt16($0) }, primitiveType: .triangles)
        }
        return SCNGeometryElement(indices: indices, primitiveType: .triangles)
    }
}

func transform(_ position: SIMD3<Float>, yaw: Float = 0, pitch: Float = 0, scale: Float = 1) -> simd_float4x4 {
    let q = simd_quatf(angle: yaw, axis: SIMD3(0, 1, 0)) * simd_quatf(angle: pitch, axis: SIMD3(1, 0, 0))
    return simd_float4x4(translation: position, rotation: q, scale: SIMD3(repeating: scale))
}
