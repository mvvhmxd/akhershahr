// Situation-scene models (story 005, scenes v2) as small self-hosted GLBs.
//   node scripts/build-scene-models.mjs [scene ...]
// Writes assets/models/scenes/<scene>.glb. Each scene is three.js primitives (architecture, local props) plus CC0
// props from scripts/scene-src/ (Kenney, Quaternius, Kay/Isa Lousberg via poly.pizza; see assets/models/CREDITS.md),
// all baked to vertex colours and merged into one mesh per material, from a seeded RNG, so a rerun gives the same
// bytes. Signs with Arabic text are NOT here: they are drawn at runtime (situations.json "signs"). Palette: the solo look in src/scene/apartment.ts and src/styles/main.css (whitewash, faded
// mint, concrete, worn wood, cheap fluorescent white) with money green #13a35a used once per scene, on money.
import { mkdirSync, writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { Kit } from './scene-kit.mjs'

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
// Asphalt with a black-and-white kerb, tiled sidewalk, three building fronts, a drinks kiosk, a lamp post and the
// stop's fare board (the money accent). The microbus itself is the street model, placed by JSON at an angle so it
// fits whole in a portrait frame.
function microbusStop() {
  const k = new Kit(5)
  k.block(20, 0.02, 9, C.asphalt, [0, -0.02, 2.2])
  for (let x = -9; x < 10; x += 2.2) k.box(1.1, 0.01, 0.12, '#cfc6b4', [x, 0.005, 3.4])
  for (let i = 0; i < 26; i++) k.block(0.8, 0.17, 0.25, i % 2 ? C.ink : C.whitewash, [-10 + i * 0.8, 0, -2.2])
  for (let x = -9.5; x < 10; x += 1) for (let z = -2.85; z > -5.5; z -= 1) k.tile(0.97, 0.97, k.vary(C.concrete, 0.07), [x, 0.16, z])
  facade(k, -10, 5.4, 9.5, -5.4, '#d9c7a8', '#a8432f')
  facade(k, -4.6, 6.2, 8.2, -5.6, '#c9b79a', '#3b6a9a')
  facade(k, 1.6, 6.6, 10.5, -5.3, '#b8ab98', C.amber)
  facade(k, 8.2, 4.6, 7.5, -5.5, '#d6c3a4', '#5f8578')
  // The stop: a pole with the fare board, a low concrete bench, a palm in a kerb pit.
  k.block(0.08, 2.4, 0.08, '#6f6a62', [-3.3, 0.16, -2.65])
  k.block(0.9, 0.62, 0.05, '#2b2622', [-3.3, 2.0, -2.62])
  k.block(2.0, 0.42, 0.42, C.concreteDark, [-4.4, 0.16, -3.3])
  k.prop('q_palm_tree', { at: [5.6, 0.16, -3.0], size: 5.0, axis: 'y', yaw: 0.6 })
  k.block(1.0, 0.05, 1.0, '#6b5a44', [5.6, 0.16, -3.0])
  // Kiosk with a drinks fridge and hanging snacks.
  k.block(1.8, 2.3, 1.3, '#c98a2a', [-6.6, 0.16, -3.7])
  k.block(2.1, 0.08, 1.7, C.woodDark, [-6.6, 2.46, -3.6])
  k.block(0.72, 1.5, 0.08, '#9ec2d6', [-6.9, 0.3, -3.02], undefined, 'glow')
  for (let i = 0; i < 4; i++) k.block(0.62, 0.02, 0.06, C.paper, [-6.9, 0.55 + i * 0.32, -2.97])
  for (let i = 0; i < 6; i++) k.block(0.12, 0.25, 0.06, [C.red, C.amber, C.blue][i % 3], [-6.25 + (i % 3) * 0.17, 1.25 + Math.floor(i / 3) * 0.32, -3.02])
  for (let i = 0; i < 3; i++) k.block(0.5, 0.32, 0.38, k.vary(C.woodLight), [-7.9 + (i % 2) * 0.15, 0.16 + i * 0.32, -3.3])
  // Lamp post with a fluorescent tube.
  k.block(0.12, 4.6, 0.12, '#6f6a62', [2.6, 0.16, -2.6])
  k.box(1.2, 0.08, 0.08, '#6f6a62', [2.1, 4.7, -2.6])
  tube(k, 0.9, [1.8, 4.58, -2.6])
  k.add(new THREE.TorusGeometry(0.32, 0.12, 4, 10), '#2a2624', [7.4, 0.28, -3.0], [Math.PI / 2.4, 0, 0])
  return k.group('microbus_stop')
}

// ─── market: Shubra grocer with a ration counter ────────────────────────────
// Street in front (+Z), tiled sidewalk, the shop front at z = -3.6 with an open, shelved interior. In front: a
// stepped wooden stall with KayKit veg crates and heaps, watermelons on the ground, aish baladi on a palm crate,
// and the ration corner (sacks of rice and sugar, oil bottles) by the door. Price tags carry the money green.
function marketStall() {
  const k = new Kit(9)
  k.block(16, 0.02, 8, C.asphalt, [0, -0.02, 3.2])
  for (let i = 0; i < 20; i++) k.block(0.8, 0.13, 0.22, i % 2 ? C.ink : C.whitewash, [-7.6 + i * 0.8, 0, 0.6])
  for (let x = -7.5; x < 8; x += 1) for (let z = 0.0; z > -3.7; z -= 1) k.tile(0.97, 0.97, k.vary(C.concrete, 0.07), [x, 0.12, z])
  const zb = -3.6
  // Building front: whitewash ground floor with the mint dado, a darker upper floor with shuttered windows.
  k.block(16, 3.4, 0.3, C.whitewash, [0, 0.12, zb - 0.15])
  k.block(16, 1.1, 0.03, C.mint, [0, 0.12, zb + 0.01])
  k.block(16, 0.05, 0.04, C.mintDark, [0, 1.22, zb + 0.02])
  k.block(16, 3.4, 0.3, '#d9c7a8', [0, 3.52, zb - 0.15])
  k.block(16, 0.18, 0.5, C.concreteDark, [0, 3.44, zb + 0.1])
  k.block(3.5, 0.8, 0.08, '#3a332e', [0, 3.36, zb + 0.38])
  for (const x of [-5.6, -2.4, 2.4, 5.6]) {
    k.block(1.0, 1.4, 0.05, '#3a332e', [x, 4.3, zb + 0.01])
    k.block(0.48, 1.4, 0.05, C.shutter, [x - 0.75, 4.3, zb + 0.04]); k.block(0.48, 1.4, 0.05, C.shutter, [x + 0.75, 4.3, zb + 0.04])
    k.block(1.4, 0.08, 0.3, C.concreteDark, [x, 4.22, zb + 0.15])
  }
  k.block(0.7, 0.45, 0.45, '#e9e6de', [-2.4 + 0.2, 3.62, zb + 0.25])
  // Shop opening with rolled-up shutter, dark interior and three shelves of rice packs, oil, tins and tea.
  k.block(5.2, 2.9, 0.04, '#2e2620', [0, 0.12, zb + 0.03])
  k.block(5.4, 0.28, 0.2, '#4a4540', [0, 2.95, zb + 0.08])
  for (let s = 0; s < 3; s++) {
    const y = 0.75 + s * 0.68
    k.block(5.0, 0.04, 0.34, C.woodDark, [0, y, zb + 0.2])
    for (let x = -2.3; x < 2.35; x += 0.36) {
      const r = k.rnd()
      if (r < 0.3) k.block(0.24, 0.3, 0.16, k.vary(s === 0 ? '#e9dcc0' : '#d8c49a'), [x, y + 0.04, zb + 0.2])
      else if (r < 0.55) { k.cyl(0.055, 0.065, 0.3, k.vary('#e0b23a'), [x, y + 0.19, zb + 0.2], undefined, 8); k.cyl(0.03, 0.03, 0.06, C.red, [x, y + 0.37, zb + 0.2], undefined, 6) }
      else if (r < 0.75) k.cyl(0.07, 0.07, 0.13, k.vary(r < 0.65 ? C.red : C.blue), [x, y + 0.105, zb + 0.2], undefined, 10)
      else if (r < 0.9) k.block(0.2, 0.22, 0.12, k.vary('#3d7a4a'), [x, y + 0.04, zb + 0.2])
    }
  }
  // Fridge glow on the left of the interior; tube under the awning.
  k.block(0.8, 1.9, 0.5, '#e9e6de', [-2.1, 0.12, zb + 0.3])
  k.block(0.62, 1.4, 0.02, '#cfe6f0', [-2.1, 0.45, zb + 0.56], undefined, 'glow')
  // Striped awning, tilted toward the street.
  for (let i = 0; i < 12; i++) k.box(0.5, 0.04, 1.9, i % 2 ? '#efe3c8' : '#b5503c', [-2.75 + i * 0.5, 3.0, zb + 0.95], [0.3, 0, 0])
  for (let i = 0; i < 12; i++) k.box(0.5, 0.22, 0.02, i % 2 ? '#efe3c8' : '#b5503c', [-2.75 + i * 0.5, 2.62, zb + 1.86])
  tube(k, 1.2, [0, 2.7, zb + 0.4])
  // Stepped wooden stall: KayKit crates on the front tier, heaps on the back tier.
  k.block(4.6, 0.62, 1.0, C.wood, [0.3, 0.12, -1.2])
  k.block(4.6, 0.04, 1.02, C.woodLight, [0.3, 0.74, -1.2])
  k.block(4.6, 1.0, 0.8, C.woodDark, [0.3, 0.12, -2.05])
  const crates = ['kay_crate_tomatoes', 'kay_crate_onions', 'kay_crate_lettuce', 'kay_crate_carrots']
  crates.forEach((name, i) => k.prop(name, { at: [-1.15 + i * 0.98, 0.76, -1.2], size: 0.92, yaw: 0, tilt: 0.12 }))
  const heaps = [['#e08a2a', 0.075], ['#c9a07a', 0.07], ['#4a2c4a', 0.08], ['#e6c43a', 0.06]]
  heaps.forEach(([color, r], i) => {
    const x = -1.15 + i * 0.98
    k.block(0.9, 0.16, 0.62, k.vary(C.woodLight), [x, 1.12, -2.05])
    k.ball(0.4, k.vary(color, 0.04), [x, 1.3, -2.05], [1.05, 0.34, 0.66], [8, 4])
    for (let j = 0; j < 7; j++) k.ball(r * 1.4, k.vary(color, 0.12), [x - 0.3 + k.rnd() * 0.6, 1.42 + k.rnd() * 0.05, -2.2 + k.rnd() * 0.3])
  })
  // Price tags on sticks (green boards; the text is a runtime sign in front of each).
  for (let i = 0; i < 4; i++) k.block(0.015, 0.34, 0.015, C.woodDark, [-0.78 + i * 0.98, 0.76, -0.78])
  // Hanging brass scale over the stall.
  k.block(0.02, 0.5, 0.02, C.ink, [1.95, 2.05, -1.6])
  k.cyl(0.24, 0.17, 0.06, '#b08a3a', [1.95, 2.03, -1.6], undefined, 12)
  for (const a of [0, 2.1, 4.2]) k.box(0.01, 0.42, 0.01, C.ink, [1.95 + Math.cos(a) * 0.12, 2.27, -1.6 + Math.sin(a) * 0.12])
  // Watermelons on straw at the stall's right foot.
  k.block(1.3, 0.06, 0.8, '#d8b46a', [3.3, 0.12, -1.0])
  k.prop('kenney_watermelon', { at: [3.0, 0.18, -1.15], size: 0.5, yaw: 0.4 })
  k.prop('kenney_watermelon', { at: [3.55, 0.18, -0.85], size: 0.5, yaw: 1.9 })
  // Aish baladi: round flat loaves stacked on a palm crate, left of the stall.
  k.prop('q_crate', { at: [-2.7, 0.12, -1.0], size: 0.7, yaw: 0.2, recolor: { Wood: '#b08d58', DarkWood: '#8a6a3e' } })
  for (let i = 0; i < 9; i++) k.cyl(0.16, 0.17, 0.035, k.vary('#c99a5a', 0.08), [-2.85 + (i % 3) * 0.17, 0.86 + Math.floor(i / 3) * 0.04, -1.08 + (i % 2) * 0.14], [0.15 * (k.rnd() - 0.5), 0, 0.15 * (k.rnd() - 0.5)], 10)
  // Ration corner at the door's right: sacks of rice and sugar, a row of oil bottles on a low crate.
  k.prop('q_bags', { at: [3.2, 0.12, -2.7], size: 1.1, yaw: -0.3, recolor: { Bag: '#e6dcc4' } })
  k.prop('q_bags', { at: [4.3, 0.12, -2.95], size: 0.95, yaw: 0.5, recolor: { Bag: '#d8c9a4' } })
  k.block(1.1, 0.34, 0.5, C.woodLight, [4.6, 0.12, -1.9])
  for (let i = 0; i < 6; i++) { k.cyl(0.06, 0.07, 0.32, '#e0b23a', [4.15 + i * 0.18, 0.62, -1.9], undefined, 8); k.cyl(0.03, 0.03, 0.06, C.red, [4.15 + i * 0.18, 0.81, -1.9], undefined, 6) }
  // A plastic stool and a crate of empties: the grocer's corner.
  k.cyl(0.18, 0.2, 0.42, C.blue, [-3.6, 0.33, -2.4], undefined, 10)
  k.prop('kay_crate', { at: [-4.4, 0.12, -2.6], size: 0.6, yaw: 0.5 })
  return k.group('market_stall')
}

// ─── clinic / pharmacy counter ──────────────────────────────────────────────
// A neighbourhood pharmacy seen from the customer side: checker floor, whitewash over mint walls, three bays of
// medicine shelves behind a glass-fronted counter, the lit cross above, a scale-and-blood-pressure corner with
// waiting chairs on the left. The till's green display is the money accent. Signs are runtime.
function pharmacyCounter() {
  const k = new Kit(13)
  for (let x = -3.6; x < 3.7; x += 0.6) for (let z = -2.7; z < 2.4; z += 0.6) {
    const light = (Math.round(x / 0.6) + Math.round(z / 0.6)) % 2 === 0
    k.tile(0.59, 0.59, k.vary(light ? C.tileA : C.tileB, 0.04), [x, 0, z])
  }
  const zb = -3.0
  k.block(7.6, 3.8, 0.2, C.whitewash, [0, 0, zb - 0.1])
  k.block(7.6, 1.2, 0.02, C.mint, [0, 0, zb + 0.01])
  k.block(7.6, 0.05, 0.03, C.mintDark, [0, 1.2, zb + 0.02])
  for (const x of [-3.8, 3.8]) {
    k.block(0.2, 3.8, 5.6, C.whitewash, [x, 0, -0.3])
    k.block(0.02, 1.2, 5.6, C.mint, [x + (x < 0 ? 0.11 : -0.11), 0, -0.3])
    k.block(0.03, 0.05, 5.6, C.mintDark, [x + (x < 0 ? 0.11 : -0.11), 1.2, -0.3])
  }
  // Shelving behind the counter: white bays, medicine boxes in white, faded blue, red, orange and teal.
  const boxColors = ['#f3f0e8', '#f3f0e8', '#f3f0e8', '#6f9cc9', C.red, C.amber, '#5aa39a', '#e9e6de', '#c9d7e8']
  for (const sx of [-2.1, 0, 2.1]) {
    k.block(2.0, 2.9, 0.36, '#e9e6de', [sx, 0, zb + 0.1])
    k.block(1.9, 2.8, 0.02, '#d2cec3', [sx, 0.05, zb + 0.29])
    for (const side of [-1, 1]) k.block(0.05, 2.9, 0.4, '#f6f2ea', [sx + side * 0.98, 0, zb + 0.3])
    for (let s = 0; s < 5; s++) {
      const y = 0.3 + s * 0.52
      k.block(1.9, 0.03, 0.38, '#f6f2ea', [sx, y, zb + 0.32])
      let x = sx - 0.88
      while (x < sx + 0.84) {
        const w = 0.1 + k.rnd() * 0.14
        const h = 0.13 + k.rnd() * 0.22
        const r = k.rnd()
        if (r < 0.78) k.block(w, h, 0.2, boxColors[Math.floor(k.rnd() * boxColors.length)], [x + w / 2, y + 0.03, zb + 0.34])
        else if (r < 0.9) k.cyl(0.04, 0.04, 0.16, k.rnd() < 0.5 ? '#8a5a2a' : '#f6f2ea', [x + 0.05, y + 0.11, zb + 0.34], undefined, 8)
        x += w + 0.02
      }
    }
  }
  // Counter: wood base, laminate top, glass display front with boxes inside.
  k.block(5.0, 0.98, 0.72, C.wood, [0.6, 0, -1.55])
  k.block(5.1, 0.05, 0.8, '#d8d2c4', [0.6, 0.98, -1.55])
  k.block(4.7, 0.56, 0.01, '#6f93a8', [0.6, 0.3, -1.18])
  k.block(4.7, 0.03, 0.04, '#cfe6f0', [0.6, 0.86, -1.17], undefined, 'glow')
  for (let i = 0; i < 11; i++) k.block(0.18, 0.16, 0.005, boxColors[i % boxColors.length], [-1.5 + i * 0.41, 0.36, -1.172])
  // Till with the green display (money accent), a receipt, the bag and a prescription.
  k.block(0.46, 0.2, 0.38, '#3a332e', [2.45, 1.03, -1.65])
  k.box(0.32, 0.12, 0.03, MONEY, [2.45, 1.32, -1.56], [-0.35, 0, 0], 'sign')
  k.block(0.08, 0.1, 0.08, '#3a332e', [2.45, 1.23, -1.65])
  k.prop('kenney_computer_screen', { at: [1.7, 1.03, -1.8], size: 0.5, yaw: 0.25 })
  k.block(0.22, 0.28, 0.12, '#d8c49a', [0.9, 1.03, -1.45])
  k.box(0.22, 0.005, 0.3, C.paper, [0.25, 1.035, -1.4], [0, 0.3, 0])
  k.prop('q_bottles', { at: [-0.5, 1.03, -1.7], size: 0.42, yaw: 0.4 })
  k.prop('q_health', { at: [-1.25, 1.03, -1.6], size: 0.42, yaw: -0.2, recolor: { Green: '#f3f0e8', DarkGreen: '#c9c4b8', White: C.red } })
  // Lit cross (white on faded blue) high on the back wall, two ceiling tubes.
  k.box(0.7, 0.7, 0.06, '#2f5f8f', [-3.0, 3.25, zb + 0.06])
  k.box(0.48, 0.15, 0.02, '#ffffff', [-3.0, 3.25, zb + 0.1], undefined, 'glow')
  k.box(0.15, 0.48, 0.02, '#ffffff', [-3.0, 3.25, zb + 0.1], undefined, 'glow')
  tube(k, 1.2, [-1.4, 3.6, -1.0])
  tube(k, 1.2, [1.6, 3.6, -1.0])
  // Blood-pressure corner: small table with the cuff box, a bathroom scale, two wooden chairs.
  k.prop('q_small_table', { at: [-3.15, 0, -1.9], size: 0.7, yaw: Math.PI / 2 })
  k.block(0.3, 0.12, 0.22, '#f3f0e8', [-3.2, 0.72, -1.95])
  k.box(0.14, 0.06, 0.02, '#3b7dd8', [-3.2, 0.79, -1.83])
  k.add(new THREE.TorusGeometry(0.08, 0.025, 4, 10), '#2b2622', [-3.0, 0.75, -1.8], [Math.PI / 2, 0, 0])
  k.block(0.36, 0.06, 0.36, '#e9e6de', [-2.6, 0, -2.5])
  k.prop('q_chair', { at: [-3.2, 0, -1.1], size: 0.95, axis: 'y', yaw: Math.PI / 2 })
  k.prop('q_chair', { at: [-3.2, 0, -0.4], size: 0.95, axis: 'y', yaw: Math.PI / 2 })
  // Wall clock on the right, a water cooler bottle by the door.
  k.cyl(0.2, 0.2, 0.04, '#f6f2ea', [3.68, 2.7, -1.6], [0, 0, Math.PI / 2], 16)
  k.box(0.02, 0.13, 0.02, C.ink, [3.65, 2.74, -1.6])
  k.box(0.02, 0.02, 0.1, C.ink, [3.65, 2.7, -1.57])
  k.block(0.36, 0.95, 0.36, '#e9e6de', [3.35, 0, -0.2])
  k.prop('q_water_bottle', { at: [3.35, 0.95, -0.2], size: 0.45, axis: 'y', recolor: { Plastic: '#9ec2d6', Red: '#3b7dd8' } })
  return k.group('pharmacy_counter')
}

// ─── school classroom ────────────────────────────────────────────────────────
// A government-school classroom: whitewash over a faded blue dado, the dark-green chalkboard (text is a runtime
// sign), wooden bench-desks in rows with books, a teacher's desk, a barred window and a ceiling fan.
function schoolRoom() {
  const k = new Kit(21)
  for (let x = -4; x < 4.1; x += 0.5) for (let z = -3.2; z < 3; z += 0.5) k.tile(0.49, 0.49, k.vary((Math.round(x * 2) + Math.round(z * 2)) % 2 ? '#c9bda6' : '#b8ab92', 0.04), [x, 0, z])
  const zb = -3.4
  const dado = '#6f8fa8'
  k.block(8.4, 3.8, 0.2, C.whitewash, [0, 0, zb - 0.1])
  k.block(8.4, 1.1, 0.02, dado, [0, 0, zb + 0.01])
  k.block(8.4, 0.05, 0.03, '#4f6f88', [0, 1.1, zb + 0.02])
  for (const x of [-4.2, 4.2]) {
    k.block(0.2, 3.8, 6.4, C.whitewash, [x, 0, -0.2])
    k.block(0.02, 1.1, 6.4, dado, [x + (x < 0 ? 0.11 : -0.11), 0, -0.2])
  }
  // Chalkboard with a wooden frame and chalk ledge.
  k.block(3.9, 1.6, 0.06, C.woodDark, [0.3, 1.05, zb + 0.03])
  k.block(3.7, 1.42, 0.03, '#2f4a3a', [0.3, 1.14, zb + 0.07])
  k.block(3.8, 0.05, 0.14, C.woodDark, [0.3, 1.02, zb + 0.12])
  for (let i = 0; i < 4; i++) k.block(0.08, 0.025, 0.025, i % 2 ? '#f6f2ea' : '#e8d77a', [-0.6 + i * 0.25, 1.07, zb + 0.13])
  // Flag stripes and a clock above the board; a barred window on the right wall.
  for (const [i, c] of [['0', '#c8402f'], ['1', '#f6f2ea'], ['2', '#2b2622']]) k.block(0.6, 0.13, 0.02, c, [-2.7, 2.9 - Number(i) * 0.13, zb + 0.03])
  k.block(0.03, 0.9, 0.03, C.steel, [-3.02, 2.1, zb + 0.05])
  k.cyl(0.2, 0.2, 0.04, '#f6f2ea', [2.95, 2.95, zb + 0.04], [Math.PI / 2, 0, 0], 16)
  k.box(0.02, 0.12, 0.02, C.ink, [2.95, 2.99, zb + 0.07])
  k.block(0.05, 1.5, 1.9, '#bcd6e6', [4.08, 1.2, -1.4], undefined, 'glow')
  for (let i = 0; i < 7; i++) k.block(0.04, 1.5, 0.03, C.steel, [4.03, 1.2, -2.25 + i * 0.28])
  k.block(0.12, 0.08, 2.0, C.whitewash, [4.04, 1.16, -1.4])
  // Teacher's desk and chair.
  k.prop('kenney_desk', { at: [2.6, 0, -2.5], size: 1.5, yaw: Math.PI, recolor: { wood: C.woodLight } })
  k.prop('q_chair', { at: [2.6, 0, -3.0], size: 0.95, axis: 'y', yaw: 0 })
  k.prop('kenney_books', { at: [2.2, 0.76, -2.45], size: 0.36, yaw: 0.3 })
  // Bench-desks: a sloped desk top joined to a bench, in two rows of three facing the board.
  const benchDesk = (x, z) => {
    k.block(1.5, 0.05, 0.48, C.wood, [x, 0.72, z - 0.25], [-0.08, 0, 0])
    k.block(1.5, 0.48, 0.04, C.woodDark, [x, 0.25, z - 0.48])
    k.block(1.5, 0.05, 0.32, C.wood, [x, 0.42, z + 0.25])
    k.block(1.5, 0.34, 0.04, C.woodDark, [x, 0.47, z + 0.42])
    for (const dx of [-0.7, 0.7]) { k.block(0.05, 0.75, 0.05, C.woodDark, [x + dx, 0, z - 0.45]); k.block(0.05, 0.75, 0.05, C.woodDark, [x + dx, 0, z + 0.4]); k.block(0.05, 0.04, 0.9, C.woodDark, [x + dx, 0.1, z - 0.02]) }
  }
  for (const z of [-1.3, 0.2]) for (const x of [-2.3, -0.4, 1.5]) benchDesk(x, z)
  k.prop('q_book', { at: [-2.6, 0.76, -1.58], size: 0.26, yaw: 0.3, tilt: -0.08 })
  k.prop('q_book_open', { at: [-0.4, 0.76, -1.55], size: 0.36, yaw: 0.1, tilt: -0.08 })
  k.prop('q_book', { at: [1.2, 0.76, -1.58], size: 0.26, yaw: -0.4, tilt: -0.08, recolor: { DarkRed: '#3b6a9a' } })
  k.prop('q_book', { at: [-2.0, 0.76, -0.08], size: 0.26, yaw: 1.2, tilt: -0.08, recolor: { DarkRed: '#3d7a4a' } })
  // A school bag on the front bench.
  k.block(0.32, 0.36, 0.16, '#3b6a9a', [-0.05, 0.47, 0.3])
  k.block(0.26, 0.14, 0.04, '#2f5f8f', [-0.05, 0.55, 0.39])
  // Ceiling fan.
  k.cyl(0.02, 0.02, 0.5, C.ink, [0.3, 3.55, -0.8], undefined, 6)
  k.cyl(0.12, 0.12, 0.1, '#e9e6de', [0.3, 3.28, -0.8], undefined, 10)
  for (let i = 0; i < 3; i++) k.box(0.7, 0.015, 0.12, '#e9e6de', [0.3 + Math.cos(i * 2.09) * 0.4, 3.26, -0.8 + Math.sin(i * 2.09) * 0.4], [0, -i * 2.09, 0])
  return k.group('school_room')
}

// ─── bills corner at home ────────────────────────────────────────────────────
// The flat's entrance/kitchen corner where the month's bills live: the prepaid electricity meter and fuse box, the
// gas cylinder hosed to a two-burner stove (the cylinder itself is the apartment's own model, reused by JSON), the
// water meter and tap, an electric water heater, the router on a shelf, bills taped to the wall (runtime signs).
function billsCorner() {
  const k = new Kit(27)
  for (let x = -3.4; x < 3.5; x += 0.6) for (let z = -2.6; z < 2.0; z += 0.6) k.tile(0.59, 0.59, k.vary((Math.round(x / 0.6) + Math.round(z / 0.6)) % 2 ? C.tileA : C.tileB, 0.04), [x, 0, z])
  const zb = -2.8
  k.block(7.2, 3.4, 0.2, C.whitewash, [0, 0, zb - 0.1])
  k.block(7.2, 1.2, 0.02, C.mint, [0, 0, zb + 0.01])
  k.block(7.2, 0.05, 0.03, C.mintDark, [0, 1.2, zb + 0.02])
  k.block(0.2, 3.4, 4.8, C.whitewash, [-3.6, 0, -0.4])
  k.block(0.02, 1.2, 4.8, C.mint, [-3.49, 0, -0.4])
  // Kitchen half (right): white wall tiles, a marble counter, the stove, the sink and tap.
  for (let x = 0.4; x < 3.6; x += 0.25) for (let y = 0.9; y < 2.0; y += 0.25) k.block(0.24, 0.24, 0.01, k.vary('#f2efe6', 0.03), [x, y, zb + 0.03])
  k.block(3.2, 0.86, 0.6, '#d9d2c2', [2.0, 0, zb + 0.32])
  k.block(3.3, 0.05, 0.66, '#cfc8b8', [2.0, 0.86, zb + 0.34])
  for (let i = 0; i < 3; i++) k.block(0.96, 0.7, 0.02, '#c9c1ae', [0.95 + i * 1.05, 0.08, zb + 0.63])
  k.block(0.9, 0.12, 0.5, '#3a332e', [1.2, 0.91, zb + 0.35])
  for (const dx of [-0.2, 0.2]) k.add(new THREE.TorusGeometry(0.11, 0.025, 4, 10), C.ink, [1.2 + dx, 1.04, zb + 0.35], [Math.PI / 2, 0, 0])
  k.block(0.7, 0.06, 0.45, '#b9b9b4', [2.7, 0.88, zb + 0.35])
  k.block(0.04, 0.32, 0.04, C.steel, [2.7, 0.91, zb + 0.15])
  k.box(0.04, 0.04, 0.2, C.steel, [2.7, 1.22, zb + 0.24])
  // Gas hose from the stove down to where the cylinder stands.
  for (let i = 0; i < 6; i++) k.box(0.03, 0.03, 0.22, '#d98a1f', [0.7 - i * 0.07, 0.8 - i * 0.12, zb + 0.55 + i * 0.03], [0.6, 0, 0])
  // Water heater high on the wall, water meter low by the tap, with its pipes.
  k.cyl(0.24, 0.24, 0.85, '#f3f0e8', [3.0, 2.45, zb + 0.28], [0, 0, Math.PI / 2], 12)
  k.block(0.12, 0.08, 0.02, '#c8402f', [3.0, 2.2, zb + 0.52], undefined, 'warm')
  k.block(0.04, 0.9, 0.04, C.steel, [3.3, 1.2, zb + 0.06])
  k.cyl(0.12, 0.12, 0.08, '#2f5f8f', [3.3, 0.45, zb + 0.1], [Math.PI / 2, 0, 0], 12)
  k.cyl(0.08, 0.08, 0.02, '#e9e6de', [3.3, 0.45, zb + 0.15], [Math.PI / 2, 0, 0], 12)
  k.block(0.04, 0.45, 0.04, C.steel, [3.3, 0, zb + 0.06])
  // Entrance half (left): the electricity meter cabinet, the prepaid meter with its amber screen, the fuse box.
  k.block(1.2, 1.3, 0.16, '#d6cdbd', [-2.4, 1.3, zb + 0.08])
  k.block(0.42, 0.6, 0.12, '#f3f0e8', [-2.65, 1.6, zb + 0.2])
  k.block(0.3, 0.12, 0.02, '#d98a1f', [-2.65, 1.98, zb + 0.27], undefined, 'warm')
  for (let i = 0; i < 9; i++) k.block(0.06, 0.05, 0.02, '#3a332e', [-2.75 + (i % 3) * 0.1, 1.68 + Math.floor(i / 3) * 0.08, zb + 0.27])
  k.block(0.08, 0.04, 0.01, '#c8402f', [-2.5, 1.72, zb + 0.27], undefined, 'warm')
  k.block(0.36, 0.5, 0.1, '#b9b1a2', [-2.05, 1.7, zb + 0.2])
  for (let i = 0; i < 4; i++) k.block(0.05, 0.12, 0.03, i === 1 ? '#c8402f' : '#2b2622', [-2.17 + i * 0.08, 1.95, zb + 0.26])
  for (let i = 0; i < 3; i++) k.box(0.02, 1.2, 0.02, ['#c8402f', '#2b2622', '#3b7dd8'][i], [-2.3 + i * 0.04, 3.0, zb + 0.05])
  // Shelf with the router (blinking lights are 'glow'), a phone charging, a key bowl.
  k.block(1.3, 0.04, 0.3, C.woodLight, [-1.0, 1.4, zb + 0.15])
  for (const dx of [-0.5, 0.5]) k.block(0.03, 0.15, 0.25, C.woodDark, [-1.0 + dx, 1.25, zb + 0.15])
  k.block(0.36, 0.06, 0.22, '#f3f0e8', [-1.25, 1.44, zb + 0.15])
  for (const dx of [-0.12, 0.12]) k.block(0.02, 0.22, 0.02, '#f3f0e8', [-1.25 + dx, 1.5, zb + 0.08])
  for (let i = 0; i < 4; i++) k.block(0.025, 0.012, 0.01, '#5ad1ff', [-1.37 + i * 0.06, 1.47, zb + 0.265], undefined, 'glow')
  k.prop('q_phone', { at: [-0.75, 1.44, zb + 0.15], size: 0.16, yaw: 0.3 })
  k.box(0.01, 0.4, 0.01, C.ink, [-1.25, 1.2, zb + 0.04])
  // Shoe rack and a doormat by the flat's door on the left wall.
  k.block(0.04, 2.2, 1.0, C.woodDark, [-3.48, 0, -0.6])
  k.block(0.02, 0.06, 0.06, '#b08a3a', [-3.45, 1.05, -0.2])
  k.block(0.9, 0.02, 0.6, '#8a4a3a', [-2.9, 0, -0.6])
  k.prop('isa_slippers', { at: [-2.4, 0.02, -2.2], size: 0.35, yaw: 0.4 })
  // Water jerrycan and a bucket under the tap.
  k.cyl(0.16, 0.14, 0.32, '#3b7dd8', [3.1, 0.16, -1.8], undefined, 10)
  k.block(0.28, 0.42, 0.18, '#e9e6de', [2.55, 0, -1.9])
  return k.group('bills_corner')
}

// ─── workplace: a government office desk ────────────────────────────────────
// Whitewash over beige, a desk buried in green file folders, an old monitor, the tea glass, a metal cabinet, a
// barred window with a fan, and the pay envelope on the desk (the money accent).
function officeDesk() {
  const k = new Kit(31)
  for (let x = -3.6; x < 3.7; x += 0.6) for (let z = -2.6; z < 2.2; z += 0.6) k.tile(0.59, 0.59, k.vary((Math.round(x / 0.6) + Math.round(z / 0.6)) % 2 ? '#c9bda6' : '#b5a88f', 0.04), [x, 0, z])
  const zb = -2.9
  k.block(7.4, 3.8, 0.2, C.whitewash, [0, 0, zb - 0.1])
  k.block(7.4, 1.2, 0.02, '#c9b48e', [0, 0, zb + 0.01])
  k.block(7.4, 0.05, 0.03, '#a8946e', [0, 1.2, zb + 0.02])
  for (const x of [-3.7, 3.7]) { k.block(0.2, 3.8, 5.0, C.whitewash, [x, 0, -0.4]); k.block(0.02, 1.2, 5.0, '#c9b48e', [x + (x < 0 ? 0.11 : -0.11), 0, -0.4]) }
  // Window with bars on the back wall, left; a wall fan beside it.
  k.block(1.6, 1.4, 0.04, '#bcd6e6', [-1.9, 1.5, zb + 0.02], undefined, 'glow')
  for (let i = 0; i < 6; i++) k.block(0.03, 1.4, 0.03, C.steel, [-2.55 + i * 0.26, 1.5, zb + 0.06])
  k.block(1.8, 0.08, 0.2, C.whitewash, [-1.9, 1.42, zb + 0.1])
  k.cyl(0.25, 0.25, 0.06, '#e9e6de', [-0.6, 2.7, zb + 0.15], [Math.PI / 2, 0, 0], 12)
  k.cyl(0.08, 0.1, 0.18, '#e9e6de', [-0.6, 2.7, zb + 0.05], [Math.PI / 2, 0, 0], 8)
  // Metal filing cabinets and a shelf of binders.
  for (const x of [1.9, 2.6]) {
    k.block(0.62, 1.45, 0.55, '#8f9a94', [x, 0, zb + 0.32])
    for (let d = 0; d < 4; d++) { k.block(0.56, 0.3, 0.02, '#a3ada7', [x, 0.08 + d * 0.34, zb + 0.6]); k.block(0.14, 0.03, 0.03, '#d6dbd8', [x, 0.28 + d * 0.34, zb + 0.62]) }
  }
  for (let i = 0; i < 12; i++) k.block(0.08, 0.32, 0.26, ['#3d7a4a', '#c8402f', '#3b6a9a', '#d8c49a'][i % 4], [1.7 + i * 0.1, 1.45, zb + 0.3])
  for (let i = 0; i < 3; i++) k.block(0.5, 0.06, 0.36, k.vary('#d8c49a'), [2.9, 1.45 + i * 0.06, zb + 0.3], [0, k.rnd() * 0.3, 0])
  // The desk with folders, monitor, tea, phone, stamp, and the pay envelope.
  k.prop('kenney_desk', { at: [0.2, 0, -1.7], size: 2.0, yaw: Math.PI, recolor: { wood: C.woodDark } })
  k.prop('q_office_chair', { at: [0.4, 0, -2.45], size: 1.05, axis: 'y', yaw: 0 })
  const top = 0.76
  k.prop('kenney_computer_screen', { at: [0.7, top, -1.95], size: 0.62, yaw: -0.2 })
  for (let i = 0; i < 7; i++) k.block(0.36, 0.05, 0.26, k.vary(i % 3 ? '#3d7a4a' : '#d8c49a', 0.05), [-0.45 + (k.rnd() - 0.5) * 0.04, top + i * 0.05, -1.75], [0, (k.rnd() - 0.5) * 0.25, 0])
  for (let i = 0; i < 4; i++) k.block(0.36, 0.05, 0.26, k.vary('#c9b48e', 0.05), [-0.05, top + i * 0.05, -1.55], [0, (k.rnd() - 0.5) * 0.3, 0])
  k.prop('kenney_cup_tea', { at: [0.95, top, -1.45], size: 0.14, axis: 'y' })
  k.prop('q_phone', { at: [-0.85, top, -1.5], size: 0.24, yaw: 0.5 })
  k.block(0.26, 0.012, 0.14, MONEY, [0.35, top, -1.4], [0, 0.25, 0], 'sign')
  k.block(0.22, 0.004, 0.1, '#b9e8c9', [0.35, top + 0.012, -1.4], [0, 0.25, 0])
  // Visitor chair in front of the desk, a waste basket, a calendar on the wall.
  k.prop('q_chair', { at: [-1.5, 0, -0.9], size: 0.95, axis: 'y', yaw: 2.6 })
  k.cyl(0.16, 0.13, 0.32, '#6f6a62', [1.4, 0.16, -1.2], undefined, 8)
  k.block(0.5, 0.7, 0.02, '#f6f2ea', [0.6, 1.65, zb + 0.02])
  k.block(0.5, 0.18, 0.03, '#c8402f', [0.6, 2.17, zb + 0.03])
  return k.group('office_desk')
}

// ─── street café (ahwa) ──────────────────────────────────────────────────────
// The neighbourhood ahwa spilling onto the sidewalk: tiled floor, a tea counter with a kettle and glasses inside the
// open front, metal tables with tea glasses and a backgammon board, wooden chairs, a shisha, a wall TV with football.
function ahwa() {
  const k = new Kit(41)
  k.block(16, 0.02, 7, C.asphalt, [0, -0.02, 3.2])
  for (let i = 0; i < 20; i++) k.block(0.8, 0.13, 0.22, i % 2 ? C.ink : C.whitewash, [-7.6 + i * 0.8, 0, 0.6])
  for (let x = -7.5; x < 8; x += 1) for (let z = 0.0; z > -3.7; z -= 1) k.tile(0.97, 0.97, k.vary('#cbbfa8', 0.07), [x, 0.12, z])
  const zb = -3.6
  k.block(16, 3.4, 0.3, '#c9b79a', [0, 0.12, zb - 0.15])
  k.block(16, 1.0, 0.03, '#5f8578', [0, 0.12, zb + 0.01])
  k.block(16, 3.4, 0.3, '#d9c7a8', [0, 3.52, zb - 0.15])
  for (const x of [-5, -1.8, 1.8, 5]) { k.block(1.0, 1.4, 0.05, '#3a332e', [x, 4.3, zb + 0.01]); k.block(0.48, 1.4, 0.05, C.shutter, [x - 0.75, 4.3, zb + 0.04]); k.block(0.48, 1.4, 0.05, C.shutter, [x + 0.75, 4.3, zb + 0.04]) }
  k.block(3.4, 0.8, 0.08, '#3a332e', [0, 3.36, zb + 0.38])
  // Open front: dark interior, the tea counter with a kettle, glasses and the sugar tin; a mirror and the TV.
  k.block(5.6, 2.9, 0.04, '#5a4636', [0, 0.12, zb + 0.03])
  k.block(2.6, 1.0, 0.6, '#7b5536', [-1.2, 0.12, zb + 0.4])
  k.block(2.7, 0.05, 0.66, '#cfc8b8', [-1.2, 1.12, zb + 0.4])
  k.prop('isa_kettle', { at: [-1.9, 1.17, zb + 0.4], size: 0.3, axis: 'y' })
  k.cyl(0.14, 0.14, 0.06, '#3a332e', [-1.9, 1.15, zb + 0.4], undefined, 10)
  for (let i = 0; i < 8; i++) k.cyl(0.035, 0.03, 0.09, '#c98a3a', [-1.4 + (i % 4) * 0.1, 1.215, zb + 0.3 + Math.floor(i / 4) * 0.12], undefined, 6)
  k.cyl(0.08, 0.08, 0.2, '#b9b9b4', [-0.4, 1.27, zb + 0.45], undefined, 10)
  k.block(1.4, 0.8, 0.06, '#1f1d22', [1.4, 1.8, zb + 0.1])
  k.block(1.3, 0.7, 0.02, '#2f8a3e', [1.4, 1.85, zb + 0.14], undefined, 'sign')
  k.block(0.03, 0.7, 0.01, '#e9f4e9', [1.4, 1.85, zb + 0.155], undefined, 'sign')
  k.add(new THREE.TorusGeometry(0.13, 0.012, 3, 12), '#e9f4e9', [1.4, 1.85, zb + 0.155], [0, 0, 0], 'sign')
  k.ball(0.03, '#ffffff', [1.1, 1.7, zb + 0.16], [1, 1, 0.3], [6, 4], 'sign')
  // Awning in faded green and cream.
  for (let i = 0; i < 12; i++) k.box(0.5, 0.04, 1.6, i % 2 ? '#efe3c8' : '#5f8578', [-2.75 + i * 0.5, 3.0, zb + 0.8], [0.3, 0, 0])
  tube(k, 1.2, [0, 2.75, zb + 0.4])
  // Two tables on the sidewalk with chairs; tea glasses, a tawla board, a phone.
  const table = (x, z) => {
    k.cyl(0.42, 0.42, 0.04, '#b9b9b4', [x, 0.86, z], undefined, 14)
    k.cyl(0.03, 0.03, 0.72, '#6f6a62', [x, 0.48, z], undefined, 6)
    k.cyl(0.24, 0.26, 0.04, '#6f6a62', [x, 0.14, z], undefined, 10)
  }
  table(-1.2, -1.5); table(1.6, -1.3)
  k.prop('q_chair', { at: [-1.95, 0.12, -1.6], size: 0.95, axis: 'y', yaw: Math.PI / 2 })
  k.prop('q_chair', { at: [-0.5, 0.12, -1.9], size: 0.95, axis: 'y', yaw: -2.2 })
  k.prop('q_chair', { at: [2.3, 0.12, -1.5], size: 0.95, axis: 'y', yaw: -Math.PI / 2 })
  k.prop('q_chair', { at: [1.3, 0.12, -2.05], size: 0.95, axis: 'y', yaw: 0.3 })
  for (const [x, z] of [[-1.35, -1.35], [-1.0, -1.65], [1.45, -1.2]]) { k.cyl(0.035, 0.03, 0.09, '#c98a3a', [x, 0.93, z], undefined, 6); k.cyl(0.06, 0.06, 0.01, '#e9e6de', [x, 0.885, z], undefined, 8) }
  k.block(0.42, 0.04, 0.3, '#7b5536', [1.7, 0.88, -1.4], [0, 0.4, 0])
  for (let i = 0; i < 6; i++) k.cyl(0.02, 0.02, 0.012, i % 2 ? '#2b2622' : '#f6f2ea', [1.6 + (i % 3) * 0.06, 0.925, -1.48 + Math.floor(i / 3) * 0.1], undefined, 8)
  // Shisha by the left table: base, stem, bowl, coal glow, hose.
  k.cyl(0.13, 0.09, 0.3, '#3b7d8a', [-0.6, 0.27, -1.05], undefined, 10)
  k.cyl(0.02, 0.02, 0.5, '#b08a3a', [-0.6, 0.67, -1.05], undefined, 6)
  k.cyl(0.08, 0.05, 0.08, '#8a4a3a', [-0.6, 0.95, -1.05], undefined, 8)
  k.cyl(0.06, 0.06, 0.02, '#ff7a3a', [-0.6, 1.0, -1.05], undefined, 8, 'warm')
  for (let i = 0; i < 6; i++) k.box(0.025, 0.025, 0.18, '#3a332e', [-0.7 - i * 0.07, 0.6 - i * 0.05 + (i > 3 ? 0.1 : 0), -1.1 - i * 0.05], [0.3, 0.6, 0])
  // Stacked chairs and a crate of empties by the wall.
  k.prop('kay_crate', { at: [-4.2, 0.12, -2.9], size: 0.55, yaw: 0.3 })
  k.prop('q_chair', { at: [3.6, 0.12, -2.9], size: 0.95, axis: 'y', yaw: 0.2 })
  k.prop('q_chair', { at: [3.6, 0.5, -2.9], size: 0.95, axis: 'y', yaw: 0.2 })
  return k.group('ahwa')
}

// ─── clothes shop ────────────────────────────────────────────────────────────
// A small shop on a downtown arcade: rails of shirts and galabeyas, a mannequin, the shoe wall with boots and
// slippers, a mirror, the counter. Prices and the sale banner are runtime signs.
function clothesShop() {
  const k = new Kit(53)
  for (let x = -3.6; x < 3.7; x += 0.6) for (let z = -2.6; z < 2.2; z += 0.6) k.tile(0.59, 0.59, k.vary((Math.round(x / 0.6) + Math.round(z / 0.6)) % 2 ? '#e2d9c8' : '#cfc3ad', 0.04), [x, 0, z])
  const zb = -2.9
  k.block(7.4, 3.8, 0.2, '#efe6d4', [0, 0, zb - 0.1])
  for (const x of [-3.7, 3.7]) k.block(0.2, 3.8, 5.0, '#efe6d4', [x, 0, -0.4])
  k.block(7.4, 0.12, 0.05, '#b08a3a', [0, 2.6, zb + 0.02])
  // Shirt rail along the back wall: hanging shirts as thin boxes with a collar.
  const shirt = (x, z, c, yaw = 0) => {
    k.block(0.46, 0.66, 0.06, c, [x, 1.25, z], [0, yaw, 0])
    k.block(0.16, 0.06, 0.07, k.vary(c, 0.2), [x, 1.88, z], [0, yaw, 0])
    k.box(0.01, 0.12, 0.01, C.steel, [x, 1.98, z])
  }
  k.block(3.2, 0.03, 0.03, C.steel, [-1.4, 2.04, zb + 0.35])
  for (const x of [-3.0, 0.2]) k.block(0.03, 2.04, 0.03, C.steel, [x, 0, zb + 0.35])
  const shirts = ['#3b6a9a', '#f3f0e8', '#c8402f', '#6f8fa8', '#d8c49a', '#3d7a4a', '#f3f0e8', '#2b2622', '#d98a1f', '#8a4a6a']
  shirts.forEach((c, i) => shirt(-2.85 + i * 0.32, zb + 0.35 + (i % 2) * 0.03, c, 1.35))
  // Free-standing round rail with galabeyas (long), front left.
  k.cyl(0.03, 0.03, 1.8, C.steel, [-2.3, 0.9, -1.1], undefined, 6)
  k.add(new THREE.TorusGeometry(0.45, 0.02, 4, 16), C.steel, [-2.3, 1.78, -1.1], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 7; i++) { const a = i * 0.9; k.block(0.4, 1.3, 0.05, ['#e9e6de', '#6f8fa8', '#8a6a4a', '#3b6a9a'][i % 4], [-2.3 + Math.cos(a) * 0.45, 0.45, -1.1 + Math.sin(a) * 0.45], [0, -a + Math.PI / 2, 0]) }
  k.cyl(0.3, 0.3, 0.04, '#6f6a62', [-2.3, 0.02, -1.1], undefined, 10)
  // Mannequin in a shirt and trousers, front right.
  k.cyl(0.2, 0.2, 0.04, '#6f6a62', [2.2, 0.02, -1.0], undefined, 10)
  k.cyl(0.025, 0.025, 0.5, C.steel, [2.2, 0.27, -1.0], undefined, 6)
  k.block(0.34, 0.8, 0.2, '#2f3e5a', [2.2, 0.5, -1.0])
  k.block(0.44, 0.6, 0.24, '#f3f0e8', [2.2, 1.3, -1.0])
  k.ball(0.13, '#e9e2d6', [2.2, 2.08, -1.0], [1, 1.2, 1], [8, 6])
  k.cyl(0.05, 0.06, 0.12, '#e9e2d6', [2.2, 1.95, -1.0], undefined, 8)
  // Shoe wall on the right: slanted shelves with boots and slippers.
  for (let s = 0; s < 4; s++) k.block(1.6, 0.03, 0.34, '#f6f2ea', [2.5, 0.4 + s * 0.48, zb + 0.2], [0.15, 0, 0])
  for (let s = 0; s < 4; s++) for (let i = 0; i < 4; i++) k.prop(s % 2 ? 'isa_boots' : 'isa_slippers', { at: [1.9 + i * 0.38, 0.43 + s * 0.48, zb + 0.2], size: 0.26, yaw: 0.3 + (i % 2) * 0.2, tint: ['#ffffff', '#d8c9a4', '#9aa7b8', '#c9a07a'][(s + i) % 4] })
  // Counter with a till and folded shirts, a full-length mirror on the left wall.
  k.block(1.6, 0.95, 0.6, '#7b5536', [0.4, 0, -2.0])
  k.block(1.7, 0.04, 0.66, '#cfc8b8', [0.4, 0.95, -2.0])
  for (let i = 0; i < 3; i++) k.block(0.36, 0.06, 0.28, shirts[i + 2], [0.0, 0.99 + i * 0.06, -2.0])
  k.block(0.36, 0.18, 0.3, '#3a332e', [0.85, 0.99, -2.05])
  k.block(0.04, 1.8, 0.7, '#b08a3a', [-3.58, 0.2, 0.2])
  k.block(0.02, 1.7, 0.6, '#cfe0ea', [-3.55, 0.25, 0.2], undefined, 'glow')
  tube(k, 1.2, [-1.2, 3.5, -1.0]); tube(k, 1.2, [1.6, 3.5, -1.0])
  return k.group('clothes_shop')
}

// ─── shared street pieces for the second batch ──────────────────────────────
/** Asphalt, a black-and-white kerb at z = 0.6 and a tiled sidewalk back to z = -3.7, `w` metres wide. */
function streetFront(k, w = 16, tile = C.concrete) {
  k.block(w, 0.02, 8, C.asphalt, [0, -0.02, 3.2])
  for (let i = 0; i < w / 0.8; i++) k.block(0.8, 0.13, 0.22, i % 2 ? C.ink : C.whitewash, [-w / 2 + 0.4 + i * 0.8, 0, 0.6])
  for (let x = -w / 2 + 0.5; x < w / 2; x += 1) for (let z = 0.0; z > -3.7; z -= 1) k.tile(0.97, 0.97, k.vary(tile, 0.07), [x, 0.12, z])
}
/** A two-storey building front at z = zb: ground-floor wall with a dado, an upper floor with shuttered windows. */
function buildingFront(k, zb, wall = C.whitewash, upper = '#d9c7a8', dado = C.mint, w = 16) {
  k.block(w, 3.4, 0.3, wall, [0, 0.12, zb - 0.15])
  k.block(w, 1.0, 0.03, dado, [0, 0.12, zb + 0.01])
  k.block(w, 3.4, 0.3, upper, [0, 3.52, zb - 0.15])
  k.block(w, 0.18, 0.5, C.concreteDark, [0, 3.44, zb + 0.1])
  for (let x = -w / 2 + 2.4; x < w / 2 - 1; x += 3.2) {
    k.block(1.0, 1.4, 0.05, '#3a332e', [x, 4.3, zb + 0.01])
    k.block(0.48, 1.4, 0.05, C.shutter, [x - 0.75, 4.3, zb + 0.04]); k.block(0.48, 1.4, 0.05, C.shutter, [x + 0.75, 4.3, zb + 0.04])
    k.block(1.4, 0.08, 0.3, C.concreteDark, [x, 4.22, zb + 0.15])
  }
}

// ─── stairwell and the landlord's door ──────────────────────────────────────
// An old Shubra stairwell: terrazzo landing, a flight going up on the right with an iron rail, scuffed two-tone
// walls, the landlord's heavy wooden door with brass, a meter row, mailboxes and a bare bulb. Signs are runtime.
function stairwell() {
  const k = new Kit(61)
  for (let x = -3.4; x < 3.5; x += 0.5) for (let z = -2.6; z < 2.0; z += 0.5) k.tile(0.49, 0.49, k.vary('#bdb3a2', 0.06), [x, 0, z])
  const zb = -2.8
  k.block(7.0, 4.2, 0.2, '#d6cdbd', [0, 0, zb - 0.1])
  k.block(7.0, 1.4, 0.02, '#8a7a62', [0, 0, zb + 0.01])
  k.block(7.0, 0.05, 0.03, '#6b5d48', [0, 1.4, zb + 0.02])
  k.block(0.2, 4.2, 4.8, '#d6cdbd', [-3.5, 0, -0.4]); k.block(0.02, 1.4, 4.8, '#8a7a62', [-3.39, 0, -0.4])
  // Scuffs and a damp patch on the wall.
  for (let i = 0; i < 6; i++) k.block(0.2 + k.rnd() * 0.5, 0.1 + k.rnd() * 0.3, 0.01, k.vary('#c4b9a5', 0.05), [-3 + k.rnd() * 5, 1.6 + k.rnd() * 1.8, zb + 0.02])
  // The landlord's door: wooden panels, brass knob and number plate, a doormat; the flat number is a runtime sign.
  k.block(1.3, 2.4, 0.12, '#6b4a33', [-1.4, 0, zb + 0.06])
  k.block(1.46, 0.1, 0.16, '#4a3424', [-1.4, 2.4, zb + 0.08])
  for (const x of [-1.73, -1.07]) for (const y of [0.25, 1.35]) k.block(0.5, 0.9, 0.03, '#7b5536', [-1.4 + (x + 1.4), y, zb + 0.13])
  k.ball(0.04, '#c9a24a', [-0.88, 1.1, zb + 0.16])
  k.block(0.14, 0.04, 0.03, '#c9a24a', [-1.4, 1.75, zb + 0.14])
  k.block(1.0, 0.02, 0.6, '#8a4a3a', [-1.4, 0, zb + 0.5])
  k.prop('isa_slippers', { at: [-0.75, 0.02, zb + 0.55], size: 0.3, yaw: 0.6 })
  // Mailboxes and the electricity meter row.
  for (let i = 0; i < 6; i++) k.block(0.26, 0.3, 0.12, k.vary('#8f9a94', 0.08), [0.3 + (i % 3) * 0.28, 1.35 + Math.floor(i / 3) * 0.32, zb + 0.06])
  for (let i = 0; i < 4; i++) { k.block(0.22, 0.32, 0.1, '#f3f0e8', [-3.0 + i * 0.3, 2.3, zb + 0.06]); k.block(0.14, 0.05, 0.01, '#d98a1f', [-3.0 + i * 0.3, 2.4, zb + 0.115], undefined, 'warm') }
  // The flight going up on the right, with landing, iron rail and wooden handrail.
  for (let i = 0; i < 9; i++) k.block(1.4, 0.18, 0.3, k.vary('#cfc6b4', 0.04), [2.4, i * 0.18, -0.2 - i * 0.3])
  for (let i = 0; i < 9; i++) k.block(1.4, i * 0.18, 0.3, '#b9b1a2', [2.4, 0, -0.2 - i * 0.3])
  for (let i = 0; i < 9; i++) k.block(0.025, 0.9, 0.025, '#2b2622', [1.72, i * 0.18 + 0.18, -0.2 - i * 0.3])
  k.box(0.06, 0.06, 3.0, '#6b4a33', [1.72, 1.08 + 0.81, -1.4], [Math.atan2(1.62, 2.7), 0, 0])
  k.block(0.2, 4.2, 4.8, '#d6cdbd', [3.4, 0, -0.4])
  // A bare bulb on a flex, and a broom leaning by the stairs.
  k.box(0.01, 0.6, 0.01, C.ink, [0.2, 3.7, -1.2])
  k.ball(0.07, '#fff3c8', [0.2, 3.36, -1.2], [1, 1.3, 1], [6, 4], 'warm')
  k.block(0.04, 1.3, 0.04, C.woodDark, [1.5, 0, -2.5], [0.25, 0, 0])
  return k.group('stairwell')
}

// ─── street kiosk ────────────────────────────────────────────────────────────
// A corner kiosk: green-and-cream box with a counter window, a lit drinks fridge, strips of chips bags, phone
// top-up cards on a board (the money accent is the top-up price), a wall clock, crates and a plastic stool.
function kiosk() {
  const k = new Kit(67)
  streetFront(k)
  buildingFront(k, -3.6, '#c9b79a', '#d9c7a8', '#5f8578')
  const kx = -0.2, kz = -1.9
  k.block(3.0, 2.5, 1.6, '#e6dfcf', [kx, 0.12, kz])
  k.block(3.0, 0.9, 0.02, '#3d7a4a', [kx, 0.12, kz + 0.81])
  k.block(3.4, 0.1, 2.0, '#3d7a4a', [kx, 2.62, kz + 0.1])
  k.block(3.4, 0.5, 0.06, '#3d7a4a', [kx, 2.25, kz + 1.08], [-0.2, 0, 0])
  // Window counter with goods behind it.
  k.block(1.8, 1.2, 0.04, '#2e2620', [kx - 0.3, 1.02, kz + 0.8])
  k.block(2.0, 0.06, 0.4, C.woodLight, [kx - 0.3, 0.98, kz + 0.98])
  for (let s = 0; s < 3; s++) for (let i = 0; i < 9; i++) k.block(0.14, 0.18, 0.06, k.vary([C.red, C.amber, C.blue, '#3d7a4a', '#e8c43a'][(i + s) % 5], 0.1), [kx - 1.1 + i * 0.2, 1.1 + s * 0.35, kz + 0.85])
  for (let i = 0; i < 5; i++) k.cyl(0.035, 0.035, 0.12, [C.red, '#e8c43a', '#3b7dd8'][i % 3], [kx - 0.9 + i * 0.12, 1.07, kz + 1.0], undefined, 8)
  // Chips strips hanging from the canopy.
  for (let r = 0; r < 4; r++) for (let j = 0; j < 4; j++) k.block(0.18, 0.24, 0.04, k.vary([C.amber, C.red, '#e8c43a', C.blue][r], 0.08), [kx - 1.35 + r * 0.22, 1.25 + j * 0.27, kz + 1.06], [0, 0, (k.rnd() - 0.5) * 0.2])
  // Lit drinks fridge on the right side of the kiosk.
  k.block(0.8, 1.9, 0.6, '#c8402f', [kx + 1.9, 0.12, kz + 0.4])
  k.block(0.64, 1.4, 0.02, '#a9cfe0', [kx + 1.9, 0.45, kz + 0.71], undefined, 'sign')
  for (let s = 0; s < 4; s++) for (let i = 0; i < 4; i++) k.cyl(0.04, 0.04, 0.2, ['#3a2a20', '#e8c43a', '#3b7dd8', '#c8402f'][(s + i) % 4], [kx + 1.68 + i * 0.15, 0.6 + s * 0.33, kz + 0.68], undefined, 6)
  // Top-up card board on the kiosk front (cards drawn as coloured tiles; the sign over it is runtime).
  k.block(0.9, 0.7, 0.03, '#f6f2ea', [kx - 1.95, 1.3, kz + 0.82])
  for (let i = 0; i < 6; i++) k.block(0.24, 0.15, 0.01, ['#e2271f', '#f39c12', '#13a35a', '#7a3fa0', '#e2271f', '#f39c12'][i], [kx - 2.2 + (i % 3) * 0.27, 1.38 - Math.floor(i / 3) * 0.24, kz + 0.84])
  // Crates of bottles and a stool.
  k.prop('kay_crate', { at: [kx + 1.5, 0.12, kz + 1.4], size: 0.55, yaw: 0.2 })
  k.prop('kay_crate', { at: [kx + 1.55, 0.5, kz + 1.4], size: 0.55, yaw: -0.1 })
  k.cyl(0.18, 0.2, 0.42, C.blue, [kx - 2.4, 0.33, kz + 1.6], undefined, 10)
  k.cyl(0.18, 0.18, 0.04, '#f6f2ea', [kx + 1.2, 2.1, kz + 0.82], [Math.PI / 2, 0, 0], 14)
  k.box(0.015, 0.11, 0.01, C.ink, [kx + 1.2, 2.13, kz + 0.85])
  k.box(0.08, 0.015, 0.01, C.ink, [kx + 1.23, 2.1, kz + 0.85])
  return k.group('kiosk')
}

// ─── street wedding tent ─────────────────────────────────────────────────────
// A wedding on the street: a khayamiya-patterned tent (red, blue, cream bands) closing the street, strings of coloured
// bulbs, rows of gilt chairs, the couple's sofa (kousha) on a stage, and a three-tier cake on a table.
function weddingTent() {
  const k = new Kit(71)
  k.block(14, 0.02, 9, C.asphalt, [0, -0.02, 0.5])
  const zb = -3.6
  // Tent back wall and side walls in bands; a pelmet with zigzags.
  const bands = ['#b5302a', '#2f5f8f', '#efe3c8', '#3d7a4a', '#efe3c8', '#2f5f8f']
  for (let i = 0; i < 6; i++) k.block(12, 0.6, 0.05, bands[i], [0, i * 0.6, zb])
  for (let x = -5.75; x < 6; x += 0.5) { k.box(0.35, 0.35, 0.02, bands[(Math.round(x * 2) + 12) % 6], [x, 1.5, zb + 0.04], [0, 0, Math.PI / 4]); k.box(0.2, 0.2, 0.02, '#e8c43a', [x, 1.5, zb + 0.05], [0, 0, Math.PI / 4]) }
  for (const x of [-6, 6]) for (let i = 0; i < 6; i++) k.block(0.05, 0.6, 6.5, bands[(i + 2) % 6], [x, i * 0.6, -0.4])
  for (let x = -5.8; x < 6; x += 0.4) k.add(new THREE.ConeGeometry(0.2, 0.35, 3), x % 0.8 ? '#b5302a' : '#e8c43a', [x, 3.42, -0.4], [Math.PI, 0, 0])
  k.block(12, 0.2, 0.06, '#b5302a', [0, 3.5, -0.4])
  // Strings of bulbs across the tent (warm glow material), in sagging rows.
  const bulbs = ['#ff5a5a', '#ffd84a', '#5ab4ff', '#7affa0', '#ff9a3a']
  for (let r = 0; r < 4; r++) for (let i = 0; i <= 24; i++) {
    const t = i / 24
    k.ball(0.05, bulbs[(i + r) % 5], [-5.8 + t * 11.6, 3.35 - Math.sin(t * Math.PI) * 0.45, zb + 0.5 + r * 1.2], [1, 1, 1], [5, 3], 'warm')
  }
  // Stage with the couple's gilt sofa and flowers.
  k.block(4.2, 0.35, 1.6, '#e9e6de', [0, 0, zb + 0.9])
  k.block(2.2, 0.5, 0.7, '#f6f2ea', [0, 0.35, zb + 0.6])
  k.block(2.4, 1.2, 0.15, '#c9a24a', [0, 0.35, zb + 0.25])
  k.block(2.0, 0.9, 0.06, '#f6f2ea', [0, 0.55, zb + 0.34])
  for (const x of [-1.25, 1.25]) k.block(0.2, 0.75, 0.7, '#c9a24a', [x, 0.35, zb + 0.6])
  for (let i = 0; i < 8; i++) k.ball(0.18, i % 2 ? '#f6f2ea' : '#e88aa0', [-1.9 + i * 0.54, 0.45, zb + 1.55], [1, 0.8, 1], [6, 4])
  // Rows of gilt chairs.
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { if (r === 1 && (i === 2 || i === 3)) continue; k.prop('q_chair', { at: [-3.2 + i * 1.25 + (i > 2 ? 0.6 : 0), 0, -0.6 + r * 1.2], size: 0.95, axis: 'y', yaw: Math.PI, recolor: { Wood: '#c9a24a' } }) }
  // The cake table on the right: white cloth, three tiers, a knife.
  k.block(1.2, 0.78, 0.8, '#f6f2ea', [3.6, 0, -2.0])
  k.cyl(0.32, 0.32, 0.22, '#fff6ea', [3.6, 0.89, -2.0], undefined, 16)
  k.cyl(0.24, 0.24, 0.2, '#fff6ea', [3.6, 1.1, -2.0], undefined, 16)
  k.cyl(0.16, 0.16, 0.18, '#fff6ea', [3.6, 1.29, -2.0], undefined, 16)
  for (const [y, r] of [[0.79, 0.33], [1.0, 0.25], [1.2, 0.17]]) k.add(new THREE.TorusGeometry(r, 0.02, 4, 16), '#e88aa0', [3.6, y + 0.01, -2.0], [Math.PI / 2, 0, 0])
  k.ball(0.06, '#e88aa0', [3.6, 1.42, -2.0])
  k.box(0.02, 0.01, 0.3, '#d6dbd8', [3.25, 0.79, -1.75], [0, 0.6, 0])
  // Speakers either side of the stage.
  for (const x of [-2.6, 2.6]) { k.block(0.5, 1.1, 0.4, '#2b2622', [x, 0, zb + 0.5]); k.cyl(0.14, 0.14, 0.02, '#4a4540', [x, 0.75, zb + 0.71], [Math.PI / 2, 0, 0], 10); k.cyl(0.08, 0.08, 0.02, '#4a4540', [x, 0.35, zb + 0.71], [Math.PI / 2, 0, 0], 10) }
  return k.group('wedding_tent')
}

// ─── subsidised bread window ─────────────────────────────────────────────────
// A government bakery: a barred serving window with a ledge, palm-rib crates of aish baladi cooling on racks, the
// ration card reader, a queue rail, and the oven glow behind. Prices are runtime signs.
function breadLine() {
  const k = new Kit(73)
  streetFront(k)
  buildingFront(k, -3.6, '#d6cdbd', '#c9b79a', '#b9a98f')
  // The window: dark opening with the oven's orange glow, bars, a steel ledge, bread stacked on it.
  k.block(2.6, 1.6, 0.04, '#2e2620', [0.4, 0.9, -3.57])
  k.block(1.6, 0.6, 0.02, '#ff8a3a', [0.6, 1.3, -3.56], undefined, 'warm')
  for (let i = 0; i < 9; i++) k.block(0.03, 1.6, 0.03, '#2b2622', [-0.8 + i * 0.3, 0.9, -3.48])
  k.block(2.8, 0.06, 0.45, '#b9b9b4', [0.4, 0.9, -3.35])
  for (let i = 0; i < 12; i++) k.cyl(0.17, 0.18, 0.03, k.vary('#c99a5a', 0.08), [-0.4 + (i % 4) * 0.38, 0.95 + Math.floor(i / 4) * 0.035, -3.3], [0.1 * (k.rnd() - 0.5), 0, 0.1 * (k.rnd() - 0.5)], 10)
  // Card reader on a bracket by the window.
  k.block(0.22, 0.3, 0.1, '#3a332e', [2.0, 1.2, -3.45])
  k.block(0.14, 0.08, 0.01, '#d98a1f', [2.0, 1.4, -3.39], undefined, 'warm')
  // Racks of palm-rib crates with bread cooling, left of the window.
  for (let r = 0; r < 3; r++) for (let i = 0; i < 2; i++) {
    const x = -3.0 + i * 1.0, y = 0.12 + r * 0.42, z = -2.9
    k.block(0.9, 0.08, 0.7, '#b08d58', [x, y + 0.3, z])
    for (const dx of [-0.43, 0.43]) k.block(0.04, 0.42, 0.04, '#8a6a3e', [x + dx, y, z + 0.33])
    for (let j = 0; j < 4; j++) k.cyl(0.16, 0.17, 0.03, k.vary('#c99a5a', 0.08), [x - 0.2 + (j % 2) * 0.4, y + 0.4, z - 0.15 + Math.floor(j / 2) * 0.3], undefined, 10)
  }
  // Queue rail in front of the window, a bread bag on it.
  for (const x of [-0.8, 0.6, 2.0]) k.block(0.05, 1.0, 0.05, C.steel, [x, 0.12, -1.8])
  k.box(2.9, 0.05, 0.05, C.steel, [0.6, 1.1, -1.8])
  k.box(2.9, 0.05, 0.05, C.steel, [0.6, 0.65, -1.8])
  k.block(0.3, 0.36, 0.2, '#f3f0e8', [1.6, 1.12, -1.8])
  k.block(0.5, 0.5, 0.5, '#8a6a3e', [3.4, 0.12, -2.9])
  k.prop('q_bags', { at: [4.4, 0.12, -3.0], size: 1.0, yaw: 0.3, recolor: { Bag: '#e6dcc4' } })
  return k.group('bread_line')
}

// ─── butane cylinder delivery cart ──────────────────────────────────────────
// The gas man's tricycle cart on a side street: a steel cargo bed stacked with blue cylinders, a spanner hanging from
// the bar (he bangs it on a cylinder to announce himself), building fronts behind. One cylinder is the apartment's
// own model, placed by JSON next to the actor.
function gasCart() {
  const k = new Kit(79)
  streetFront(k, 16, '#cbbfa8')
  buildingFront(k, -3.6, '#d9c7a8', '#c9b79a', C.mint)
  k.block(1.2, 2.5, 0.06, '#3a332e', [-3.6, 0.12, -3.55])
  k.block(1.0, 2.3, 0.02, '#6b4a33', [-3.6, 0.22, -3.51])
  // Tricycle cart: front wheel, frame, seat, bar; cargo bed with rails behind.
  const cx = 0.9, cz = 1.4
  const wheel = (x, z, r) => { k.add(new THREE.TorusGeometry(r, 0.04, 4, 14), '#2b2622', [x, r, z], [0, 0, 0]); for (let i = 0; i < 4; i++) k.box(0.015, r * 2, 0.015, C.steel, [x, r, z], [0, 0, i * Math.PI / 4]) }
  wheel(cx - 2.0, cz, 0.33)
  wheel(cx - 0.2, cz - 0.55, 0.3); wheel(cx - 0.2, cz + 0.55, 0.3)
  k.box(1.6, 0.05, 0.05, '#3b6a9a', [cx - 1.25, 0.55, cz], [0, 0, 0.15])
  k.block(0.04, 0.6, 0.04, '#3b6a9a', [cx - 1.6, 0.5, cz])
  k.block(0.26, 0.06, 0.18, '#2b2622', [cx - 1.6, 1.1, cz])
  k.block(0.04, 0.7, 0.04, '#3b6a9a', [cx - 2.0, 0.33, cz])
  k.box(0.04, 0.04, 0.6, '#3b6a9a', [cx - 2.0, 1.03, cz])
  k.block(1.6, 0.06, 1.3, '#8a8a85', [cx + 0.1, 0.6, cz])
  for (const dz of [-0.62, 0.62]) { k.box(1.6, 0.04, 0.04, '#6f6a62', [cx + 0.1, 1.05, cz + dz]); for (const dx of [-0.7, 0.1, 0.9]) k.block(0.04, 0.45, 0.04, '#6f6a62', [cx + dx, 0.62, cz + dz]) }
  // Cylinders standing in the bed (two rows) and one lying on top.
  const cyl = (x, y, z, rot = [0, 0, 0]) => {
    k.cyl(0.15, 0.15, 0.5, k.vary('#2f5fb0', 0.05), [x, y + 0.25, z], rot, 10)
    k.ball(0.15, '#2f5fb0', [x, y + 0.5, z], [1, 0.45, 1], [10, 3])
    k.cyl(0.05, 0.05, 0.08, '#b9b9b4', [x, y + 0.6, z], undefined, 6)
    k.cyl(0.11, 0.13, 0.08, '#2a3f73', [x, y + 0.04, z], undefined, 10)
  }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) cyl(cx - 0.55 + i * 0.38, 0.63, cz - 0.38 + j * 0.38)
  k.cyl(0.15, 0.15, 0.5, '#2f5fb0', [cx + 0.1, 1.38, cz], [0, 0, Math.PI / 2], 10)
  // A spanner tied to the bar.
  k.box(0.03, 0.22, 0.01, '#b9b9b4', [cx - 2.0, 0.85, cz + 0.32])
  // Empty swapped cylinders on the sidewalk, a crate, a cat-food bowl.
  for (let i = 0; i < 2; i++) cyl(-2.2 + i * 0.4, 0.12, -2.6)
  k.prop('q_crate', { at: [2.9, 0.12, -2.8], size: 0.6, yaw: 0.3 })
  return k.group('gas_cart')
}

