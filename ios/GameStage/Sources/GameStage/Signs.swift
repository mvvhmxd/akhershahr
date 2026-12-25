import CoreGraphics
import CoreText
import SceneKit
import simd

/// Arabic signs, drawn at runtime with the game's fonts so CoreText does the shaping.
enum Signs {
    private static func pixelSize(_ sign: SituationTable.Sign, maxSide: CGFloat) -> (Int, Int) {
        let w = CGFloat(sign.size[0]), h = CGFloat(sign.size[1])
        let pixelsPerMetre = min(256, maxSide / max(w, h))
        return (max(16, Int((w * pixelsPerMetre).rounded())), max(16, Int((h * pixelsPerMetre).rounded())))
    }

    /// Draws one board into `rect`: rounded `bg`, optional border, text lines in `fg`.
    static func draw(_ sign: SituationTable.Sign, in g: CGContext, rect: CGRect) {
        let cw = rect.width, ch = rect.height
        let radius = min(cw, ch) * 0.12
        g.saveGState()
        g.translateBy(x: rect.minX, y: rect.minY)
        g.setFillColor(cgColor(sign.border ?? sign.bg))
        g.addPath(CGPath(roundedRect: CGRect(x: 0, y: 0, width: cw, height: ch), cornerWidth: radius, cornerHeight: radius, transform: nil))
        g.fillPath()
        if sign.border != nil {
            let b = min(cw, ch) * 0.07
            let r = max(1, radius - b)
            g.setFillColor(cgColor(sign.bg))
            g.addPath(CGPath(roundedRect: CGRect(x: b, y: b, width: cw - 2 * b, height: ch - 2 * b), cornerWidth: r, cornerHeight: r, transform: nil))
            g.fillPath()
        }
        let lines = sign.text.components(separatedBy: "\n")
        let display = sign.font != "body"
        var size = ch * 0.72 / CGFloat(lines.count)
        let color = cgColor(sign.fg)
        func shaped() -> [CTLine] {
            let font = StageFonts.font(display: display, weight: 800, size: size)
            return lines.map { textLine($0, font: font, color: color) }
        }
        var set = shaped()
        let widest = set.map(\.width).max() ?? 0
        if widest > cw * 0.86 {
            size *= cw * 0.86 / widest
            set = shaped()
        }
        let step = ch / CGFloat(lines.count)
        for (i, line) in set.enumerated() {
            line.draw(in: g, center: CGPoint(x: cw / 2, y: step * (CGFloat(i) + 0.5) + size * 0.04))
        }
        g.restoreGState()
    }

    static func material(_ image: CGImage, glow: CGFloat) -> SCNMaterial {
        let m = matteMaterial(image, repeating: false)
        // A little self-glow so a sign reads in shade without blowing out in the sun.
        m.emission.contents = image
        m.emission.intensity = glow
        m.emission.mipFilter = .linear
        return m
    }

    /// Adds the signs to `stage`: one atlas and one draw call when merging, else a texture and a node each.
    static func add(_ signs: [SituationTable.Sign], to stage: StageScene, options: StageOptions, detail: Bool = false) {
        guard !signs.isEmpty else { return }
        let maxSide: CGFloat = options.downsample ? 640 : 1024
        let sizes = signs.map { pixelSize($0, maxSide: maxSide) }
        let groups = options.merge ? [Array(signs.indices)] : signs.indices.map { [$0] }
        let pad = 4
        for group in groups {
            // Shelf packing.
            let width = max(group.count > 1 ? 1024 : 0, group.map { sizes[$0].0 }.max()!)
            var origins: [(x: Int, y: Int)] = []
            var x = 0, y = 0, shelf = 0
            for i in group {
                let (w, h) = sizes[i]
                if x + w > width { x = 0; y += shelf + pad; shelf = 0 }
                origins.append((x, y))
                x += w + pad
                shelf = max(shelf, h)
            }
            let height = y + shelf
            guard let atlas = drawImage(width, height, opaque: false, { g in
                for (k, i) in group.enumerated() {
                    draw(signs[i], in: g, rect: CGRect(x: origins[k].x, y: origins[k].y, width: sizes[i].0, height: sizes[i].1))
                }
            }) else { continue }
            var mesh = MeshBuilder()
            for (k, i) in group.enumerated() {
                let s = signs[i]
                let t = transform(SIMD3(s.at[0], s.at[1], s.at[2]), yaw: s.yaw, pitch: s.pitch ?? 0)
                let right = t * SIMD4(s.size[0] / 2, 0, 0, 0), up = t * SIMD4(0, s.size[1] / 2, 0, 0)
                mesh.quad(SIMD3(s.at[0], s.at[1], s.at[2]), SIMD3(right.x, right.y, right.z), SIMD3(up.x, up.y, up.z),
                          uv: (Float(origins[k].x) / Float(width), Float(origins[k].y) / Float(height),
                               Float(origins[k].x + sizes[i].0) / Float(width), Float(origins[k].y + sizes[i].1) / Float(height)))
            }
            let geometry = mesh.geometry()
            geometry.materials = [material(atlas, glow: 0.3)]
            let node = stage.add(geometry, shadow: false, cutout: true)
            if detail { node.name = "fx" }
        }
    }
}
