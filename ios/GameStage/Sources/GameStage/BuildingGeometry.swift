import SceneKit
import simd

/// Round shapes for the street, appended with a colour already in linear RGB (brighter than 1 for glows).
extension MeshBuilder {
    mutating func triangle(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ c: SIMD3<Float>, color: SIMD4<Float>, normals n: (SIMD3<Float>, SIMD3<Float>, SIMD3<Float>)? = nil) {
        let cross = simd_cross(b - a, c - a)
        let length = simd_length(cross)
        guard length > 1e-9 else { return }
        let face = cross / length
        let base = UInt32(positions.count)
        positions += [a, b, c]
        normals += n.map { [$0.0, $0.1, $0.2] } ?? [face, face, face]
        uvs += [.zero, .zero, .zero]
        colors += [color, color, color]
        indices += [base, base + 1, base + 2]
    }

    mutating func append(_ other: MeshBuilder, _ m: simd_float4x4) {
        let base = UInt32(positions.count)
        for i in other.positions.indices {
            let p = m * SIMD4(other.positions[i], 1), n = m * SIMD4(other.normals[i], 0)
            positions.append(SIMD3(p.x, p.y, p.z))
            normals.append(simd_normalize(SIMD3(n.x, n.y, n.z)))
        }
        uvs += other.uvs
        colors += other.colors
        indices += other.indices.map { $0 + base }
    }

    /// A capped cylinder (or cone, or frustum) along y, centred on the origin of `m`.
    mutating func cylinder(_ top: Float, _ bottom: Float, _ height: Float, segments: Int, _ m: simd_float4x4, color: SIMD4<Float>) {
        var mesh = MeshBuilder()
        let h = height / 2
        for i in 0..<segments {
            let a = Float(i) / Float(segments) * 2 * .pi, b = Float(i + 1) / Float(segments) * 2 * .pi
            let da = SIMD3<Float>(sin(a), 0, cos(a)), db = SIMD3<Float>(sin(b), 0, cos(b))
            let slope = (bottom - top) / max(height, 1e-6)
            let na = simd_normalize(da + SIMD3(0, slope, 0)), nb = simd_normalize(db + SIMD3(0, slope, 0))
            let p0 = da * bottom - SIMD3(0, h, 0), p1 = db * bottom - SIMD3(0, h, 0)
            let q0 = da * top + SIMD3(0, h, 0), q1 = db * top + SIMD3(0, h, 0)
            mesh.triangle(p0, p1, q1, color: color, normals: (na, nb, nb))
            mesh.triangle(p0, q1, q0, color: color, normals: (na, nb, na))
            mesh.triangle(SIMD3(0, h, 0), q0, q1, color: color)
            mesh.triangle(SIMD3(0, -h, 0), p1, p0, color: color)
        }
        append(mesh, m)
    }

    /// The cap of a sphere from the top pole down to `polar` radians (π for the whole sphere).
    mutating func sphere(_ radius: Float, around: Int, down: Int, polar: Float = .pi, _ m: simd_float4x4, color: SIMD4<Float>) {
        var mesh = MeshBuilder()
        func direction(_ i: Int, _ j: Int) -> SIMD3<Float> {
            let a = Float(i) / Float(around) * 2 * .pi, t = Float(j) / Float(down) * polar
            return SIMD3(sin(t) * sin(a), cos(t), sin(t) * cos(a))
        }
        for j in 0..<down {
            for i in 0..<around {
                let a = direction(i, j), b = direction(i, j + 1), c = direction(i + 1, j + 1), d = direction(i + 1, j)
                mesh.triangle(a * radius, b * radius, c * radius, color: color, normals: (a, b, c))
                mesh.triangle(a * radius, c * radius, d * radius, color: color, normals: (a, c, d))
            }
        }
        append(mesh, m)
    }

