// Scene kit for scripts/build-scene-models.mjs: a vertex-colour mesh builder (procedural primitives + CC0 props read
// from scripts/scene-src/*.glb), merged into one mesh per material and exported as a small GLB.
//
// Props are read with a tiny GLB reader (positions, indices, UVs, material colour, PNG texture) — no GLTFLoader, no
// DOM. Textured props (KayKit's flat-colour atlases) are baked to vertex colours by sampling the texture at each
// vertex's UV. Output carries positions + 8-bit colours only, no normals: three's GLTFLoader then flat-shades the
// mesh, which suits the low-poly look and lets identical corners merge (about half the bytes of a normal-carrying
// mesh). Nothing here executes code from the source files; they are parsed as data.
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const SRC = 'scripts/scene-src'

export function mulberry(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ─── PNG (8-bit, non-interlaced: grey, RGB, RGBA, palette) ───────────────────
export function decodePng(buf) {
  let p = 8
  let w = 0, h = 0, type = 0, depth = 0
  let palette = null, trns = null
  const idat = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p)
    const kind = buf.toString('ascii', p + 4, p + 8)
    const data = buf.subarray(p + 8, p + 8 + len)
    if (kind === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; type = data[9]; if (data[12]) throw new Error('interlaced PNG') }
    else if (kind === 'PLTE') palette = data
    else if (kind === 'tRNS') trns = data
    else if (kind === 'IDAT') idat.push(data)
    else if (kind === 'IEND') break
    p += 12 + len
  }
  if (depth !== 8) throw new Error(`PNG depth ${depth}`)
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]
  const raw = inflateSync(Buffer.concat(idat))
  const stride = w * ch
  const out = new Uint8Array(w * h * 4)
  const prev = new Uint8Array(stride)
  const cur = new Uint8Array(stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0
      const b = prev[i]
      const c = i >= ch ? prev[i - ch] : 0
      let v = row[i]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) { const pp = a + b - c; const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      cur[i] = v & 255
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4
      if (type === 3) { const k = cur[x]; out[o] = palette[k * 3]; out[o + 1] = palette[k * 3 + 1]; out[o + 2] = palette[k * 3 + 2]; out[o + 3] = trns && k < trns.length ? trns[k] : 255 }
      else if (type === 0 || type === 4) { out[o] = out[o + 1] = out[o + 2] = cur[x * ch]; out[o + 3] = type === 4 ? cur[x * ch + 1] : 255 }
      else { out[o] = cur[x * ch]; out[o + 1] = cur[x * ch + 1]; out[o + 2] = cur[x * ch + 2]; out[o + 3] = ch === 4 ? cur[x * ch + 3] : 255 }
    }
    prev.set(cur)
  }
  return { w, h, data: out }
}