// ─── appliance repair shop ──────────────────────────────────────────────────
// An open-front repair shop: shelves of old TVs and radios, a washer with its panel off, the bench with a
// soldering iron and parts, cables hanging, a rolling shutter up. The washer and a TV are CC0 props.
function repairShop() {
  const k = new Kit(83)
  streetFront(k)
  buildingFront(k, -3.6, '#c9b79a', '#d9c7a8', '#8a7a62')
  k.block(5.4, 2.9, 0.04, '#4a3a2e', [0, 0.12, -3.57])
  k.block(5.6, 0.3, 0.2, '#6f6a62', [0, 2.98, -3.5])
  // Back shelves with old TVs (boxy, with grey screens) and radios.
  for (let s = 0; s < 3; s++) {
    k.block(4.8, 0.05, 0.5, C.woodDark, [0, 0.6 + s * 0.75, -3.3])
    for (let i = 0; i < 6; i++) {
      if (k.rnd() < 0.25) continue
      const x = -2.0 + i * 0.8, y = 0.65 + s * 0.75
      const w = 0.5 + k.rnd() * 0.15
      k.block(w, 0.45, 0.42, k.vary(['#6b5a44', '#3a332e', '#8a8a85', '#c9bda6'][(i + s) % 4], 0.08), [x, y, -3.3])
      k.block(w * 0.72, 0.32, 0.02, k.vary('#5d6a66', 0.1), [x - 0.04, y + 0.06, -3.08], undefined, (i + s) % 3 ? 'matte' : 'sign')
    }
  }
  // Washer with its top off, on the left; a second washer prop behind.
  k.prop('kenney_washer', { at: [-2.0, 0.12, -1.6], size: 0.85, axis: 'y', yaw: 0.3 })
  k.prop('q_washing_machine', { at: [-2.9, 0.12, -2.6], size: 0.85, axis: 'y', yaw: 0.1 })
  k.block(0.5, 0.03, 0.5, '#e9e6de', [-1.5, 0.12, -0.9], [0, 0.4, 0])
  // The repair bench on the right: worktop, tools, a TV on its back with the case off, parts trays.
  k.block(2.0, 0.85, 0.7, C.wood, [1.5, 0.12, -1.7])
  k.block(2.1, 0.05, 0.76, '#8a6a3e', [1.5, 0.97, -1.7])
  k.block(0.6, 0.4, 0.45, '#3a332e', [1.2, 1.02, -1.8])
  k.block(0.5, 0.3, 0.02, '#4a7a6a', [1.2, 1.12, -1.57], undefined, 'sign')
  k.cyl(0.015, 0.015, 0.22, '#c8402f', [1.95, 1.03, -1.5], [0, 0, Math.PI / 2.3], 6)
  k.block(0.08, 0.06, 0.08, '#2b2622', [2.1, 1.02, -1.5])
  for (let i = 0; i < 3; i++) k.block(0.22, 0.04, 0.16, ['#c8402f', '#3b7dd8', '#d98a1f'][i], [2.15, 1.02 + i * 0.04, -1.85])
  k.prop('kenney_desk_chair', { at: [1.3, 0.12, -1.05], size: 0.9, axis: 'y', yaw: Math.PI + 0.3 })
  // Cables hanging from the ceiling hooks, a lamp over the bench.
  for (let i = 0; i < 5; i++) k.box(0.02, 0.6 + k.rnd() * 0.6, 0.02, ['#2b2622', '#c8402f', '#3b7dd8'][i % 3], [-0.6 + i * 0.25, 2.5, -2.9])
  k.box(0.01, 0.6, 0.01, C.ink, [1.5, 2.6, -1.7])
  k.add(new THREE.ConeGeometry(0.2, 0.18, 10, 1, true), '#3d7a4a', [1.5, 2.25, -1.7])
  k.ball(0.05, '#fff3c8', [1.5, 2.17, -1.7], [1, 1, 1], [6, 4], 'warm')
  return k.group('repair_shop')
}

