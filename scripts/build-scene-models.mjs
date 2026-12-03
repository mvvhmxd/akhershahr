// Story 005: authors the three situation-scene models as small self-hosted GLBs.
//   node scripts/build-scene-models.mjs
// Writes assets/models/scenes/{microbus_stop,market_stall,pharmacy_counter}.glb. Everything is built from three.js
// primitives with vertex colours (no textures), merged into one mesh per material, from a seeded RNG, so a rerun
// gives the same bytes. Palette: the solo look in src/scene/apartment.ts and src/styles/main.css (whitewash, faded
// mint, concrete, worn wood, cheap fluorescent white) with money green #13a35a used once per scene, on money.
import { mkdirSync, writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// GLTFExporter's binary path reads Blobs with FileReader (readAsArrayBuffer + onloadend); Node has Blob but no FileReader.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(buf => { this.result = buf; this.onloadend?.() }) }
}

const OUT = 'assets/models/scenes'
const MONEY = '#13a35a'
const C = {
  whitewash: '#e6dfcf', mint: '#8fb3a5', mintDark: '#5f8578', concrete: '#d6cdbd', concreteDark: '#b9b1a2', asphalt: '#5d5853',
  wood: '#7b5536', woodDark: '#6b4a33', woodLight: '#a07a4c', ink: '#2b2622', tube: '#f4f7ff', shutter: '#3f7d5c', steel: '#8a8a85',
  red: '#c8402f', amber: '#d98a1f', blue: '#3b7dd8', tileA: '#d8cdb8', tileB: '#b9a98f', paper: '#f6f2ea',
}

function mulberry(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Collects coloured primitives per material and merges them into one mesh each. */
class Kit {
  constructor(seed) { this.parts = new Map(); this.rnd = mulberry(seed) }
  add(geo, color, at, rot = [0, 0, 0], mat = 'matte', scale = [1, 1, 1]) {
    geo.deleteAttribute('uv')
    const g = geo
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)))
    const c = new THREE.Color(color)
    const n = g.attributes.position.count
    // 8-bit normalized vertex colours (glTF COLOR_0 allows it): flat colours, a third of the float size.
    const col = new Uint8Array(n * 3)
    for (let i = 0; i < n; i++) { col[i * 3] = Math.round(c.r * 255); col[i * 3 + 1] = Math.round(c.g * 255); col[i * 3 + 2] = Math.round(c.b * 255) }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3, true))
    if (!this.parts.has(mat)) this.parts.set(mat, [])
    this.parts.get(mat).push(g)
  }
  /** Box by size, placed by its centre. */
  box(w, h, d, color, at, rot, mat) { this.add(new THREE.BoxGeometry(w, h, d), color, at, rot, mat) }
  /** Flat floor tile (one quad) with its top at y = at[1]. */
  tile(w, d, color, at) { this.add(new THREE.PlaneGeometry(w, d), color, at, [-Math.PI / 2, 0, 0]) }
  /** Box standing on y = at[1]. */
  block(w, h, d, color, at, rot, mat) { this.box(w, h, d, color, [at[0], at[1] + h / 2, at[2]], rot, mat) }
  cyl(r0, r1, h, color, at, rot, seg = 6, mat) { this.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, at, rot, mat) }
  ball(r, color, at, scale = [1, 1, 1], seg = [5, 3]) { this.add(new THREE.SphereGeometry(r, seg[0], seg[1]), color, at, [0, 0, 0], 'matte', scale) }
  /** Slightly varied colour so repeated parts do not look stamped. */
  vary(hex, amount = 0.06) {
    const c = new THREE.Color(hex)
    const k = 1 + (this.rnd() - 0.5) * 2 * amount
    return '#' + c.multiplyScalar(k).getHexString()
  }
  group(name) {
    const root = new THREE.Group()
    root.name = name
    const mats = {
      matte: new THREE.MeshStandardMaterial({ name: 'matte', vertexColors: true, roughness: 0.9, metalness: 0 }),
      glow: new THREE.MeshStandardMaterial({ name: 'glow', vertexColors: true, roughness: 0.6, emissive: new THREE.Color('#eef6ff'), emissiveIntensity: 0.9 }),
      sign: new THREE.MeshStandardMaterial({ name: 'sign', vertexColors: true, roughness: 0.6, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35 }),
    }
    for (const [mat, geos] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), mats[mat])
      mesh.name = `${name}_${mat}`
      root.add(mesh)
    }
    return root
  }
}