// ─── GLB reader → world-space geometries with linear vertex colours ─────────
const cache = new Map()
/** Reads `scripts/scene-src/<name>.glb` into [{ geo (position + index), colors: Float32Array linear rgb, mat }]. */
export function readProp(name) {
  if (cache.has(name)) return cache.get(name)
  const b = readFileSync(`${SRC}/${name}.glb`)
  const jl = b.readUInt32LE(12)
  const j = JSON.parse(b.subarray(20, 20 + jl).toString())
  const binAt = 20 + jl
  const bin = b.subarray(binAt + 8, binAt + 8 + b.readUInt32LE(binAt))
  const acc = i => {
    const a = j.accessors[i]
    const v = j.bufferViews[a.bufferView]
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]
    const bpe = { 5126: 4, 5123: 2, 5125: 4, 5121: 1 }[a.componentType]
    const off = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const stride = v.byteStride ?? n * bpe
    const out = new Float32Array(a.count * n)
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
      const q = off + k * stride + c * bpe
      out[k * n + c] = a.componentType === 5126 ? bin.readFloatLE(q) : a.componentType === 5123 ? bin.readUInt16LE(q) : a.componentType === 5125 ? bin.readUInt32LE(q) : bin[q]
    }
    return out
  }
  const images = (j.images ?? []).map(im => {
    const v = j.bufferViews[im.bufferView]
    return decodePng(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))
  })
  const srgb = new THREE.Color()
  const sample = (img, u, v) => {
    const x = Math.min(img.w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * img.w)))
    const y = Math.min(img.h - 1, Math.max(0, Math.floor((v - Math.floor(v)) * img.h)))
    const o = (y * img.w + x) * 4
    srgb.setRGB(img.data[o] / 255, img.data[o + 1] / 255, img.data[o + 2] / 255, THREE.SRGBColorSpace)
    return [srgb.r, srgb.g, srgb.b]
  }
  const parts = []
  const visit = (ni, parent) => {
    const node = j.nodes[ni]
    const m = new THREE.Matrix4()
    if (node.matrix) m.fromArray(node.matrix)
    else m.compose(new THREE.Vector3(...(node.translation ?? [0, 0, 0])), new THREE.Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(node.scale ?? [1, 1, 1])))
    const world = parent.clone().multiply(m)
    if (node.mesh !== undefined) for (const prim of j.meshes[node.mesh].primitives) {
      if ((prim.mode ?? 4) !== 4) continue
      const pos = acc(prim.attributes.POSITION)
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      const count = pos.length / 3
      geo.setIndex(prim.indices !== undefined ? Array.from(acc(prim.indices)) : [...Array(count).keys()])
      geo.applyMatrix4(world)
      const mat = j.materials?.[prim.material] ?? {}
      const pbr = mat.pbrMetallicRoughness ?? {}
      const f = pbr.baseColorFactor ?? [1, 1, 1, 1]
      const colors = new Float32Array(count * 3)
      const tex = pbr.baseColorTexture
      const uv = tex && prim.attributes[`TEXCOORD_${tex.texCoord ?? 0}`] !== undefined ? acc(prim.attributes[`TEXCOORD_${tex.texCoord ?? 0}`]) : null
      const img = tex ? images[j.textures[tex.index].source] : null
      for (let k = 0; k < count; k++) {
        const t = img && uv ? sample(img, uv[k * 2], uv[k * 2 + 1]) : [1, 1, 1]
        colors[k * 3] = f[0] * t[0]; colors[k * 3 + 1] = f[1] * t[1]; colors[k * 3 + 2] = f[2] * t[2]
      }
      parts.push({ geo, colors, mat: mat.name ?? '' })
    }
    for (const c of node.children ?? []) visit(c, world)
  }
  for (const ni of j.scenes[j.scene ?? 0].nodes) visit(ni, new THREE.Matrix4())
  cache.set(name, parts)
  return parts
}

