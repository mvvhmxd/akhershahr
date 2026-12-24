import SceneKit
import simd

enum Family {
    struct Member: Sendable {
        var height: Float
        var position: SIMD2<Float>
        var good: [String]
        var bad: [String]
    }
    /// Each member's standing height (m), place in the flat and reaction clips.
    static let members: [(name: String, member: Member)] = [
        ("teta", Member(height: 1.5, position: SIMD2(-2.15, 0.55), good: ["laugh_01"], bad: ["agree"])),
        ("mahmoud", Member(height: 1.74, position: SIMD2(-1.05, -0.75), good: ["cheer"], bad: ["frustrated_01", "scratch"])),
        ("hanan", Member(height: 1.62, position: SIMD2(0.45, -1.05), good: ["clap"], bad: ["complain_01"])),
        ("youssef", Member(height: 1.68, position: SIMD2(1.55, -0.25), good: ["cheer"], bad: ["frustrated_02"])),
        ("mariam", Member(height: 1.2, position: SIMD2(0.25, 0.85), good: ["jump"], bad: ["fold_arms"])),
    ]
    static func member(_ name: String) -> Member? { members.first { $0.name == name }?.member }
    /// Models face +X; this turns a yaw of 0 towards +Z.
    static let modelYaw = -Float.pi / 2
}

/// One family member: the model plus its idle loop and one-shot reactions.
final class CharacterRig {
    let name: String
    let root = SCNNode()
    let nodes: [SCNNode]
    private let document: GLBDocument
    private let idle: GLBDocument.Animation?
    private var idleTime: Float
    private var shot: GLBDocument.Animation?
    private var shotTime: Float = 0
    private let fadeIn: Float = 0.25, fadeOut: Float = 0.35

    init(name: String, asset: ModelAsset, height: Float, lit rig: LightRig, phase: Float = 0) {
        self.name = name
        document = asset.document
        let instance = asset.instantiate(lit: rig, castsShadow: true)
        nodes = instance.nodes
        root.name = name
        root.addChildNode(fitted(instance.root, document: asset.document, size: height, height: true))
        idle = asset.document.animations.first { $0.name == "idle" }
        idleTime = phase * (idle?.duration ?? 0)
        pose()
    }

    /// A reaction is still playing.
    var isReacting: Bool { shot != nil }

    /// Starts one of `clips` unless a reaction is already running. A delay holds it back.
    func play(_ clips: [String], delay: Float = 0) {
        guard idle != nil, shot == nil, let name = clips.randomElement(),
              let clip = document.animations.first(where: { $0.name == name }) else { return }
        shot = clip
        shotTime = -delay
    }

    /// Back to the start of the idle clip, for Reduce Motion.
    func freeze() {
        shot = nil
        idleTime = 0
        pose()
    }

    func advance(_ dt: Float) {
        if let d = idle?.duration, d > 0 { idleTime = (idleTime + dt).truncatingRemainder(dividingBy: d) }
        if let s = shot {
            shotTime += dt
            if shotTime >= s.duration + fadeOut {
                shot = nil
                idleTime = 0
            }
        }
        pose()
    }

    private struct Pose { var t: SIMD3<Float>; var r: simd_quatf; var s: SIMD3<Float> }

    private func sample(_ clip: GLBDocument.Animation, at time: Float, into poses: inout [Int: Pose]) {
        for c in clip.channels {
            var pose = poses[c.node] ?? rest(c.node)
            // Last key at or before `time`.
            var lo = 0, hi = c.times.count - 1
            while lo < hi {
                let mid = (lo + hi + 1) / 2
                if c.times[mid] <= time { lo = mid } else { hi = mid - 1 }
            }
            let next = min(lo + 1, c.times.count - 1)
            let span = c.times[next] - c.times[lo]
            let k = c.step || span <= 0 ? 0 : min(1, max(0, (time - c.times[lo]) / span))
            let a = c.values[lo], b = c.values[next]
            switch c.path {
            case .translation: let v = simd_mix(a, b, SIMD4(repeating: k)); pose.t = SIMD3(v.x, v.y, v.z)
            case .scale: let v = simd_mix(a, b, SIMD4(repeating: k)); pose.s = SIMD3(v.x, v.y, v.z)
            case .rotation:
                let qa = simd_quatf(vector: a)
                pose.r = simd_normalize(k == 0 ? qa : simd_slerp(qa, simd_quatf(vector: b), k))
            }
            poses[c.node] = pose
        }
    }

    private func rest(_ i: Int) -> Pose {
        let n = document.nodes[i]
        return Pose(t: n.translation, r: n.rotation, s: n.scale)
    }

    private func pose() {
        guard let idle else { return }
        var poses: [Int: Pose] = [:]
        sample(idle, at: idleTime, into: &poses)
        if let s = shot, shotTime > 0 {
            var other: [Int: Pose] = [:]
            sample(s, at: min(shotTime, s.duration), into: &other)
            let weight = shotTime < s.duration ? min(1, shotTime / fadeIn) : max(0, 1 - (shotTime - s.duration) / fadeOut)
            for i in Set(poses.keys).union(other.keys) {
                let a = poses[i] ?? rest(i), b = other[i] ?? rest(i)
                poses[i] = Pose(t: simd_mix(a.t, b.t, SIMD3(repeating: weight)), r: simd_slerp(a.r, b.r, weight),
                                s: simd_mix(a.s, b.s, SIMD3(repeating: weight)))
            }
        }
        for (i, p) in poses {
            nodes[i].simdPosition = p.t
            nodes[i].simdOrientation = p.r
            nodes[i].simdScale = p.s
        }
    }
}
