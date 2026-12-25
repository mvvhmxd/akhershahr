import CoreGraphics
import Foundation
import SceneKit
import simd

/// Performance choices. The defaults are what ships; tests turn them off to measure the difference.
struct StageOptions: Sendable {
    /// Cap textures at the size they cover on screen.
    var downsample = true
    /// Merge static meshes and signs that can share a draw call.
    var merge = true
    /// Keep parsed models, textures and geometry for reuse by later scenes.
    var share = true
    var shadowMapSize = 1024

    static let standard = StageOptions()
    /// What the views build with: a constrained device does not spend memory on the small things at all.
    static var forDevice: StageOptions { StageOptions(high: StageQuality.device == .high) }
    static let unoptimised = StageOptions(downsample: false, merge: false, share: false, shadowMapSize: 2048)

    /// Overrides the per-model texture sizes, for scenes that show models very small.
    var maxTexture: Int?
    /// Which look scenes are built with.
    var high = true

    /// Long side in pixels for a model's texture. A phone shows these at a few hundred pixels at most.
    func textureSize(for model: String) -> Int {
        guard downsample else { return 8192 }
        if let maxTexture { return maxTexture }
        if model.hasPrefix("family/") || model.hasPrefix("street/") || model == "home/sofa" { return 1024 }
        return 512
    }
}

/// The thread-safe half of loading a model: parsing and texture decoding.
struct DecodedModel: @unchecked Sendable {
    let name: String
    let document: GLBDocument
    /// Immutable once decoded.
    let images: [CGImage?]

    init(name: String, options: StageOptions) throws {
        self.name = name
        document = try GLBDocument(contentsOf: StageContent.url("models/\(name).glb"))
        images = document.images.map { decodeImage($0, maxPixels: options.textureSize(for: name)) }
    }
}

/// A model ready to be instanced: parsed data plus the SceneKit buffers and materials all instances share.
final class ModelAsset {
    let document: GLBDocument
    let materials: [SCNMaterial]
    private var geometries: [Int: (geometry: SCNGeometry, weights: SCNGeometrySource?, joints: SCNGeometrySource?)] = [:]

    convenience init(name: String, options: StageOptions) throws {
        try self.init(model: DecodedModel(name: name, options: options))
    }

    init(model: DecodedModel) throws {
        let name = model.name, images = model.images
        // The encoded files are not needed once the textures are decoded.
        var doc = model.document
        doc.images = []
        document = doc
        materials = try doc.materials.map { m in
            let map: Any
            if let i = m.image {
                guard let image = images[i] else { throw GLBError("texture \(i) of \(name) did not decode") }
                map = image
            } else {
                map = cgColor(linear: SIMD3(m.baseColor.x, m.baseColor.y, m.baseColor.z))
            }
            let out = matteMaterial(map, doubleSided: m.doubleSided)
            // Shading is matte; the imported values are kept on the material for reference.
            out.metalness.contents = NSNumber(value: min(m.metallic, 0.1))
            out.roughness.contents = NSNumber(value: max(m.roughness, 0.75))
            Self.setEmission(out, m.emissive)
            return out
        }
    }

    static func setEmission(_ material: SCNMaterial, _ linearColor: SIMD3<Float>) {
        let strength = linearColor.max()
        guard strength > 0 else { return }
        material.emission.contents = cgColor(linear: linearColor / max(1, strength))
        material.emission.intensity = CGFloat(max(1, strength))
    }

