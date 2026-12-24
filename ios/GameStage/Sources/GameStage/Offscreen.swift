import CoreGraphics
import Metal
import SceneKit

/// Offscreen rendering and cost counting, used by the tests to look at the scenes.
@MainActor struct Offscreen {
    let device: MTLDevice
    private let renderer: SCNRenderer

    init?() {
        guard let device = MTLCreateSystemDefaultDevice() else { return nil }
        self.device = device
        renderer = SCNRenderer(device: device, options: nil)
    }

    func image(_ stage: StageScene, size: CGSize, insets: StageInsets, time: Float = 0) -> CGImage? {
        stage.place(size: size, insets: insets, time: time)
        SCNTransaction.flush()
        renderer.scene = stage.scene
        renderer.pointOfView = stage.cameraNode
        let out = renderer.snapshot(atTime: CFTimeInterval(time), with: size, antialiasingMode: .multisampling4X)
        #if canImport(UIKit)
        return out.cgImage
        #else
        return out.cgImage(forProposedRect: nil, context: nil, hints: nil)
        #endif
    }
}

/// What a scene costs: counted from the scene graph, for the main pass plus the shadow pass.
struct StageCost: Equatable {
    var drawCalls = 0
    var triangles = 0
    var textureBytes = 0
    var textures: [ObjectIdentifier: Int] = [:]

    init(_ stage: StageScene) {
        let shadows = stage.sun.light?.castsShadow == true
        func visit(_ node: SCNNode) {
            if node.isHidden { return }
            if let g = node.geometry {
                for (i, element) in g.elements.enumerated() {
                    drawCalls += shadows && node.castsShadow ? 2 : 1
                    triangles += element.primitiveCount
                    let m = g.materials.isEmpty ? nil : g.materials[i % g.materials.count]
                    for property in [m?.diffuse, m?.emission, m?.normal] {
                        guard let contents = property?.contents, CFGetTypeID(contents as CFTypeRef) == CGImage.typeID else { continue }
                        let image = contents as! CGImage
                        // RGBA8 with mipmaps.
                        textures[ObjectIdentifier(image)] = image.width * image.height * 4 * 4 / 3
                    }
                }
            }
            node.childNodes.forEach(visit)
        }
        visit(stage.scene.rootNode)
        textureBytes = textures.values.reduce(0, +)
    }
}