/** A row of shop shutters, signs and windows on a building front facing +Z. */
function facade(k, x0, w, h, z, wall, sign) {
  k.block(w, h, 0.4, k.vary(wall), [x0 + w / 2, 0, z - 0.2])
  // Ground-floor shop: rolling shutter with ribs, sign board above.
  k.block(w - 0.6, 2.4, 0.06, '#3a332e', [x0 + w / 2, 0, z + 0.01])
  for (let y = 0.2; y < 2.3; y += 0.3) k.box(w - 0.7, 0.05, 0.04, k.vary(C.steel, 0.1), [x0 + w / 2, y, z + 0.06])
  k.box(w - 0.5, 0.6, 0.08, sign, [x0 + w / 2, 2.8, z + 0.05], undefined, 'sign')
  for (let i = 0; i < 4; i++) k.box(w * 0.12, 0.08, 0.02, C.paper, [x0 + 0.7 + i * w * 0.2, 2.8, z + 0.1], undefined, 'sign')
  // Upper floors: windows with green shutters, small balconies, the odd AC box.
  for (let y = 3.6; y < h - 1; y += 3.2) {
    for (let x = x0 + 0.9; x < x0 + w - 0.8; x += 1.7) {
      k.block(0.9, 1.3, 0.05, '#3a332e', [x, y, z + 0.01])
      if (k.rnd() < 0.6) { k.block(0.42, 1.3, 0.04, C.shutter, [x - 0.66, y, z + 0.05]); k.block(0.42, 1.3, 0.04, C.shutter, [x + 0.66, y, z + 0.05]) }
      if (k.rnd() < 0.2) k.block(0.7, 0.45, 0.45, '#e9e6de', [x + 0.1, y - 0.6, z + 0.25])
    }
    k.block(w * 0.4, 0.12, 0.9, k.vary(C.concreteDark), [x0 + w * 0.55, y - 0.25, z + 0.45])
    for (let i = 0; i <= 4; i++) k.block(0.03, 0.85, 0.03, C.ink, [x0 + w * 0.35 + i * w * 0.1, y - 0.13, z + 0.88])
    k.box(w * 0.4, 0.04, 0.04, C.ink, [x0 + w * 0.55, y + 0.74, z + 0.88])
  }
}

function tube(k, len, at) {
  k.box(len + 0.1, 0.06, 0.1, '#d9d6cc', [at[0], at[1] + 0.05, at[2]])
  k.cyl(0.025, 0.025, len, C.tube, at, [0, 0, Math.PI / 2], 8, 'glow')
}

