import SceneKit
import simd

/// The part of a scene's light that SceneKit cannot express the way three.js does: the hemisphere light and
/// the point lights with their falloff. It is evaluated in a fragment modifier, followed by the same ACES
/// tone mapping the web game uses. The sun stays a SceneKit light so that it casts shadows.
struct LightRig: Sendable {
    struct Point: Sendable { var position: SIMD3<Float>; var color: SIMD3<Float>; var distance: Float; var decay: Float }
    var sky: SIMD3<Float>
    var ground: SIMD3<Float>
    var points: [Point]
    var exposure: Float
    /// High quality only: ambient from +x, -x, +y, -y, +z, -z, the sun's colour, and a grade for the family's mood.
    var cube: [SIMD3<Float>] = Array(repeating: .zero, count: 6)
    var key = SIMD3<Float>.zero
    var keyDirection = SIMD3<Float>(0, 1, 0)
    var tint = SIMD3<Float>(1, 1, 1)

    static let shader = """
    #pragma arguments
    float3 gsSky;
    float3 gsGround;
    float4 gsPos0;
    float4 gsCol0;
    float4 gsPos1;
    float4 gsCol1;
    float4 gsPos2;
    float4 gsCol2;
    float gsExposure;
    #pragma body
    float3 wn = normalize((scn_frame.inverseViewTransform * float4(_surface.normal, 0.0)).xyz);
    float3 wp = (scn_frame.inverseViewTransform * float4(_surface.position, 1.0)).xyz;
    float3 irradiance = mix(gsGround, gsSky, wn.y * 0.5 + 0.5);
    float4 positions[3] = { gsPos0, gsPos1, gsPos2 };
    float4 colors[3] = { gsCol0, gsCol1, gsCol2 };
    for (int i = 0; i < 3; i++) {
        float3 toLight = positions[i].xyz - wp;
        float d = max(length(toLight), 0.001);
        float window = positions[i].w > 0.0 ? saturate(1.0 - pow(d / positions[i].w, 4.0)) : 1.0;
        float falloff = window * window / max(pow(d, colors[i].w), 0.01);
        irradiance += colors[i].xyz * max(dot(wn, toLight / d), 0.0) * falloff;
    }
    float3 c = _output.color.rgb + _surface.diffuse.rgb * irradiance * 0.31830988;
    c *= gsExposure / 0.6;
    c = float3(dot(float3(0.59719, 0.35458, 0.04823), c), dot(float3(0.07600, 0.90834, 0.01566), c), dot(float3(0.02840, 0.13383, 0.83777), c));
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    c = float3(dot(float3(1.60475, -0.53108, -0.07367), c), dot(float3(-0.10208, 1.10813, -0.00605), c), dot(float3(-0.00327, -0.07276, 1.07602), c));
    _output.color.rgb = saturate(c);
    """

    /// Alpha cut-out for signs.
    static let cutoutLine = "\nif (_surface.diffuse.a < 0.5) { discard_fragment(); }"
    static let cutout = shader + cutoutLine

    /// The same light plus the image-based ambient, a soft highlight, a rim on people, shade near the
    /// ground and a slight grade.
    static let rich: String = shader
        .replacingOccurrences(of: "float gsExposure;", with: """
        float gsExposure;
        float3 gsPX;
        float3 gsNX;
        float3 gsPY;
        float3 gsNY;
        float3 gsPZ;
        float3 gsNZ;
        float3 gsKey;
        float3 gsKeyDir;
        float3 gsTint;
        float gsSpec;
        float gsRim;
        """)
        .replacingOccurrences(of: "c *= gsExposure / 0.6;", with: """
        float3 n2 = wn * wn;
        float3 ambient = n2.x * (wn.x > 0.0 ? gsPX : gsNX) + n2.y * (wn.y > 0.0 ? gsPY : gsNY) + n2.z * (wn.z > 0.0 ? gsPZ : gsNZ);
        c += _surface.diffuse.rgb * ambient * 0.31830988;
        float3 eye = normalize((scn_frame.inverseViewTransform * float4(0.0, 0.0, 0.0, 1.0)).xyz - wp);
        c += gsKey * gsSpec * pow(max(dot(wn, normalize(gsKeyDir + eye)), 0.0), 36.0);
        c += _surface.diffuse.rgb * gsRim * pow(1.0 - saturate(dot(wn, eye)), 3.0);
        c *= 1.0 - 0.3 * (1.0 - saturate(wp.y / 0.6)) * (1.0 - abs(wn.y));
        c *= gsTint * (gsExposure / 0.6);
        """)

    func apply(to geometry: SCNGeometry) {
        func v3(_ v: SIMD3<Float>) -> NSValue { NSValue(scnVector3: SCNVector3(v.x, v.y, v.z)) }
        func v4(_ v: SIMD3<Float>, _ w: Float) -> NSValue { NSValue(scnVector4: SCNVector4(v.x, v.y, v.z, w)) }
        geometry.setValue(v3(sky), forKey: "gsSky")
        geometry.setValue(v3(ground), forKey: "gsGround")
        geometry.setValue(NSNumber(value: exposure), forKey: "gsExposure")
        for (name, value) in zip(["gsPX", "gsNX", "gsPY", "gsNY", "gsPZ", "gsNZ"], cube) { geometry.setValue(v3(value), forKey: name) }
        geometry.setValue(v3(key), forKey: "gsKey")
        geometry.setValue(v3(keyDirection), forKey: "gsKeyDir")
        geometry.setValue(v3(tint), forKey: "gsTint")
        for i in 0..<3 {
            let p = i < points.count ? points[i] : Point(position: .zero, color: .zero, distance: 1, decay: 1)
            geometry.setValue(v4(p.position, p.distance), forKey: "gsPos\(i)")
            geometry.setValue(v4(p.color, p.decay), forKey: "gsCol\(i)")
        }
    }

    /// Makes `geometry` shaded by this rig. It must belong to one scene only (copies share their buffers).
    func light(_ geometry: SCNGeometry, cutout: Bool = false) {
        geometry.shaderModifiers = [.fragment: cutout ? Self.cutout : Self.shader]
        geometry.setValue(NSNumber(value: Float(0.03)), forKey: "gsSpec")
        geometry.setValue(NSNumber(value: Float(0)), forKey: "gsRim")
        apply(to: geometry)
    }
}

/// A matte material; `map` may be a CGImage or a CGColor.
func matteMaterial(_ map: Any, doubleSided: Bool = false, repeating: Bool = true) -> SCNMaterial {
    let m = SCNMaterial()
    m.lightingModel = .lambert
    m.diffuse.contents = map
    m.diffuse.mipFilter = .linear
    m.diffuse.maxAnisotropy = 8
    if repeating {
        m.diffuse.wrapS = .repeat
        m.diffuse.wrapT = .repeat
    }
    m.locksAmbientWithDiffuse = true
    m.isDoubleSided = doubleSided
    return m
}

/// Unlit and not tone mapped: skies, screens, dark openings.
func flatMaterial(_ map: Any) -> SCNMaterial {
    let m = SCNMaterial()
    m.lightingModel = .constant
    m.diffuse.contents = map
    m.diffuse.mipFilter = .linear
    return m
}
