import Foundation
import Testing
import simd
@testable import GameStage
@Suite struct TmpDump {
    @Test func dump() throws {
        var out = ""
        for (id, def) in StageContent.table!.scenes.sorted(by: { $0.key < $1.key }) {
            out += "== \(id) actor \(def.actor?.at ?? []) cam target \(def.camera.target) from \(def.camera.from) fit \(def.camera.fit) tall \(def.camera.fitTall)\n"
            out += "  signs " + (def.signs ?? []).map { "\($0.text.replacingOccurrences(of: "\n", with: " "))@\($0.at) \($0.size)" }.joined(separator: "; ") + "\n"
            for m in def.models {
                let doc = try GLBDocument(contentsOf: StageContent.url("models/\(m.model).glb"))
                let world = doc.restWorld()
                var groups: [(y: Float, lo: SIMD2<Float>, hi: SIMD2<Float>, area: Float)] = []
                var walls: [(z: Float, lo: SIMD2<Float>, hi: SIMD2<Float>)] = []
                for (i, n) in doc.nodes.enumerated() {
                    guard let mesh = n.mesh else { continue }
                    for p in doc.meshes[mesh] {
                        for t in stride(from: 0, to: p.indices.count, by: 3) {
                            let v = (0..<3).map { k -> SIMD3<Float> in let h = world[i] * SIMD4(p.positions[Int(p.indices[t + k])], 1); return SIMD3(h.x, h.y, h.z) + SIMD3(m.at[0], m.at[1], m.at[2]) }
                            let c = simd_cross(v[1] - v[0], v[2] - v[0]); let len = simd_length(c); if len < 1e-6 { continue }
                            let lo = simd_min(v[0], simd_min(v[1], v[2])), hi = simd_max(v[0], simd_max(v[1], v[2]))
                            if c.y / len > 0.98, lo.y < 2.4 {
                                if let g = groups.firstIndex(where: { abs($0.y - lo.y) < 0.015 && lo.x <= $0.hi.x + 0.02 && hi.x >= $0.lo.x - 0.02 && lo.z <= $0.hi.y + 0.02 && hi.z >= $0.lo.y - 0.02 }) {
                                    groups[g].lo = simd_min(groups[g].lo, SIMD2(lo.x, lo.z)); groups[g].hi = simd_max(groups[g].hi, SIMD2(hi.x, hi.z)); groups[g].area += len / 2
                                } else { groups.append((lo.y, SIMD2(lo.x, lo.z), SIMD2(hi.x, hi.z), len / 2)) }
                            }
                            if c.z / len > 0.98, len / 2 > 0.8 { walls.append((lo.z, SIMD2(lo.x, lo.y), SIMD2(hi.x, hi.y))) }
                        }
                    }
                }
                for g in groups.filter({ $0.area > 0.04 && $0.y > 0.4 && $0.hi.y > -2 }).sorted(by: { $0.area > $1.area }) where id == "ahwa" || id == "street_football" {
                    out += String(format: "  top y=%.2f x[%.2f,%.2f] z[%.2f,%.2f] a=%.2f\n", g.y, g.lo.x, g.hi.x, g.lo.y, g.hi.y, g.area)
                }
                for w in walls.sorted(by: { ($0.hi.x - $0.lo.x) * ($0.hi.y - $0.lo.y) > ($1.hi.x - $1.lo.x) * ($1.hi.y - $1.lo.y) }).prefix(5) {
                    out += String(format: "  wall z=%.2f x[%.2f,%.2f] y[%.2f,%.2f]\n", w.z, w.lo.x, w.hi.x, w.lo.y, w.hi.y)
                }
            }
        }
        print(out)
    }
}