// ─── microbus stop (Shubra street, mid-morning) ─────────────────────────────
function microbusStop() {
  const k = new Kit(5)
  k.block(18, 0.02, 7, C.asphalt, [0, -0.02, 1.4])
  for (let x = -8; x < 9; x += 2.2) k.box(1.1, 0.01, 0.12, '#cfc6b4', [x, 0.005, 2.6])
  // Kerb painted black and white, then the tiled sidewalk.
  for (let i = 0; i < 22; i++) k.block(0.8, 0.17, 0.25, i % 2 ? C.ink : C.whitewash, [-8.4 + i * 0.8, 0, -2.2])
  for (let x = -8.5; x < 9; x += 1) for (let z = -2.85; z > -5.5; z -= 1) k.tile(0.97, 0.97, k.vary(C.concrete, 0.07), [x, 0.16, z])
  // Building fronts.
  facade(k, -9, 5.2, 9.5, -5.4, '#d9c7a8', '#a8432f')
  facade(k, -3.8, 6.2, 8.2, -5.6, '#c9b79a', '#3b6a9a')
  facade(k, 2.4, 6.6, 10.5, -5.3, '#b8ab98', C.amber)
  // Bus-stop shelter: two poles, a faded green roof, a concrete bench and the fare board (the money accent).
  for (const x of [-1.4, 1.4]) k.block(0.08, 2.5, 0.08, '#6f6a62', [x, 0.16, -3.3])
  k.box(3.4, 0.06, 1.3, '#5f7f6a', [0, 2.7, -3.35], [0.08, 0, 0])
  k.block(2.2, 0.45, 0.45, C.concreteDark, [0, 0.16, -3.6])
  k.box(0.62, 0.42, 0.04, MONEY, [1.4, 1.75, -3.24], undefined, 'sign')
  for (let i = 0; i < 3; i++) k.box(0.42, 0.05, 0.02, C.paper, [1.4, 1.86 - i * 0.11, -3.21], undefined, 'sign')
  // Kiosk with a drinks fridge.
  k.block(1.7, 2.2, 1.3, '#c98a2a', [-4.2, 0.16, -3.6])
  k.block(1.9, 0.08, 1.6, C.woodDark, [-4.2, 2.36, -3.55])
  k.block(0.7, 1.5, 0.08, '#9ec2d6', [-4.45, 0.3, -2.92], undefined, 'sign')
  for (let i = 0; i < 4; i++) k.block(0.6, 0.02, 0.06, C.paper, [-4.45, 0.55 + i * 0.32, -2.87])
  for (let i = 0; i < 6; i++) k.block(0.12, 0.25, 0.06, [C.red, C.amber, C.blue][i % 3], [-3.9 + (i % 3) * 0.17, 1.2 + Math.floor(i / 3) * 0.32, -2.92])
  // Lamp post with a fluorescent tube.
  k.block(0.12, 4.4, 0.12, '#6f6a62', [4.6, 0.16, -2.6])
  k.box(1.2, 0.08, 0.08, '#6f6a62', [4.1, 4.5, -2.6])
  tube(k, 0.9, [3.8, 4.38, -2.6])
  // Street clutter: crates by the kiosk, a tyre, a palm-frond broom.
  for (let i = 0; i < 3; i++) k.block(0.5, 0.32, 0.38, k.vary(C.woodLight), [-5.6 + (i % 2) * 0.15, 0.16 + i * 0.32, -3.2])
  k.add(new THREE.TorusGeometry(0.32, 0.12, 4, 10), '#2a2624', [6.5, 0.28, -3.0], [Math.PI / 2.4, 0, 0])
  k.block(0.05, 1.4, 0.05, C.woodDark, [-2.6, 0.16, -4.9], [0.2, 0, 0])
  return k.group('microbus_stop')
}