    /// A flat-shaded 20-sided ball, for leaves and tree crowns.
    mutating func icosahedron(_ radius: Float, _ m: simd_float4x4, color: SIMD4<Float>) {
        let t: Float = (1 + Float(5).squareRoot()) / 2
        let v: [SIMD3<Float>] = [SIMD3(-1, t, 0), SIMD3(1, t, 0), SIMD3(-1, -t, 0), SIMD3(1, -t, 0), SIMD3(0, -1, t), SIMD3(0, 1, t),
                                 SIMD3(0, -1, -t), SIMD3(0, 1, -t), SIMD3(t, 0, -1), SIMD3(t, 0, 1), SIMD3(-t, 0, -1), SIMD3(-t, 0, 1)].map { simd_normalize($0) * radius }
        let faces = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
                     3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1]
        var mesh = MeshBuilder()
        for f in stride(from: 0, to: faces.count, by: 3) { mesh.triangle(v[faces[f]], v[faces[f + 1]], v[faces[f + 2]], color: color) }
        append(mesh, m)
    }

    /// A flat disc facing +z.
    mutating func disc(_ center: SIMD3<Float>, _ radius: Float, segments: Int, color: SIMD4<Float>) {
        for i in 0..<segments {
            let a = Float(i) / Float(segments) * 2 * .pi, b = Float(i + 1) / Float(segments) * 2 * .pi
            triangle(center, center + SIMD3(cos(a), sin(a), 0) * radius, center + SIMD3(cos(b), sin(b), 0) * radius, color: color)
        }
    }
}

/// The building's own shader: the web game's dusk lights and ACES tone mapping, with no SceneKit lights.
/// `bLit` 0 shows the colour as emitted light; `bGain` adds self-glow to a textured sign; `bEmit` is a lit window.
enum DuskShader {
    private static func v(_ c: SIMD3<Float>) -> String { "float3(\(c.x), \(c.y), \(c.z))" }

    static let source: String = """
    #pragma arguments
    float bLit;
    float bGain;
    float3 bEmit;
    #pragma body
    float3 wn = normalize((scn_frame.inverseViewTransform * float4(_surface.normal, 0.0)).xyz);
    float3 wp = (scn_frame.inverseViewTransform * float4(_surface.position, 1.0)).xyz;
    float3 irradiance = mix(\(v(linearHex("#3a2a22"))), \(v(linearHex("#8a9ad0"))), wn.y * 0.5 + 0.5);
    irradiance += \(v(linearHex("#b8c6f0") * 0.75)) * max(dot(wn, normalize(float3(-18.0, 30.0, 14.0))), 0.0);
    irradiance += \(v(linearHex("#ffb070") * 0.95)) * max(dot(wn, normalize(float3(6.0, 3.0, 20.0))), 0.0);
    for (int i = 0; i < 2; i++) {
        float3 toLight = float3(i == 0 ? -6.192 : 6.192, 5.6, 5.2) - wp;
        float d = max(length(toLight), 0.001);
        float window = saturate(1.0 - pow(d / 16.0, 4.0));
        irradiance += \(v(linearHex("#ffc27a") * 22)) * max(dot(wn, toLight / d), 0.0) * window * window / max(pow(d, 1.6), 0.01);
    }
    float3 c = _surface.diffuse.rgb * mix(float3(1.0), irradiance * 0.31830988 + bGain, bLit) + bEmit;
    c /= 0.6;
    c = float3(dot(float3(0.59719, 0.35458, 0.04823), c), dot(float3(0.07600, 0.90834, 0.01566), c), dot(float3(0.02840, 0.13383, 0.83777), c));
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    c = float3(dot(float3(1.60475, -0.53108, -0.07367), c), dot(float3(-0.10208, 1.10813, -0.00605), c), dot(float3(-0.00327, -0.07276, 1.07602), c));
    float fog = smoothstep(55.0, 150.0, -_surface.position.z);
    _output.color.rgb = mix(saturate(c), \(v(linearHex("#3a2f5c"))), fog);
    """

    static func apply(to geometry: SCNGeometry, lit: Bool = true, gain: Float = 0, emit: SIMD3<Float> = .zero) {
        geometry.shaderModifiers = [.fragment: source]
        geometry.setValue(NSNumber(value: Float(lit ? 1 : 0)), forKey: "bLit")
        geometry.setValue(NSNumber(value: gain), forKey: "bGain")
        setEmission(geometry, emit)
    }

    static func setEmission(_ geometry: SCNGeometry, _ emit: SIMD3<Float>) {
        geometry.setValue(NSValue(scnVector3: SCNVector3(emit.x, emit.y, emit.z)), forKey: "bEmit")
    }
}
