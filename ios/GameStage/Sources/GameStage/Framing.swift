import CoreGraphics
import simd

/// Projection for a camera whose subject sits at `centre` (view points, top-left origin) instead of mid-view.
func offCentreProjection(size: CGSize, verticalFOV: Float, centre: SIMD2<Float>, near: Float, far: Float) -> simd_float4x4 {
    let w = Float(max(1, size.width)), h = Float(max(1, size.height))
    let focal = (h / 2) / tan(verticalFOV / 2)
    let ndc = SIMD2(2 * centre.x / w - 1, 1 - 2 * centre.y / h)
    return simd_float4x4(SIMD4(2 * focal / w, 0, 0, 0), SIMD4(0, 2 * focal / h, 0, 0),
                         SIMD4(-ndc.x, -ndc.y, -(far + near) / (far - near), -1), SIMD4(0, 0, -2 * far * near / (far - near), 0))
}

/// World transform of a camera at `position` looking at `target`, y up.
func lookAt(_ position: SIMD3<Float>, _ target: SIMD3<Float>) -> simd_float4x4 {
    let back = simd_normalize(position - target)
    let right = simd_normalize(simd_cross(SIMD3(0, 1, 0), back))
    let up = simd_cross(back, right)
    return simd_float4x4(SIMD4(right, 0), SIMD4(up, 0), SIMD4(back, 0), SIMD4(position, 1))
}

/// The parts of the view covered by panels, in points.
struct StageInsets: Equatable, Sendable {
    var top: CGFloat = 0, bottom: CGFloat = 0, leading: CGFloat = 0, trailing: CGFloat = 0
    var rightToLeft = false

    func freeRect(in size: CGSize) -> CGRect {
        let top = max(0, top), bottom = max(0, bottom)
        let left = max(0, rightToLeft ? trailing : leading), right = max(0, rightToLeft ? leading : trailing)
        return CGRect(x: left, y: top, width: max(0, size.width - left - right), height: max(0, size.height - top - bottom))
    }
}

/// How a camera frames its subject inside the free rectangle between the HUD and the card sheet.
struct Framing: Sendable {
    /// Point the camera looks at.
    var target: SIMD3<Float>
    /// Any point on the line the camera looks along (sets the direction only).
    var from: SIMD3<Float>
    /// Width and height (m) that must fit in the free rectangle; `fitTall` replaces the width on portrait ones.
    var fit: SIMD2<Float>
    var fitTall: Float
    /// The camera stays within this distance of the target (inside the room); a narrow screen widens the lens instead.
    var maxDistance: Float
    var minDistance: Float
    /// Top of the highest sign (m): the view slides up to keep it in, as far as the floor allows.
    var headline: Float?

    static let fieldOfView: Float = 38
    static let sway: Float = 0.5
    static let near: Float = 0.1, far: Float = 120

    /// Camera position and an off-centre projection that puts the target in the middle of `free`.
    /// `time` drives the idle drift.
    func solve(size: CGSize, free: CGRect, time: Float) -> (camera: simd_float4x4, projection: simd_float4x4) {
        let h = Float(max(1, size.height))
        let fw = max(80, Float(free.width)), fh = max(80, Float(free.height))
        var vfov = Self.fieldOfView * .pi / 180
        // The web game swaps widths at a square free area; easing between them keeps iPad panes from
        // cropping the sides when the area is only just taller than wide.
        let blend = min(1, max(0, (fw / fh - 0.8) / 0.4))
        let fitWidth = fitTall + (fit.x - fitTall) * blend
        let pixelsPerMetre = min(fw / fitWidth, fh / fit.y)
        var d = (h / 2) / (pixelsPerMetre * tan(vfov / 2))
        if d > maxDistance {
            vfov = min(72 * .pi / 180, 2 * atan((h / 2) / (pixelsPerMetre * maxDistance)))
            d = min(maxDistance, (h / 2) / (pixelsPerMetre * tan(vfov / 2)))
        }
        d = max(minDistance, d)
        let drift = SIMD3<Float>(sin(time * 0.21) * 0.12 * Self.sway, sin(time * 0.17) * 0.05 * Self.sway, 0)
        var aim = target
        if let headline {
            // Visible half-height at the target's distance, within the free area.
            let half = d * tan(vfov / 2) * fh / h
            aim.y += min(max(0, headline + 0.1 - (aim.y + half)), max(0, half - aim.y - 0.25))
        }
        let position = aim + simd_normalize(from - target) * d + drift
        let centre = SIMD2(Float(free.minX) + fw / 2, Float(free.minY) + fh / 2)
        return (lookAt(position, aim), offCentreProjection(size: size, verticalFOV: vfov, centre: centre, near: Self.near, far: Self.far))
    }
}