// ─── street football ─────────────────────────────────────────────────────────
// A narrow lane between two building walls turned into a pitch: painted bricks as goalposts on one side, a small
// welded goal with a net on the other, a worn chalk line, the ball, a parked bike, laundry overhead.
function streetFootball() {
  const k = new Kit(89)
  k.block(9, 0.02, 12, '#6a645e', [0, -0.02, -1])
  for (let i = 0; i < 12; i++) k.block(0.05, 0.005, 0.5, '#e9e6de', [0, 0.003, 3 - i * 0.8])
  // Lane walls left and right (two building flanks), the far end closed by a third with a door.
  for (const x of [-3.6, 3.6]) {
    k.block(0.3, 7, 11, x < 0 ? '#d9c7a8' : '#c9b79a', [x, 0, -1])
    k.block(0.04, 1.0, 11, x < 0 ? C.mint : '#8a7a62', [x + (x < 0 ? 0.16 : -0.16), 0, -1])
    for (let y = 3.2; y < 7; y += 2.5) for (let z = 1.5; z > -6; z -= 2.4) { k.block(0.05, 1.2, 0.8, '#3a332e', [x + (x < 0 ? 0.16 : -0.16), y, z]); k.block(0.06, 1.2, 0.36, C.shutter, [x + (x < 0 ? 0.18 : -0.18), y, z - 0.6]) }
  }
  k.block(7.2, 7, 0.3, '#d6cdbd', [0, 0, -5.6])
  k.block(1.1, 2.2, 0.04, '#6b4a33', [-1.6, 0, -5.43])
  // The goal at the far end: welded frame with a net (thin crossed boxes).
  const gz = -4.6
  k.block(0.08, 1.3, 0.08, '#f3f0e8', [-1.2, 0, gz]); k.block(0.08, 1.3, 0.08, '#f3f0e8', [1.2, 0, gz])
  k.box(2.48, 0.08, 0.08, '#f3f0e8', [0, 1.3, gz])
  for (let i = 0; i <= 10; i++) k.box(0.012, 1.3, 0.012, '#d6dbd8', [-1.2 + i * 0.24, 0.65, gz - 0.5])
  for (let j = 0; j <= 5; j++) k.box(2.4, 0.012, 0.012, '#d6dbd8', [0, j * 0.26, gz - 0.5])
  for (const x of [-1.2, 1.2]) k.box(0.012, 0.012, 0.5, '#d6dbd8', [x, 1.3, gz - 0.25])
  // Near goal: two brick piles as posts (crossed courses, a dark contact patch under each so they sit on the
  // asphalt), a chalk goal line between them and a pair of slippers dropped by one post.
  const nz = 0.6
  for (const x of [-1.5, 1.5]) {
    k.tile(0.62, 0.5, '#3e3a36', [x, 0.004, nz])
    for (let i = 0; i < 4; i++) {
      const across = i % 2 === 1
      for (const o of [-0.07, 0.07]) k.block(across ? 0.12 : 0.24, 0.1, across ? 0.24 : 0.12, k.vary('#b5503c', 0.1), [x + (across ? o : 0), i * 0.1, nz + (across ? 0 : o)], [0, (k.rnd() - 0.5) * 0.15, 0])
    }
  }
  k.block(3.0, 0.004, 0.06, '#e9e6de', [0, 0.002, nz])
  k.prop('isa_slippers', { at: [1.95, 0, nz + 0.25], size: 0.3, yaw: 0.7 })
  // Laundry lines across the lane overhead.
  for (const [y, z] of [[3.5, -2.2], [4.0, -3.9]]) {
    k.box(7, 0.01, 0.01, C.ink, [0, y, z])
    for (let i = 0; i < 9; i++) k.block(0.3 + k.rnd() * 0.2, 0.4 + k.rnd() * 0.3, 0.02, ['#3b6a9a', '#f3f0e8', '#c8402f', '#e8c43a', '#8a4a6a'][i % 5], [-3 + i * 0.7, y - 0.55, z])
  }
  // Bike against the right wall, a crate seat on the left.
  for (const z of [-2.2, -1.2]) k.add(new THREE.TorusGeometry(0.3, 0.03, 4, 14), '#2b2622', [3.25, 0.3, z], [0, Math.PI / 2, 0])
  k.box(0.04, 0.04, 1.0, '#c8402f', [3.25, 0.6, -1.7])
  k.box(0.04, 0.5, 0.04, '#c8402f', [3.25, 0.5, -2.1])
  k.prop('kay_crate', { at: [-2.9, 0, -1.5], size: 0.55, yaw: 0.4 })
  // The ball: white with dark patches.
  k.ball(0.11, '#f6f2ea', [0.5, 0.11, -1.0], [1, 1, 1], [10, 7])
  for (const [dx, dy, dz] of [[0, 0.1, 0.05], [0.09, 0.03, 0.06], [-0.08, 0.04, 0.07], [0.02, -0.02, 0.11], [-0.03, 0.09, -0.06]]) k.ball(0.035, '#2b2622', [0.5 + dx, 0.11 + dy, -1.0 + dz], [1, 1, 1], [5, 3])
  return k.group('street_football')
}