    /// Geometry of one primitive with its skinning sources. The vertex buffers are built once.
    func geometry(mesh: Int, primitive: Int) -> (geometry: SCNGeometry, weights: SCNGeometrySource?, joints: SCNGeometrySource?) {
        let key = mesh << 16 | primitive
        if let g = geometries[key] { return g }
        let p = document.meshes[mesh][primitive]
        var sources = [SCNGeometrySource.make(p.positions, .vertex)]
        var indices = p.indices
        if let n = p.normals {
            sources.append(.make(n, .normal))
            if let uv = p.uvs { sources.append(.make(uv, .texcoord)) }
            if let c = p.colors { sources.append(.make(c, .color)) }
        } else {
            var flat = MeshBuilder()
            flat.add(p)
            sources = [.make(flat.positions, .vertex), .make(flat.normals, .normal), .make(flat.uvs, .texcoord), .make(flat.colors, .color)]
            indices = flat.indices
        }
        let vertexCount = sources[0].vectorCount
        let geometry = SCNGeometry(sources: sources, elements: [.make(indices, vertexCount: vertexCount)])
        geometry.materials = [p.material.map { materials[$0] } ?? matteMaterial(cgColor("#ffffff"))]
        var weights: SCNGeometrySource?, joints: SCNGeometrySource?
        if let w = p.weights, let j = p.joints, p.normals != nil {
            let normalised = w.map { v -> SIMD4<Float> in
                let sum = v.x + v.y + v.z + v.w
                return sum > 0 ? v / sum : SIMD4(1, 0, 0, 0)
            }
            weights = .make(normalised, .boneWeights)
            let packed = j.flatMap { [$0.x, $0.y, $0.z, $0.w] }
            joints = SCNGeometrySource(data: packed.withUnsafeBytes { Data($0) }, semantic: .boneIndices, vectorCount: j.count,
                                       usesFloatComponents: false, componentsPerVector: 4, bytesPerComponent: 2, dataOffset: 0, dataStride: 8)
        }
        let out = (geometry, weights, joints)
        geometries[key] = out
        return out
    }

    /// A new node tree. `nodes` is indexed like the glTF node list, for animation.
    func instantiate(lit rig: LightRig, castsShadow: Bool) -> (root: SCNNode, nodes: [SCNNode]) {
        let doc = document
        let nodes = doc.nodes.map { n -> SCNNode in
            let node = SCNNode()
            node.name = n.name
            node.simdPosition = n.translation
            node.simdOrientation = n.rotation
            node.simdScale = n.scale
            return node
        }
        for (i, n) in doc.nodes.enumerated() { for c in n.children { nodes[i].addChildNode(nodes[c]) } }
        let root = SCNNode()
        for i in doc.roots { root.addChildNode(nodes[i]) }
        for (i, n) in doc.nodes.enumerated() {
            guard let mesh = n.mesh else { continue }
            for p in doc.meshes[mesh].indices {
                let shared = geometry(mesh: mesh, primitive: p)
                let geometry = shared.geometry.copy() as! SCNGeometry
                rig.light(geometry)
                // Characters get a soft rim and sheen so faces and outlines stay readable in any light.
                if n.skin != nil {
                    geometry.setValue(NSNumber(value: Float(0.2)), forKey: "gsRim")
                    geometry.setValue(NSNumber(value: Float(0.06)), forKey: "gsSpec")
                }
                let holder = SCNNode(geometry: geometry)
                holder.castsShadow = castsShadow
                nodes[i].addChildNode(holder)
                if let s = n.skin, let weights = shared.weights, let joints = shared.joints {
                    let skin = doc.skins[s]
                    let skinner = SCNSkinner(baseGeometry: geometry, bones: skin.joints.map { nodes[$0] },
                                             boneInverseBindTransforms: skin.inverseBind.map { NSValue(scnMatrix4: SCNMatrix4($0)) },
                                             boneWeights: weights, boneIndices: joints)
                    skinner.skeleton = root
                    holder.skinner = skinner
                }
            }
        }
        return (root, nodes)
    }
}

/// Scales a model so its height (or longest horizontal side) equals `size`, then grounds and centres it.
func fitted(_ child: SCNNode, document: GLBDocument, size: Float, height: Bool) -> SCNNode {
    let b = document.restBounds()
    let extent = b.max - b.min
    let reference = height ? extent.y : max(extent.x, extent.z)
    let s = reference > 0 ? size / reference : 1
    let centre = (b.min + b.max) / 2
    let holder = SCNNode()
    holder.simdScale = SIMD3(repeating: s)
    holder.simdPosition = SIMD3(-centre.x * s, -b.min.y * s, -centre.z * s)
    holder.addChildNode(child)
    return holder
}
