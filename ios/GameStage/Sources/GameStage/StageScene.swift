import CoreGraphics
import SceneKit
import simd

/// A built, lit scene. Built off the main thread by `SceneBuilder`, then owned by whoever shows it.
class StageScene {
    static let apartmentID = "apartment"

    let id: String
    let scene = SCNScene()
    let cameraNode = SCNNode()
    let sun = SCNNode()
    var framing: Framing
    var rig: LightRig
    var background: CGColor
    /// Set by the builder; the time of day and morale relight from it.
    var base: MoodBase?
    private(set) var time = StageTime.day
    private(set) var meterLow = false
    private(set) var morale: Float = 0.65
    private(set) var quality = StageQuality.reduced
    var effects: SceneEffects?
    /// 1 as a shot arrives, easing to 0: the camera settles in.
    var entrance: Float = 0

    /// The family in the flat, or the card's family member in a situation scene.
    var characters: [CharacterRig] = []
    var actorSlot: SCNNode?
    var defaultActor: String?

    var apartment: Apartment?

    init(id: String, framing: Framing, rig: LightRig, background: CGColor) {
        self.id = id
        self.framing = framing
        self.rig = rig
        self.background = background
        scene.background.contents = background
        let camera = SCNCamera()
        camera.zNear = Double(Framing.near)
        camera.zFar = Double(Framing.far)
        cameraNode.camera = camera
        scene.rootNode.addChildNode(cameraNode)
    }

    func addSun(color: String, intensity: Float, from: SIMD3<Float>, to: SIMD3<Float>, halfSize: CGFloat, far: CGFloat, mapSize: Int) {
        let light = SCNLight()
        light.type = .directional
        light.color = cgColor(color)
        // SceneKit's 1000 is three.js's intensity pi.
        light.intensity = CGFloat(intensity) * 1000 / .pi
        light.castsShadow = true
        light.shadowMapSize = CGSize(width: mapSize, height: mapSize)
        light.automaticallyAdjustsShadowProjection = false
        light.orthographicScale = halfSize
        light.zNear = 1
        light.zFar = far
        light.shadowColor = CGColor(gray: 0, alpha: 1)
        light.shadowSampleCount = 4
        light.shadowRadius = 2
        light.shadowBias = 0.6
        sun.light = light
        sun.simdPosition = from
        sun.simdLook(at: to)
        scene.rootNode.addChildNode(sun)
    }

    /// Adds a lit node, remembering its geometry.
    @discardableResult
    func add(_ geometry: SCNGeometry, shadow: Bool, cutout: Bool = false, to parent: SCNNode? = nil) -> SCNNode {
        rig.light(geometry, cutout: cutout)
        let node = SCNNode(geometry: geometry)
        node.castsShadow = shadow
        (parent ?? scene.rootNode).addChildNode(node)
        return node
    }

    // MARK: - Mood and quality

    func setMood(time: StageTime, meterLow: Bool, morale: Float) {
        guard time != self.time || meterLow != self.meterLow || abs(morale - self.morale) > 0.01 else { return }
        self.time = time
        self.meterLow = meterLow
        self.morale = morale
        restyle()
    }

    func setQuality(_ quality: StageQuality) {
        guard quality != self.quality else { return }
        self.quality = quality
        restyle()
    }

    /// Reapplies light, shaders and effects to everything in the scene.
    func restyle() {
        if let base {
            let graded = base.graded(time: time, meterLow: meterLow)
            var next = graded.rig
            next.keyDirection = sun.simdWorldFront * -1
            let cool = SIMD3<Float>(0.972, 0.99, 1.03), warm = SIMD3<Float>(1.03, 1.0, 0.968)
            next.tint = cool + (warm - cool) * min(1, max(0, morale))
            rig = next
            sun.light?.color = cgColor(linear: graded.sunColor)
            sun.light?.intensity = CGFloat(graded.sunIntensity) * 1000 / .pi
            background = cgColor(linear: graded.background)
            scene.background.contents = background
        }
        let rich = quality == .high
        // Deeper, softer shadows ground people and furniture.
        sun.light?.shadowRadius = rich ? 4 : 2
        sun.light?.shadowSampleCount = rich ? 8 : 4
        scene.rootNode.enumerateHierarchy { node, _ in
            if node.name == "fx" { node.isHidden = !rich }
            node.geometry?.materials.forEach { showDetail($0, rich) }
            guard let geometry = node.geometry, let old = geometry.shaderModifiers?[.fragment], old.contains("gsSky") else { return }
            let cut = old.contains("discard_fragment")
            geometry.shaderModifiers = [.fragment: (rich ? LightRig.rich : LightRig.shader) + (cut ? LightRig.cutoutLine : "")]
            rig.apply(to: geometry)
        }
        effects?.evening = time == .evening
        effects?.powerCut = meterLow
    }

    func arrive() { entrance = 1 }

    /// Something other than the slow camera drift is moving quickly.
    var isBusy: Bool { entrance > 0 || characters.contains { $0.isReacting } }

    func advance(_ dt: Float) {
        for c in characters { c.advance(dt) }
        apartment?.advance(dt, characters: characters)
        entrance = max(0, entrance - dt / 0.9)
        if quality == .high {
            effects?.still = false
            effects?.advance(dt)
        }
    }

    /// Reduce Motion: a still picture.
    func freeze() {
        for c in characters { c.freeze() }
        apartment?.freeze(characters: characters)
        entrance = 0
        effects?.still = true
    }

    func place(size: CGSize, insets: StageInsets, time: Float) {
        let solved = framing.solve(size: size, free: insets.freeRect(in: size), time: time)
        var camera = solved.camera
        if entrance > 0 {
            // Eases in from a step further back.
            let back = camera.columns.2
            camera.columns.3 += SIMD4(back.x, back.y, back.z, 0) * (0.55 * entrance * entrance)
        }
        cameraNode.simdTransform = camera
        cameraNode.camera?.projectionTransform = SCNMatrix4(solved.projection)
    }
}