// ─── Nile bank with a felucca at dusk ───────────────────────────────────────
// A stone quay with an iron railing and a lamp, the river (flat water plane), a felucca tied up with its big white
// lateen sail, the far bank's palms and a low skyline against the dusk sky.
function nileFelucca() {
  const k = new Kit(97)
  // Quay: stone paving, a kerb wall with railing, steps down to the water.
  for (let x = -7.5; x < 8; x += 1) for (let z = 1.5; z > -1.0; z -= 1) k.tile(0.97, 0.97, k.vary('#b9ab92', 0.06), [x, 0.4, z])
  k.block(16, 0.42, 3, '#9a8c74', [0, -0.02, 0.5])
  k.block(16, 0.5, 0.25, '#a8997e', [0, 0.4, -1.1])
  for (let x = -7.5; x < 8; x += 0.5) k.block(0.03, 0.6, 0.03, '#2b2622', [x, 0.9, -1.1])
  k.box(16, 0.04, 0.05, '#2b2622', [0, 1.5, -1.1])
  for (let i = 0; i < 4; i++) k.block(1.4, 0.1, 0.35, '#9a8c74', [3.6, 0.3 - i * 0.1, -1.4 - i * 0.35])
  k.block(0.12, 3.6, 0.12, '#2b2622', [-4.2, 0.4, -1.0])
  k.box(0.6, 0.08, 0.08, '#2b2622', [-4.0, 4.0, -1.0])
  k.ball(0.14, '#ffe2a0', [-3.75, 3.85, -1.0], [1, 1, 1], [8, 5], 'warm')
  k.prop('q_bench', { at: [-1.8, 0.42, 0.6], size: 1.6, yaw: Math.PI })
  // Water: one big plane with a few lighter ripple strips.
  k.block(40, 0.02, 30, '#3d5f78', [0, -0.3, -16.5])
  for (let i = 0; i < 26; i++) k.box(0.6 + k.rnd() * 1.4, 0.005, 0.04, '#e8a87a', [-10 + k.rnd() * 20, -0.27, -3 - k.rnd() * 18])
  // Felucca: a shallow hull, a short mast and a long raked yard with a big triangular sail.
  const fx = 1.6, fz = -5.2
  k.block(3.6, 0.35, 1.1, '#f3f0e8', [fx, -0.32, fz])
  k.block(3.6, 0.08, 1.14, '#3b6a9a', [fx, 0.03, fz])
  k.box(0.9, 0.3, 0.9, '#f3f0e8', [fx + 1.9, -0.2, fz], [0, Math.PI / 4, 0])
  // A round spar or rope between two points.
  const spar = (p, q, r, color, seg = 6, mat = 'matte') => {
    const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), d = b.clone().sub(a)
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    g.translate(...a.clone().add(b).multiplyScalar(0.5).toArray())
    k.add(g, color, [0, 0, 0], [0, 0, 0], mat)
  }
  // Mast stepped forward of midships; the long lateen yard hangs from its head, low at the bow, high over the stern.
  const mastX = fx + 0.4, mastTop = 2.2
  spar([mastX, 0.05, fz], [mastX, mastTop, fz], 0.06, C.woodDark)
  const yA = [fx + 1.7, 0.7, fz + 0.12], yB = [fx - 1.3, 3.7, fz + 0.12]   // yard: bow end, peak
  const clew = [fx - 1.2, 0.55, fz + 0.12]                                   // sail's aft lower corner
  spar(yA, yB, 0.045, C.woodDark)
  spar(yA, clew, 0.025, C.woodDark)                                          // boom along the foot
  // The sail: a subdivided triangle under the yard, billowed toward the viewer, in vertical cloth panels of two
  // creams with darker seams, a little shaded toward the foot. Flat-shaded facets catch the dusk light.
  const N = 10, P = (u, v) => {
    const w = 1 - u - v, bulge = 0.3 * 27 * u * v * w
    return [yA[0] + u * (yB[0] - yA[0]) + v * (clew[0] - yA[0]), yA[1] + u * (yB[1] - yA[1]) + v * (clew[1] - yA[1]), fz + 0.12 + bulge]
  }
  const pos = [], cols = []
  const cloth = [new THREE.Color('#fff6e2'), new THREE.Color('#f7e8c8')], seam = new THREE.Color('#f7e8c8')
  const tri = (a, b, c, col, shade) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) cols.push(col.r * shade, col.g * shade, col.b * shade) }
  for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
    const u0 = i / N, u1 = (i + 1) / N, v0 = j / N, v1 = (j + 1) / N
    const x = P(u0, v0)[0], panel = Math.floor((x - (fx - 2)) / 0.42)
    const col = (Math.abs(x - (fx - 2 + (panel + 1) * 0.42)) < 0.035) ? seam : cloth[panel & 1]
    const shade = 0.9 + 0.1 * (i / N)
    tri(P(u0, v0), P(u1, v0), P(u0, v1), col, shade)
    if (i + j < N - 1) tri(P(u1, v0), P(u1, v1), P(u0, v1), col, shade)
  }
  const sail = new THREE.BufferGeometry()
  sail.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  // Both faces: the back copy with reversed winding.
  const back = new THREE.BufferGeometry(), bp = []
  for (let t = 0; t < pos.length; t += 9) bp.push(pos[t], pos[t + 1], pos[t + 2] - 0.01, pos[t + 6], pos[t + 7], pos[t + 8] - 0.01, pos[t + 3], pos[t + 4], pos[t + 5] - 0.01)
  back.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3))
  k.push(sail, new Float32Array(cols))
  k.push(back, new Float32Array(cols))
  // Seams fanning from the yard to the clew, laid just proud of the cloth on both faces, and a darker bolt rope.
  for (let n = 1; n <= 7; n++) {
    const sA = n / 8
    for (let i = 0; i < 12; i++) {
      const a = P(sA * (1 - i / 12), i / 12 * 0.96), b = P(sA * (1 - (i + 1) / 12), (i + 1) / 12 * 0.96)
      for (const dz of [0.012, -0.022]) spar([a[0], a[1], a[2] + dz], [b[0], b[1], b[2] + dz], 0.012, '#b39a6c', 4)
    }
  }
  for (let i = 0; i < 12; i++) { const a = P(1 - i / 12, i / 12), b = P(1 - (i + 1) / 12, (i + 1) / 12); spar(a, b, 0.02, '#8a7652', 4) }
  // Rigging: forestay to the bow, backstays to the stern, a halyard down the mast.
  spar([mastX, mastTop, fz], [fx + 1.8, 0.2, fz], 0.01, '#3a332e', 4)
  spar([mastX, mastTop, fz], [fx - 1.7, 0.2, fz + 0.45], 0.01, '#3a332e', 4)
  spar([mastX, mastTop, fz], [fx - 1.7, 0.2, fz - 0.45], 0.01, '#3a332e', 4)
  spar([fx - 1.5, 0.55, fz + 0.12], [fx - 1.75, 0.15, fz + 0.3], 0.01, '#3a332e', 4)   // sheet to the stern
  // Mooring line to the quay steps, and a pennant at the peak.
  spar([fx + 2.0, 0.1, fz + 0.5], [3.3, 0.35, -1.5], 0.015, '#d6cdbd', 4)
  k.add(new THREE.ConeGeometry(0.12, 0.6, 3), '#c8402f', [yB[0] - 0.25, yB[1] + 0.05, yB[2]], [0, 0, Math.PI / 2])
  // Far bank: a low strip of land, palms, a skyline of blocks with a minaret, against the dusk.
  k.block(40, 0.4, 3, '#4a5a3a', [0, -0.3, -22])
  for (let i = 0; i < 4; i++) k.prop('q_palm_tree', { at: [-7 + i * 4.6 + k.rnd(), 0.1, -21.5 - k.rnd()], size: 4 + k.rnd() * 1.5, axis: 'y', yaw: k.rnd() * 6, tint: '#8a8a9a' })
  for (let i = 0; i < 14; i++) k.block(1.5 + k.rnd() * 2, 2 + k.rnd() * 5, 1.5, k.vary('#8a7f8a', 0.12), [-16 + i * 2.4, 0.1, -25])
  k.cyl(0.25, 0.3, 7, '#8a7f8a', [4.3, 3.6, -24.8], undefined, 8)
  k.add(new THREE.ConeGeometry(0.4, 1.0, 8), '#8a7f8a', [4.3, 7.6, -24.8])
  for (let i = 0; i < 20; i++) k.block(0.18, 0.18, 0.02, '#ffcf8a', [-15 + k.rnd() * 30, 1 + k.rnd() * 4, -24.2], undefined, 'warm')
  return k.group('nile_felucca')
}

const SCENES = { microbus_stop: microbusStop, market_stall: marketStall, pharmacy_counter: pharmacyCounter, school_room: schoolRoom, bills_corner: billsCorner, office_desk: officeDesk, ahwa, clothes_shop: clothesShop,
  stairwell, kiosk, wedding_tent: weddingTent, bread_line: breadLine, gas_cart: gasCart, repair_shop: repairShop, street_football: streetFootball, nile_felucca: nileFelucca }
const only = process.argv.slice(2)
const exporter = new GLTFExporter()
mkdirSync(OUT, { recursive: true })
for (const [file, build] of Object.entries(SCENES)) {
  if (only.length && !only.includes(file)) continue
  const root = build()
  const glb = await exporter.parseAsync(root, { binary: true })
  writeFileSync(`${OUT}/${file}.glb`, Buffer.from(glb))
  console.log(`${OUT}/${file}.glb ${(glb.byteLength / 1024).toFixed(1)} KB, ${root.userData.tris} tris, ${root.children.length} meshes`)
}