/** Collects coloured primitives and props per material and merges them into one mesh each. */
export class Kit {
  constructor(seed) { this.parts = new Map(); this.rnd = mulberry(seed) }
  /** Adds a geometry already in place with linear vertex colours (Float32 rgb per vertex). */
  push(geo, colors, mat = 'matte') {
    for (const k of Object.keys(geo.attributes)) if (k !== 'position') geo.deleteAttribute(k)
    const n = geo.attributes.position.count
    const col = new Uint8Array(n * 3)
    for (let i = 0; i < n * 3; i++) col[i] = Math.round(Math.min(1, Math.max(0, colors[i])) * 255)
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3, true))
    if (!geo.index) geo.setIndex([...Array(n).keys()])
    if (!this.parts.has(mat)) this.parts.set(mat, [])
    this.parts.get(mat).push(geo)
  }
  add(geo, color, at, rot = [0, 0, 0], mat = 'matte', scale = [1, 1, 1]) {
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)))
    const c = new THREE.Color(color)
    const n = geo.attributes.position.count
    const cols = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b }
    this.push(geo, cols, mat)
  }
  /** Box by size, placed by its centre. */
  box(w, h, d, color, at, rot, mat) { this.add(new THREE.BoxGeometry(w, h, d), color, at, rot, mat) }
  /** Flat floor tile (one quad) with its top at y = at[1]. */
  tile(w, d, color, at) { this.add(new THREE.PlaneGeometry(w, d), color, at, [-Math.PI / 2, 0, 0]) }
  /** Box standing on y = at[1]. */
  block(w, h, d, color, at, rot, mat) { this.box(w, h, d, color, [at[0], at[1] + h / 2, at[2]], rot, mat) }
  cyl(r0, r1, h, color, at, rot, seg = 6, mat) { this.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, at, rot, mat) }
  ball(r, color, at, scale = [1, 1, 1], seg = [6, 4], mat = 'matte') { this.add(new THREE.SphereGeometry(r, seg[0], seg[1]), color, at, [0, 0, 0], mat, scale) }
  /** Slightly varied colour so repeated parts do not look stamped. */
  vary(hex, amount = 0.06) {
    const c = new THREE.Color(hex)
    const k = 1 + (this.rnd() - 0.5) * 2 * amount
    return '#' + c.multiplyScalar(k).getHexString()
  }
  /**
   * Places a CC0 prop from scripts/scene-src: re-fitted to `size` metres on `axis` ('y' = height, 'long' = longest
   * horizontal side, omitted = authored size), grounded and centred on `at`, turned by `yaw` (and optional `tilt`
   * about x). `recolor` maps a source material name to a palette colour; `tint` multiplies every colour.
   */
  prop(name, { at = [0, 0, 0], yaw = 0, size, axis = 'long', tilt = 0, recolor = {}, tint, mat = 'matte' } = {}) {
    const parts = readProp(name)
    const box = new THREE.Box3()
    for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox) }
    const s = box.getSize(new THREE.Vector3())
    const ref = axis === 'y' ? s.y : Math.max(s.x, s.z)
    const k = size && ref > 0 ? size / ref : 1
    const c = box.getCenter(new THREE.Vector3())
    const m = new THREE.Matrix4().makeTranslation(...at)
      .multiply(new THREE.Matrix4().makeRotationY(yaw))
      .multiply(new THREE.Matrix4().makeRotationX(tilt))
      .multiply(new THREE.Matrix4().makeScale(k, k, k))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z))
    const tc = tint ? new THREE.Color(tint) : null
    for (const p of parts) {
      const geo = p.geo.clone().applyMatrix4(m)
      let cols = p.colors
      const re = recolor[p.mat]
      if (re || tc) {
        cols = new Float32Array(p.colors)
        const rc = re ? new THREE.Color(re) : null
        for (let i = 0; i < cols.length; i += 3) {
          if (rc) { cols[i] = rc.r; cols[i + 1] = rc.g; cols[i + 2] = rc.b }
          if (tc) { cols[i] *= tc.r; cols[i + 1] *= tc.g; cols[i + 2] *= tc.b }
        }
      }
      this.push(geo, cols, mat)
    }
    return { height: s.y * k, width: s.x * k, depth: s.z * k }
  }
  group(name) {
    const root = new THREE.Group()
    root.name = name
    const mats = {
      matte: new THREE.MeshStandardMaterial({ name: 'matte', vertexColors: true, roughness: 0.9, metalness: 0 }),
      glow: new THREE.MeshStandardMaterial({ name: 'glow', vertexColors: true, roughness: 0.6, emissive: new THREE.Color('#eef6ff'), emissiveIntensity: 0.9 }),
      warm: new THREE.MeshStandardMaterial({ name: 'warm', vertexColors: true, roughness: 0.6, emissive: new THREE.Color('#ffc47a'), emissiveIntensity: 0.8 }),
      sign: new THREE.MeshStandardMaterial({ name: 'sign', vertexColors: true, roughness: 0.6, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35 }),
    }
    let tris = 0
    for (const [mat, geos] of this.parts) {
      // Positions + colours only; welding identical corners is what makes dropping normals pay off.
      const merged = mergeVertices(mergeGeometries(geos), 1e-4)
      tris += merged.index.count / 3
      const mesh = new THREE.Mesh(merged, mats[mat])
      mesh.name = `${name}_${mat}`
      root.add(mesh)
    }
    root.userData.tris = tris
    return root
  }
}