// ─── market / grocer stall ───────────────────────────────────────────────────
function marketStall() {
  const k = new Kit(9)
  k.block(14, 0.02, 6, '#6a645e', [0, -0.02, 2.2])
  for (let x = -6.5; x < 7; x += 1) for (let z = -0.5; z > -3.6; z -= 1) k.tile(0.97, 0.97, k.vary(C.concrete, 0.07), [x, 0.12, z])
  // Shop front: whitewash with the mint band, dark interior with shelves of rice, oil and tins.
  const zb = -3.4
  k.block(14, 6, 0.3, C.whitewash, [0, 0, zb - 0.15])
  k.block(14, 1.4, 0.02, C.mint, [0, 0.12, zb + 0.01])
  k.block(14, 0.05, 0.03, C.mintDark, [0, 1.52, zb + 0.02])
  k.block(4.6, 2.8, 0.04, '#3a2f28', [0, 0.12, zb + 0.03])
  for (let s = 0; s < 3; s++) {
    const y = 0.7 + s * 0.75
    k.block(4.4, 0.04, 0.3, C.woodDark, [0, y, zb + 0.18])
    for (let x = -2.05; x < 2.1; x += 0.42) {
      const r = k.rnd()
      if (r < 0.35) k.block(0.22, 0.32, 0.18, k.vary('#d8c49a'), [x, y + 0.04, zb + 0.18])
      else if (r < 0.65) k.cyl(0.05, 0.06, 0.34, k.vary('#e0b23a'), [x, y + 0.21, zb + 0.18], undefined, 6)
      else if (r < 0.85) k.cyl(0.06, 0.06, 0.12, k.vary(C.red), [x, y + 0.1, zb + 0.18], undefined, 8)
    }
  }
  // Striped awning, tilted toward the street, with a tube under it.
  for (let i = 0; i < 12; i++) k.box(0.5, 0.04, 2.0, i % 2 ? '#efe3c8' : '#b5503c', [-2.75 + i * 0.5, 2.85, zb + 1.0], [0.32, 0, 0])
  tube(k, 1.2, [0, 2.6, zb + 0.35])
  // Stepped wooden stall: two tiers of crates with produce heaps, each with a green price tag (the money accent).
  const produce = [['#c8402f', 0.06], ['#e08a2a', 0.07], ['#4f8a3c', 0.05], ['#b89a6a', 0.06], ['#b8c46a', 0.065], ['#4a2c4a', 0.07], ['#e6c43a', 0.05], ['#c9a07a', 0.06]]
  k.block(4.4, 0.55, 0.9, C.wood, [0, 0.12, -1.1])
  k.block(4.4, 0.9, 0.7, C.woodDark, [0, 0.12, -1.9])
  produce.forEach(([color, r], i) => {
    const back = i >= 4
    const x = -1.65 + (i % 4) * 1.1
    const y = back ? 1.02 : 0.67
    const z = back ? -1.9 : -1.1
    k.block(1.0, 0.2, 0.62, k.vary(C.woodLight), [x, y, z])
    k.ball(0.44, k.vary(color, 0.04), [x, y + 0.2, z], [1.05, 0.38, 0.64], [7, 3])
    for (let j = 0; j < 4; j++) k.ball(r * 1.3, k.vary(color, 0.12), [x - 0.32 + k.rnd() * 0.64, y + 0.32 + k.rnd() * 0.06, z - 0.18 + k.rnd() * 0.36])
    k.block(0.015, 0.28, 0.015, C.woodDark, [x + 0.36, y + 0.2, z + 0.24])
    k.box(0.22, 0.14, 0.02, MONEY, [x + 0.36, y + 0.55, z + 0.25], undefined, 'sign')
    k.box(0.14, 0.03, 0.01, C.paper, [x + 0.36, y + 0.55, z + 0.265], undefined, 'sign')
  })
  // Hanging brass scale.
  k.block(0.02, 0.6, 0.02, C.ink, [1.9, 1.95, -0.8])
  k.cyl(0.22, 0.16, 0.06, '#b08a3a', [1.9, 1.92, -0.8], undefined, 12)
  // Bread on a palm-crate rack, and a wooden cart with guavas.
  k.block(0.9, 0.7, 0.6, C.woodLight, [-3.3, 0.12, -1.4])
  for (let i = 0; i < 7; i++) k.cyl(0.17, 0.17, 0.04, k.vary('#c99a5a'), [-3.6 + (i % 4) * 0.2, 0.86 + Math.floor(i / 4) * 0.05, -1.5 + (i % 2) * 0.2], [0.2, 0, 0.1], 8)
  k.block(1.8, 0.12, 1.0, C.wood, [3.6, 0.75, -0.5])
  k.block(1.8, 0.2, 0.06, C.woodDark, [3.6, 0.87, -0.03])
  for (const z of [-0.95, -0.05]) k.add(new THREE.TorusGeometry(0.34, 0.05, 4, 10), C.woodDark, [3.3, 0.4, z], [0, 0, 0])
  k.block(0.05, 0.75, 0.05, C.woodDark, [4.4, 0, -0.5])
  for (let i = 0; i < 10; i++) k.ball(0.09, k.vary('#b8c46a', 0.1), [2.9 + k.rnd() * 1.4, 0.95, -0.85 + k.rnd() * 0.7])
  return k.group('market_stall')
}

// ─── clinic / pharmacy counter ──────────────────────────────────────────────
function pharmacyCounter() {
  const k = new Kit(13)
  // Checker tile floor like the flat, walls in whitewash over mint.
  for (let x = -3; x < 3.1; x += 0.6) for (let z = -2.7; z < 2.0; z += 0.6) {
    const light = (Math.round(x / 0.6) + Math.round(z / 0.6)) % 2 === 0
    k.tile(0.59, 0.59, k.vary(light ? C.tileA : C.tileB, 0.04), [x, 0, z])
  }
  const zb = -3.0
  k.block(6.6, 3.6, 0.2, C.whitewash, [0, 0, zb - 0.1])
  k.block(6.6, 1.3, 0.02, C.mint, [0, 0, zb + 0.01])
  k.block(6.6, 0.05, 0.03, C.mintDark, [0, 1.3, zb + 0.02])
  for (const x of [-3.3, 3.3]) {
    k.block(0.2, 3.6, 5.2, C.whitewash, [x, 0, -0.5])
    k.block(0.02, 1.3, 5.2, C.mint, [x + (x < 0 ? 0.11 : -0.11), 0, -0.5])
  }
  // Shelving behind the counter: medicine boxes in white, faded blue, red and orange.
  const boxColors = ['#f3f0e8', '#f3f0e8', '#6f9cc9', C.red, C.amber, '#5aa39a', '#e9e6de']
  for (const sx of [-1.9, 0, 1.9]) {
    k.block(1.7, 2.6, 0.04, '#d9d6cc', [sx, 0, zb + 0.04])
    for (let s = 0; s < 4; s++) {
      const y = 0.45 + s * 0.55
      k.block(1.7, 0.03, 0.34, '#e9e6de', [sx, y, zb + 0.2])
      let x = sx - 0.78
      while (x < sx + 0.74) {
        const w = 0.12 + k.rnd() * 0.14
        const h = 0.14 + k.rnd() * 0.2
        if (k.rnd() < 0.88) k.block(w, h, 0.18, boxColors[Math.floor(k.rnd() * boxColors.length)], [x + w / 2, y + 0.03, zb + 0.2])
        x += w + 0.02
      }
    }
  }
  // Counter with a laminate top and a glass display front.
  k.block(4.2, 0.95, 0.7, C.wood, [0.3, 0, -1.6])
  k.block(4.3, 0.05, 0.78, '#cfc8b8', [0.3, 0.95, -1.6])
  k.block(3.9, 0.5, 0.02, '#9ec2d6', [0.3, 0.35, -1.24], undefined, 'sign')
  for (let i = 0; i < 9; i++) k.block(0.14, 0.12, 0.1, boxColors[i % boxColors.length], [-1.4 + i * 0.4, 0.4, -1.32])
  // Cash register with the green display: the scene's money accent.
  k.block(0.42, 0.22, 0.36, '#3a332e', [1.7, 1.0, -1.7])
  k.box(0.26, 0.1, 0.03, MONEY, [1.7, 1.32, -1.62], [-0.3, 0, 0], 'sign')
  k.block(0.08, 0.12, 0.08, '#3a332e', [1.7, 1.2, -1.7])
  // Paper bag and a prescription on the counter.
  k.block(0.2, 0.26, 0.12, '#d8c49a', [0.2, 1.0, -1.5])
  k.box(0.22, 0.005, 0.3, C.paper, [-0.5, 1.0, -1.45], [0, 0.3, 0])
  // Lit pharmacy cross (white on faded blue) and two ceiling tubes.
  k.box(0.9, 0.9, 0.06, '#2f5f8f', [0, 3.0, zb + 0.06])
  k.box(0.6, 0.18, 0.02, '#ffffff', [0, 3.0, zb + 0.1], undefined, 'glow')
  k.box(0.18, 0.6, 0.02, '#ffffff', [0, 3.0, zb + 0.1], undefined, 'glow')
  tube(k, 1.2, [-1.4, 3.45, -1.2])
  tube(k, 1.2, [1.6, 3.45, -1.2])
  // Waiting chairs (orange plastic), a wall clock and a faded poster.
  for (let i = 0; i < 3; i++) {
    const x = -2.85
    const z = -0.6 + i * 0.55
    k.block(0.45, 0.05, 0.45, C.amber, [x + 0.1, 0.45, z])
    k.block(0.05, 0.45, 0.45, C.amber, [x - 0.12, 0.48, z])
    for (const dz of [-0.18, 0.18]) k.block(0.03, 0.45, 0.03, C.steel, [x + 0.25, 0, z + dz])
  }
  k.cyl(0.18, 0.18, 0.04, '#f6f2ea', [3.18, 2.5, -1.8], [0, 0, Math.PI / 2], 16)
  k.box(0.02, 0.12, 0.02, C.ink, [3.15, 2.53, -1.8])
  k.box(0.02, 0.7, 0.5, '#c9b48e', [-3.18, 1.9, 0.4])
  k.box(0.02, 0.3, 0.35, '#3b7dd8', [-3.16, 2.0, 0.4])
  return k.group('pharmacy_counter')
}

const exporter = new GLTFExporter()
mkdirSync(OUT, { recursive: true })
for (const [file, build] of [['microbus_stop', microbusStop], ['market_stall', marketStall], ['pharmacy_counter', pharmacyCounter]]) {
  const glb = await exporter.parseAsync(build(), { binary: true })
  writeFileSync(`${OUT}/${file}.glb`, Buffer.from(glb))
  console.log(`${OUT}/${file}.glb ${(glb.byteLength / 1024).toFixed(1)} KB`)
}
