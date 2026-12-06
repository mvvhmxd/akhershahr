import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Assets } from '../engine/assets'
import type { Renderer } from '../engine/renderer'
import { HOST_CONFIG as C } from '../game/hostConfig'
import { HOME_MODELS, STREET_MODELS } from './assetTable'

/** Where the side panel sits, so the building is framed in the free part of the screen. */
export type PanelSide = 'left' | 'right' | 'none'

type Flat = {
  wall: THREE.MeshStandardMaterial
  level: number
  target: number
  flicker: number
  money: number
  moneyTarget: number
  /** Shutters: 0 = closed (empty flat), 1 = swung open against the wall (a family lives here). */
  open: number
  leaves: { pivot: THREE.Object3D; dir: 1 | -1 }[]
  anchor: THREE.Vector3
}

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }
/** Ease-out with a little overshoot, so shutters swing open and settle. */
const backOut = (x: number) => { const t = Math.min(1, Math.max(0, x)); const s = 1.4; return 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2 }

/** Look of the street at dusk. Colours are sRGB hex. */
const P = {
  skyTop: '#141a3a', skyMid: '#3a2f5c', skyHorizon: '#c4705a',
  plaster: ['#d2ad7f', '#c99f72', '#d8b98e'], pilaster: '#e2c9a2', cornice: '#efe0c4', trim: '#b78f63',
  shutters: ['#2f6b4f', '#7a4b2e', '#3f5f7a', '#2f6b4f', '#6b3f3f', '#4f6b3a', '#7a4b2e', '#3f5f7a'],
  frame: '#5a4636', recess: '#2a2228', glass: '#3b4256', rail: '#2b2622', slab: '#b8a586',
  ac: '#e8e6df', pot: '#a85a3a', leaf: '#3f7a3a', laundry: ['#e8c43a', '#c8402f', '#3b6a9a', '#f3f0e8', '#8a4a6a'],
  shopShutter: '#8d9296', shopLit: '#ffd9a0', sign: '#1f5f8b', signText: '#ffffff', door: '#4a3426', bulb: '#ffe2a0',
  roof: '#9c8a70', tank: '#d9dde0', dish: '#d6d6d0', asphalt: '#26252a', walk: '#6e655c', kerb: '#9a9086', dash: '#d8d2c4',
  lampPole: '#2b2a30', car: '#b8402f', carGlass: '#1d2230', tyre: '#151417', neighbour: ['#8a6f5f', '#76675f', '#9a8070', '#6f6060'],
  winLit: ['#ffcf8a', '#ffb870', '#a9c4ff', '#ffe0a8'], winDark: '#262330', cable: '#141216',
}
const WARM = new THREE.Color(C.colors.warm), MONEY = new THREE.Color(C.colors.money), EMPTY = new THREE.Color(C.colors.empty)
const tmpLit = new THREE.Color()

/** Collects static geometry by material and merges it, so the whole street is a handful of draw calls. */
class Batch {
  private geos = new Map<string, THREE.BufferGeometry[]>()
  private mats = new Map<string, THREE.Material>()
  std(color: string, opts: THREE.MeshStandardMaterialParameters = {}): string {
    const key = `std:${color}:${JSON.stringify(opts)}`
    if (!this.mats.has(key)) this.mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...opts }))
    return key
  }
  glow(color: string, intensity = 1): string {
    const key = `glow:${color}:${intensity}`
    if (!this.mats.has(key)) this.mats.set(key, new THREE.MeshStandardMaterial({ color: '#000000', emissive: color, emissiveIntensity: intensity, roughness: 1 }))
    return key
  }
  add(key: string, geo: THREE.BufferGeometry, x: number, y: number, z: number, rot?: [number, number, number]): void {
    if (rot) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)))
    geo.translate(x, y, z)
    const g = geo.index ? geo.toNonIndexed() : geo
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
    let list = this.geos.get(key)
    if (!list) { list = []; this.geos.set(key, list) }
    list.push(g)
  }
  box(key: string, w: number, h: number, d: number, x: number, y: number, z: number, rot?: [number, number, number]): void {
    this.add(key, new THREE.BoxGeometry(w, h, d), x, y, z, rot)
  }
  cyl(key: string, r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 10, rot?: [number, number, number]): void {
    this.add(key, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rot)
  }
  /** A thin line (cable, rope) between two points. */
  line(key: string, a: THREE.Vector3, b: THREE.Vector3, r = 0.025): void {
    const d = b.clone().sub(a)
    const g = new THREE.CylinderGeometry(r, r, d.length(), 4)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
    const m = a.clone().add(b).multiplyScalar(0.5)
    this.add(key, g, m.x, m.y, m.z)
  }
  /** A sagging cable as a few straight pieces. */
  sag(key: string, a: THREE.Vector3, b: THREE.Vector3, drop: number, r = 0.025): void {
    const n = 8
    let prev = a
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const p = a.clone().lerp(b, t)
      p.y -= drop * 4 * t * (1 - t)
      this.line(key, prev, p, r)
      prev = p
    }
  }
  build(into: THREE.Object3D): void {
    for (const [key, list] of this.geos) {
      const mesh = new THREE.Mesh(mergeGeometries(list), this.mats.get(key))
      mesh.matrixAutoUpdate = false
      into.add(mesh)
    }
    this.geos.clear()
  }
}

/** Seeded random, so the street looks the same on every screen. */
function mulberry(seed: number): () => number {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * The family building for the room screens (host screen and phones): an eight-storey Cairo block at dusk, one flat
 * per floor. An empty flat has its shutters closed and a faint cool glow behind them; when a family moves in the
 * light flickers on and the shutters swing open. `money` lights a flat in the money colour (the reveal winner, or
 * your own floor on a phone). The camera pans slowly on the front and can zoom to one floor. Everything is built in
 * code (no download) and merged into a few draw calls for phones.
 */
export class Building {
  readonly scene = new THREE.Scene()
  private free: { x: number; y: number; w: number; h: number } | null = null
  readonly camera = new THREE.PerspectiveCamera(C.fov, 16 / 9, 0.1, 400)
  /** Kept for callers of the old API: the building no longer loads a GLB. */
  usedGlb = false
  private flats: Flat[] = []
  private width = 9
  private depth = 6
  private height = C.baseHeight + C.floors * C.floorHeight + C.roofHeight
  private front = 3
  private time = 0
  private focusFloor: number | null = null
  private focusY = 0
  private focusT = 0
  private focusSpeed = 1
  private side: PanelSide = 'none'
  private sideX = 0
  private stars: THREE.Points | null = null
  /** Small looping animations that make the street feel alive: (time, dt) each frame. */
  private life: ((t: number, dt: number) => void)[] = []
  private extras: Promise<void> | null = null

  constructor(private renderer: Renderer) {
    this.scene.background = new THREE.Color(P.skyMid)
    this.scene.fog = new THREE.Fog(P.skyMid, 55, 150)
    this.buildSky()
    this.buildLights()
    const b = new Batch()
    this.buildStreet(b)
    this.buildNeighbours(b)
    this.buildShell(b)
    this.buildGround(b)
    this.buildRoof(b)
    const statics = new THREE.Group()
    statics.name = 'street'
    b.build(statics)
    this.scene.add(statics)
    this.layoutFlats()
    this.buildLife()
    this.focusY = this.floorY(Math.ceil(C.floors / 2))
  }

  /** Nothing to download any more; resolves true at once so callers that await it carry on. */
  async load(): Promise<boolean> {
    // The cats and vehicles are optional dressing: fetched in the background, never awaited.
    this.extras ??= this.loadExtras().catch(err => console.warn('Street extras unavailable', err))
    return true
  }

  /** Floors 1..floors from the bottom: the centre height of that floor. */
  floorY(floor: number): number {
    return C.baseHeight + (floor - 0.5) * C.floorHeight
  }

  /**
   * Sets a floor's light. `level` 0 = dark, 1 = fully lit; `money` makes the light the money
   * colour (the reveal winner). `flicker` plays the short fluorescent start-up.
   */
  setFloor(floor: number, level: number, opts: { money?: boolean; flicker?: boolean } = {}): void {
    const f = this.flats[floor - 1]
    if (!f) return
    if (opts.flicker && f.target < 0.5 && level >= 0.5) f.flicker = C.moveIn.flicker
    f.target = level
    f.moneyTarget = opts.money ? 1 : 0
  }

  /** Snaps a floor's light to its target with no animation (host reload). */
  snapFloor(floor: number): void {
    const f = this.flats[floor - 1]
    if (!f) return
    f.level = f.target
    f.money = f.moneyTarget
    f.flicker = 0
    f.open = f.target >= 0.2 ? 1 : 0
    this.poseShutters(f)
  }

  /** Zooms the camera toward one floor, or back to the whole front with null. `speed` scales the zoom time. */
  focus(floor: number | null, speed = 1): void {
    this.focusSpeed = speed
    if (floor !== null) this.focusFloor = floor
    else this.focusFloor = null
  }

  /**
   * Phones: frames the building inside this screen rectangle (CSS px), the part the sheet leaves free.
   * null goes back to whole-canvas framing with `setPanel` (the host screen).
   */
  setFreeRect(rect: { x: number; y: number; w: number; h: number } | null): void {
    this.free = rect && rect.w > 0 && rect.h > 0 ? rect : null
  }

  /** Frames the building in the part of the screen the panel leaves free. */
  setPanel(side: PanelSide): void {
    this.side = side
  }

  /** Screen position (CSS px) of a floor's flat centre, for the HTML name labels. */
  screenOf(floor: number, w: number, h: number): { x: number; y: number; scale: number } {
    const f = this.flats[floor - 1]
    if (!f) return { x: -999, y: -999, scale: 1 }
    const p = f.anchor.clone().project(this.camera)
    const dist = this.camera.position.distanceTo(f.anchor)
    return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, scale: Math.min(2.2, Math.max(0.8, 34 / dist)) }
  }

  /** Advances lights, shutters and camera by `dt` seconds. */
  update(dt: number): void {
    this.time += dt
    const fade = dt / C.lightFade
    for (const f of this.flats) {
      f.level += Math.sign(f.target - f.level) * Math.min(Math.abs(f.target - f.level), fade)
      f.money += Math.sign(f.moneyTarget - f.money) * Math.min(Math.abs(f.moneyTarget - f.money), fade * 0.6)
      let k = f.level
      if (f.flicker > 0) {
        f.flicker = Math.max(0, f.flicker - dt)
        const phase = (C.moveIn.flicker - f.flicker) * 30
        k *= Math.sin(phase) > -0.2 || f.flicker < 0.15 ? 1 : 0.15
      }
      tmpLit.copy(WARM).lerp(MONEY, f.money)
      const on = Math.min(1, k * 3)
      f.wall.emissive.copy(EMPTY).lerp(tmpLit, on)
      f.wall.emissiveIntensity = C.emptyGlow * (1 - on) + k * (1.25 + f.money * 0.6)
      // Shutters swing open once the light is coming on, and close when the flat empties.
      const wantOpen = f.target >= 0.2 && f.flicker < C.moveIn.flicker * 0.5 ? 1 : 0
      const rate = wantOpen ? 1 / 0.9 : 1 / 0.6
      const before = f.open
      f.open += Math.sign(wantOpen - f.open) * Math.min(Math.abs(wantOpen - f.open), dt * rate)
      if (f.open !== before) this.poseShutters(f, wantOpen === 1)
    }
    if (this.stars) (this.stars.material as THREE.PointsMaterial).opacity = 0.75 + 0.15 * Math.sin(this.time * 0.7)
    for (const fn of this.life) fn(this.time, dt)
    this.updateCamera(dt)
  }

  /** Draws one frame. */
  render(): void {
    this.renderer.render(this.scene, this.camera)
  }

  // ─── internals ─────────────────────────────────────────────────────────
  private poseShutters(f: Flat, opening = true): void {
    const t = opening ? backOut(f.open) : smooth(f.open)
    for (const l of f.leaves) l.pivot.rotation.y = l.dir * t * 1.95
  }

  private updateCamera(dt: number): void {
    const want = this.focusFloor !== null ? 1 : 0
    const rate = this.focusSpeed / (want ? C.moveIn.zoomIn : C.moveIn.zoomOut)
    this.focusT += Math.sign(want - this.focusT) * Math.min(Math.abs(want - this.focusT), dt * rate)
    if (this.focusFloor !== null) this.focusY = this.floorY(this.focusFloor)
    const z = smooth(this.focusT)
    const sideTarget = this.side === 'right' ? 1 : this.side === 'left' ? -1 : 0
    this.sideX += Math.sign(sideTarget - this.sideX) * Math.min(Math.abs(sideTarget - this.sideX), dt / C.layoutEase)

    const cam = this.camera
    const W = this.renderer.canvas.clientWidth || innerWidth
    const H = this.renderer.canvas.clientHeight || innerHeight
    const free = this.free
    const w = free ? free.w : W
    const h = free ? free.h : H
    const aspect = w / h
    const tan = Math.tan(THREE.MathUtils.degToRad(C.fov / 2))
    const freeFrac = 1 - Math.abs(this.sideX) * C.panelFrac
    // Height fit leaves room for the street below; width fit takes in the balconies and a sliver of each neighbour.
    const dH = (this.height * 0.5 / 0.86) / tan + this.depth / 2
    const dW = (this.width + 1.2) / (1.5 * freeFrac * tan * aspect) + this.depth / 2
    const full = Math.max(dH, dW)
    const dist = THREE.MathUtils.lerp(full, full * C.zoomDistFrac, z)
    const bob = Math.sin((this.time / C.bobPeriod) * Math.PI * 2) * C.bobFloors * C.floorHeight * (1 - z)
    const ty = THREE.MathUtils.lerp(this.height * 0.47, this.focusY, z) + bob
    // Building centre goes to the middle of the free region: NDC x = -panelFrac*side.
    const halfW = (dist - this.depth / 2) * tan * aspect
    const tx = this.sideX * C.panelFrac * halfW
    const yaw = THREE.MathUtils.degToRad(C.panYawDeg) * Math.sin((this.time / C.panPeriod) * Math.PI * 2)
    cam.position.set(tx + Math.sin(yaw) * dist, ty + 1.6 * (1 - z), Math.cos(yaw) * dist)
    cam.lookAt(tx, ty, 0)
    if (free) {
      // Shift the projection so the frame above lands centred on the free rectangle (same trick as the apartment).
      const cx = free.x + free.w / 2
      const cy = free.y + free.h / 2
      const Wf = 2 * Math.max(cx, W - cx)
      const Hf = 2 * Math.max(cy, H - cy)
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tan * Hf / h))
      cam.aspect = Wf / Hf
      cam.setViewOffset(Wf, Hf, Wf / 2 - cx, Hf / 2 - cy, W, H)
      cam.updateProjectionMatrix()
    } else {
      if (cam.view?.enabled) cam.clearViewOffset()
      if (cam.fov !== C.fov || Math.abs(cam.aspect - W / H) > 1e-3) {
        cam.fov = C.fov
        cam.aspect = W / H
        cam.updateProjectionMatrix()
      }
    }
  }

  /** Dusk sky dome (gradient), stars and a moon. */
  private buildSky(): void {
    const geo = new THREE.SphereGeometry(190, 32, 16)
    const pos = geo.attributes.position
    const cols = new Float32Array(pos.count * 3)
    const top = new THREE.Color(P.skyTop), mid = new THREE.Color(P.skyMid), hor = new THREE.Color(P.skyHorizon)
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 190
      const c = y > 0.18 ? mid.clone().lerp(top, Math.min(1, (y - 0.18) / 0.5)) : hor.clone().lerp(mid, Math.max(0, y + 0.02) / 0.2)
      cols.set([c.r, c.g, c.b], i * 3)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))
    sky.position.y = -10
    sky.renderOrder = -1
    this.scene.add(sky)
    const rnd = mulberry(3)
    const sp: number[] = []
    for (let i = 0; i < 260; i++) {
      const a = rnd() * Math.PI * 2, e = 0.25 + rnd() * 1.2
      sp.push(Math.cos(a) * Math.cos(e) * 170, Math.sin(e) * 170, Math.sin(a) * Math.cos(e) * 170 - 20)
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3))
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#fff4e0', size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false, depthWrite: false }))
    this.scene.add(this.stars)
    const moonAt = new THREE.Vector3(-26, 50, -120)
    const moon = new THREE.Mesh(new THREE.CircleGeometry(1.7, 32), new THREE.MeshBasicMaterial({ color: '#fff3d6', fog: false }))
    moon.position.copy(moonAt)
    moon.lookAt(0, 10, 30)
    this.scene.add(moon)
    const halo = new THREE.Mesh(new THREE.CircleGeometry(3.4, 32), new THREE.MeshBasicMaterial({ color: '#fff3d6', transparent: true, opacity: 0.07, fog: false, depthWrite: false }))
    halo.position.copy(moonAt).add(new THREE.Vector3(0, 0, -0.5))
    halo.lookAt(0, 10, 30)
    this.scene.add(halo)
  }

  private buildLights(): void {
    this.scene.add(new THREE.HemisphereLight('#8a9ad0', '#3a2a22', 1.0))
    const moon = new THREE.DirectionalLight('#b8c6f0', 0.75)
    moon.position.set(-18, 30, 14)
    this.scene.add(moon)
    // Warm bounce from the street lamps and shop fronts, low and in front, so the facade reads at dusk.
    const street = new THREE.DirectionalLight('#ffb070', 0.95)
    street.position.set(6, 3, 20)
    this.scene.add(street)
    for (const x of [-7.2, 7.2]) {
      const p = new THREE.PointLight('#ffc27a', 22, 16, 1.6)
      p.position.set(x * 0.86, 5.6, this.front + 2.2)
      this.scene.add(p)
    }
  }

  /** Pavements, the road with its dashes, two lamp posts, a parked car and cables overhead. */
  private buildStreet(b: Batch): void {
    const asphalt = b.std(P.asphalt, { roughness: 1 }), walk = b.std(P.walk, { roughness: 1 }), kerb = b.std(P.kerb)
    const dash = b.std(P.dash), pole = b.std(P.lampPole, { roughness: 0.6, metalness: 0.3 }), bulb = b.glow(P.bulb, 2.2)
    b.box(b.std('#2e2924', { roughness: 1 }), 300, 0.02, 300, 0, -0.02, 0)
    b.box(walk, 120, 0.18, 4.2, 0, 0.09, this.front + 2.1)
    b.box(kerb, 120, 0.2, 0.2, 0, 0.1, this.front + 4.25)
    b.box(asphalt, 120, 0.04, 8, 0, 0.0, this.front + 8.3)
    for (let x = -40; x <= 40; x += 3.2) b.box(dash, 1.4, 0.05, 0.14, x, 0.02, this.front + 8.3)
    b.box(walk, 120, 0.18, 3, 0, 0.09, this.front + 13.8)
    for (let x = -20; x <= 20; x += 1.4) b.box(b.std('#5d564e', { roughness: 1 }), 0.03, 0.01, 4.2, x, 0.185, this.front + 2.1)
    // Lamp posts with an arm reaching over the pavement.
    for (const x of [-16, -7.2, 7.2, 16]) {
      b.cyl(pole, 0.09, 0.13, 6, x, 3, this.front + 3.6, 8)
      b.box(pole, 0.08, 0.08, 1.7, x, 6, this.front + 2.85)
      b.box(pole, 0.5, 0.14, 0.3, x, 5.9, this.front + 2.1)
      b.box(bulb, 0.36, 0.06, 0.22, x, 5.82, this.front + 2.1)
    }
    // Parked cars along the near kerb (the microbus GLB joins them when it loads).
    carShape(b, -3.6, this.front + 5.6, P.car, 0)
    carShape(b, 6.4, this.front + 5.6, '#3b6a9a', 0)
    carShape(b, -13.2, this.front + 5.6, '#f1efe8', 0, true)
    // Cables: from each lamp to the building, and one across between the lamps.
    const cable = b.std(P.cable)
    const H = C.baseHeight + 2.2 * C.floorHeight
    b.sag(cable, new THREE.Vector3(-7.2, 5.4, this.front + 3.6), new THREE.Vector3(-this.width / 2, H, this.front + 0.05), 0.8)
    b.sag(cable, new THREE.Vector3(7.2, 5.4, this.front + 3.6), new THREE.Vector3(this.width / 2, H + 1.2, this.front + 0.05), 0.9)
    b.sag(cable, new THREE.Vector3(-7.2, 5.6, this.front + 3.6), new THREE.Vector3(7.2, 5.6, this.front + 3.6), 0.7)
  }

  /** Neighbouring blocks either side, set back a little, with balconies and random lit windows. */
  private buildNeighbours(b: Batch): void {
    const rnd = mulberry(11)
    const darkWin = b.std(P.winDark, { roughness: 0.6 })
    const blocks: [number, number, number, number][] = [
      [-11.4, 7, 9.6, -1.2], [11.6, 8, 10, -1.0], [-21, 5, 9, -4], [21.5, 6, 9, -3.5], [-30, 9, 9, -8], [31, 7, 9, -8], [0, 6, 12, -16],
    ]
    blocks.forEach(([x, floors, w, z], n) => {
      const h = 1.6 + floors * 2 + 0.6
      b.box(b.std(P.neighbour[n % P.neighbour.length], { roughness: 1 }), w, h, 8, x, h / 2, z)
      const fz = z + 4
      b.box(b.std('#5a4a40', { roughness: 1 }), w + 0.3, 0.3, 8.3, x, h + 0.15, z)
      if (n < 2) b.cyl(b.std(P.tank, { roughness: 0.5 }), 0.6, 0.6, 1.1, x + (n ? -2 : 2), h + 0.85, z - 1, 12)
      const cols = Math.max(2, Math.round(w / 2.6))
      for (let r = 0; r < floors; r++) {
        const y = 1.6 + r * 2 + 1.05
        b.box(b.std('#4e4038', { roughness: 1 }), w, 0.1, 0.25, x, 1.6 + r * 2, fz + 0.1)
        for (let c = 0; c < cols; c++) {
          const wx = x - w / 2 + (c + 0.5) * (w / cols)
          const lit = rnd() < 0.42
          const key = lit ? b.glow(P.winLit[Math.floor(rnd() * P.winLit.length)], Math.round((0.9 + rnd() * 0.6) * 10) / 10) : darkWin
          b.box(key, 0.9, 1.05, 0.05, wx, y, fz + 0.03)
          if (rnd() < 0.3) b.box(b.std(P.ac, { roughness: 0.6 }), 0.6, 0.38, 0.4, wx + 0.75, y - 0.35, fz + 0.2)
        }
        if (rnd() < 0.5) {
          const bx = x - w / 2 + (Math.floor(rnd() * cols) + 0.5) * (w / cols)
          b.box(b.std('#7d6c5d'), 1.8, 0.1, 0.7, bx, 1.6 + r * 2 + 0.05, fz + 0.35)
          b.box(b.std(P.rail, { roughness: 0.6 }), 1.8, 0.05, 0.05, bx, 1.6 + r * 2 + 0.75, fz + 0.68)
        }
      }
      if (Math.abs(x) < 25) {
        const lit = n % 2 === 0
        b.box(lit ? b.glow(P.shopLit, 0.8) : b.std(P.shopShutter, { roughness: 0.5, metalness: 0.3 }), w * 0.7, 1.2, 0.05, x, 0.8, fz + 0.03)
      }
    })
  }

  /** The building body: plaster walls, corner pilasters, a cornice line on every floor. */
  private buildShell(b: Batch): void {
    const W = this.width, D = this.depth, top = C.baseHeight + C.floors * C.floorHeight
    const pil = b.std(P.pilaster), cor = b.std(P.cornice), trim = b.std(P.trim)
    for (let i = 1; i <= C.floors; i++) {
      const y0 = C.baseHeight + (i - 1) * C.floorHeight
      b.box(b.std(P.plaster[i % P.plaster.length], { roughness: 0.95 }), W, C.floorHeight, D, 0, y0 + C.floorHeight / 2, 0)
      b.box(cor, W + 0.24, 0.14, D + 0.24, 0, y0 + 0.07, 0)
      if (i % 3 === 1) b.box(b.std('#b8956c', { roughness: 1 }), 0.9, 0.9, 0.02, -2.6, y0 + 0.55, this.front + 0.01)
    }
    for (const sx of [-1, 1]) b.box(pil, 0.4, top + 0.2, 0.4, sx * (W / 2 - 0.1), (top + 0.2) / 2, this.front - 0.1)
    b.box(trim, W + 0.4, 0.3, D + 0.4, 0, top + 0.15, 0)
  }

  /** Street level: a grocery with a lit front and a sign, the entrance with its lamp, and a plate with the number. */
  private buildGround(b: Batch): void {
    const W = this.width, D = this.depth, h = C.baseHeight, fz = this.front
    b.box(b.std('#a88c6c', { roughness: 1 }), W, h, D, 0, h / 2, 0)
    b.box(b.std('#7f6a52', { roughness: 1 }), W + 0.1, 0.3, D + 0.1, 0, 0.15, 0)
    b.box(b.glow(P.shopLit, 0.9), 3.6, 1.15, 0.05, -2.3, 0.82, fz + 0.03)
    b.box(b.std(P.shopShutter, { roughness: 0.5, metalness: 0.4 }), 3.7, 0.32, 0.12, -2.3, 1.3, fz + 0.08)
    for (let i = 0; i < 4; i++) b.box(b.std(['#c8402f', '#e8a83a', '#5a8a3a', '#d65a2a'][i]), 0.6, 0.32, 0.45, -3.6 + i * 0.72, 0.36, fz + 0.5)
    b.box(b.std(P.door, { roughness: 0.7 }), 1.3, 1.35, 0.08, 2.4, 0.875, fz + 0.04)
    b.box(b.std('#c9b48f'), 1.7, 0.2, 0.5, 2.4, 0.1, fz + 0.25)
    b.box(b.glow(P.bulb, 2), 0.18, 0.24, 0.12, 2.4, 1.48, fz + 0.12)
    const signTex = signTexture('بقالة الأمل', P.sign, P.signText)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.5), new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.45, roughness: 0.7 }))
    sign.position.set(-2.3, h - 0.07, fz + 0.15)
    this.scene.add(sign)
    const plateTex = signTexture('١٢', '#1f4f7a', '#ffffff', 128, 72)
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.36), new THREE.MeshStandardMaterial({ map: plateTex, emissive: '#ffffff', emissiveMap: plateTex, emissiveIntensity: 0.3, roughness: 0.7 }))
    plate.position.set(3.45, 1.15, fz + 0.03)
    this.scene.add(plate)
  }

  /** Roof: parapet, water tanks, satellite dishes, a rooftop room and a laundry line. */
  private buildRoof(b: Batch): void {
    const top = C.baseHeight + C.floors * C.floorHeight + 0.3, W = this.width, D = this.depth
    const par = b.std(P.roof, { roughness: 1 })
    b.box(par, W, 0.55, 0.18, 0, top + 0.27, this.front - 0.09)
    b.box(par, 0.18, 0.55, D, -W / 2 + 0.09, top + 0.27, 0)
    b.box(par, 0.18, 0.55, D, W / 2 - 0.09, top + 0.27, 0)
    b.box(b.std('#b9a888', { roughness: 1 }), 2.6, 1.6, 2.2, 2.6, top + 0.8, -1.2)
    b.box(b.std(P.door), 0.7, 1.2, 0.05, 2.2, top + 0.6, -0.08)
    const tank = b.std(P.tank, { roughness: 0.5, metalness: 0.2 })
    for (const x of [-2.6, -1.2]) { b.cyl(tank, 0.55, 0.55, 1.0, x, top + 1.05, -1.4, 14); b.box(b.std(P.rail), 1.0, 0.5, 0.9, x, top + 0.25, -1.4) }
    const dish = b.std(P.dish, { roughness: 0.4, metalness: 0.3 })
    for (const [x, z, yaw] of [[-3.4, 1.4, 0.5], [0.6, 1.8, -0.3], [3.6, 1.6, 0.2]]) {
      b.add(dish, new THREE.SphereGeometry(0.5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), x, top + 0.9, z, [-1.1, yaw, 0])
      b.cyl(b.std(P.rail), 0.03, 0.03, 0.8, x, top + 0.4, z, 5)
    }
    const a = new THREE.Vector3(-4.2, top + 1.3, 2.6), c = new THREE.Vector3(4.2, top + 1.3, 2.6)
    b.sag(b.std(P.cable), a, c, 0.25, 0.015)
    for (let i = 0; i < 7; i++) {
      const t = (i + 1) / 8, x = a.x + (c.x - a.x) * t, y = a.y - 0.25 * 4 * t * (1 - t)
      const piece = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.02).translate(0, -0.26, 0), new THREE.MeshStandardMaterial({ color: P.laundry[i % P.laundry.length], roughness: 0.9 }))
      piece.position.set(x, y, 2.6)
      this.scene.add(piece)
      this.life.push(tt => { piece.rotation.x = 0.22 * Math.sin(tt * 1.6 + i * 0.8) })
    }
  }

  /** Things that move: swaying trees, lamp halos, pigeons on the roof, a flock overhead, TV flicker next door. */
  private buildLife(): void {
    const rnd = mulberry(23)
    // Street trees on the near pavement, each crown swaying on its own phase.
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5a4030', roughness: 1 })
    const crownMats = ['#2f5a32', '#3a6a35', '#284d2c'].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }))
    for (const [x, s] of [[-10.2, 1.0], [10.6, 1.15], [-19, 0.9], [19.5, 1.05]] as const) {
      const tree = new THREE.Group()
      tree.position.set(x, 0.18, this.front + 3.3)
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s, 0.16 * s, 2.6 * s, 7).translate(0, 1.3 * s, 0), trunkMat)
      tree.add(trunk)
      const crown = new THREE.Group()
      crown.position.y = 2.4 * s
      for (let k = 0; k < 4; k++) {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry((0.9 + rnd() * 0.5) * s, 0), crownMats[k % 3])
        m.position.set((rnd() - 0.5) * 1.4 * s, (0.4 + rnd() * 0.9) * s, (rnd() - 0.5) * 0.9 * s)
        crown.add(m)
      }
      tree.add(crown)
      // A ring of bricks round the foot, as Cairo pavements have.
      tree.add(new THREE.Mesh(new THREE.TorusGeometry(0.42 * s, 0.07, 4, 10).rotateX(Math.PI / 2).translate(0, 0.04, 0), new THREE.MeshStandardMaterial({ color: '#8a5a40', roughness: 1 })))
      this.scene.add(tree)
      const ph = rnd() * 6
      this.life.push(t => { crown.rotation.z = 0.035 * Math.sin(t * 0.9 + ph) + 0.015 * Math.sin(t * 2.3 + ph); crown.rotation.x = 0.02 * Math.sin(t * 0.7 + ph) })
    }
    // Soft halos on every lamp bulb; one lamp stutters now and then.
    const haloMat = (o: number) => new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffc27a', transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
    const halos: THREE.Sprite[] = []
    for (const x of [-16, -7.2, 7.2, 16]) {
      const h = new THREE.Sprite(haloMat(0.55))
      h.position.set(x, 5.75, this.front + 2.1)
      h.scale.setScalar(2.4)
      this.scene.add(h)
      halos.push(h)
    }
    const door = new THREE.Sprite(haloMat(0.5))
    door.position.set(2.4, 1.48, this.front + 0.25)
    door.scale.setScalar(1.2)
    this.scene.add(door)
    let stutter = 0
    this.life.push((t, dt) => {
      stutter -= dt
      if (stutter < -6 - (Math.sin(t * 0.13) + 1) * 4) stutter = 0.9
      const on = stutter > 0 ? (Math.sin(t * 47) > 0.1 ? 1 : 0.15) : 1
      halos[3].material.opacity = 0.55 * on
    })
    // Pigeons on the front parapet: grey bodies that hop and turn now and then.
    const top = C.baseHeight + C.floors * C.floorHeight + 0.3 + 0.55
    const pigeonGeo = mergeGeometries([
      new THREE.SphereGeometry(0.09, 8, 6).scale(1.5, 1, 1).toNonIndexed(),
      new THREE.SphereGeometry(0.055, 8, 6).translate(0.13, 0.07, 0).toNonIndexed(),
      new THREE.ConeGeometry(0.05, 0.14, 4).rotateZ(Math.PI / 2).translate(-0.17, 0.0, 0).toNonIndexed(),
    ].map(g => { g.deleteAttribute('uv'); return g }))
    const pigeonMat = new THREE.MeshStandardMaterial({ color: '#7d8290', roughness: 0.9 })
    for (let k = 0; k < 5; k++) {
      const pg = new THREE.Mesh(pigeonGeo, pigeonMat)
      const x0 = -3.6 + k * 1.7 + rnd() * 0.5
      pg.position.set(x0, top + 0.08, this.front - 0.05)
      pg.rotation.y = rnd() * Math.PI * 2
      this.scene.add(pg)
      const ph = rnd() * 20, period = 4 + rnd() * 5
      let yaw = pg.rotation.y
      this.life.push(t => {
        const u = ((t + ph) % period) / period
        pg.position.y = top + 0.08 + (u > 0.9 ? Math.sin((u - 0.9) / 0.1 * Math.PI) * 0.18 : 0)
        if (u > 0.9 && u < 0.92) yaw += 0.08
        pg.rotation.y = yaw
        pg.position.x = x0 + Math.sin((t + ph) * 0.2) * 0.25
      })
    }
    // A loose flock circling high over the street, wings flapping.
    const wingGeo = new THREE.BufferGeometry()
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.08, 0, 0, 0.08, -0.55, 0, 0], 3))
    wingGeo.computeVertexNormals()
    const birdMat = new THREE.MeshBasicMaterial({ color: '#1c1a26', side: THREE.DoubleSide, fog: false })
    for (let k = 0; k < 7; k++) {
      const bird = new THREE.Group()
      const l = new THREE.Mesh(wingGeo, birdMat), r = new THREE.Mesh(wingGeo, birdMat)
      r.scale.x = -1
      bird.add(l, r)
      this.scene.add(bird)
      const off = k * 0.55 + rnd() * 0.3, rad = 14 + rnd() * 5, hgt = 27 + rnd() * 4, flap = 7 + rnd() * 3
      this.life.push(t => {
        const a = t * 0.12 + off
        bird.position.set(Math.cos(a) * rad, hgt + Math.sin(t * 0.5 + k) * 0.8, -10 + Math.sin(a) * rad * 0.5)
        bird.rotation.y = -a
        const w = Math.sin(t * flap + k) * 0.6
        l.rotation.z = w
        r.rotation.z = -w
      })
    }
    // TV flicker in two windows next door.
    for (const [x, y] of [[-12.6, 1.6 + 3 * 2 + 1.05], [13.1, 1.6 + 5 * 2 + 1.05]]) {
      const tv = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.05), new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#7fa6ff', emissiveIntensity: 1, roughness: 1 }))
      tv.position.set(x, y, (x < 0 ? -1.2 : -1.0) + 4 + 0.06)
      this.scene.add(tv)
      const m = tv.material
      const ph = x
      this.life.push(t => {
        const n = Math.sin(t * 9 + ph) * 0.5 + Math.sin(t * 23.7 + ph * 2) * 0.3 + Math.sin(t * 2.1 + ph) * 0.4
        m.emissiveIntensity = 0.75 + n * 0.45
        m.emissive.setHSL(0.6 + 0.04 * Math.sin(t * 1.3 + ph), 0.6, 0.6)
      })
    }
  }

  /** Background-loaded dressing: two cats (one by the shop, one on a car roof), the parked microbus, a passing tuktuk. */
  private async loadExtras(): Promise<void> {
    const assets = new Assets()
    const fit = (src: THREE.Object3D, size: number, axis: 'y' | 'long'): THREE.Group => {
      const g = new THREE.Group()
      const m = src.clone(true)
      const box = new THREE.Box3().setFromObject(m, true)
      const sz = box.getSize(new THREE.Vector3())
      const k = size / (axis === 'y' ? sz.y : Math.max(sz.x, sz.z))
      m.scale.multiplyScalar(k)
      m.updateMatrixWorld(true)
      box.setFromObject(m, true)
      const c = box.getCenter(new THREE.Vector3())
      m.position.set(-c.x, -box.min.y, -c.z)
      g.add(m)
      return g
    }
    const [cat, tuk, bus] = await Promise.allSettled([assets.gltf(HOME_MODELS.cat), assets.gltf(STREET_MODELS.tuktuk), assets.gltf(STREET_MODELS.microbus)])
    if (cat.status === 'fulfilled') {
      // A cat sitting by the grocery crates, looking up and down the street now and then (the model faces +x).
      const walker = fit(cat.value.scene, 0.5, 'long')
      walker.position.set(-0.7, 0.18, this.front + 0.75)
      this.scene.add(walker)
      this.life.push(t => {
        const look = Math.sin(t * 0.23) > 0.3 ? 1 : Math.sin(t * 0.23) < -0.5 ? -1 : 0
        const want = Math.PI / 2 + look * 0.9
        walker.rotation.y += (want - walker.rotation.y) * 0.04
      })
      // Cat on the blue car's roof, turning its head (the whole cat) slowly.
      const sitter = fit(cat.value.scene, 0.5, 'long')
      sitter.position.set(6.2, 1.48, this.front + 5.6)
      this.scene.add(sitter)
      this.life.push(t => { sitter.rotation.y = 0.9 + 0.5 * Math.sin(t * 0.4) })
    }
    if (bus.status === 'fulfilled') {
      const m = fit(bus.value.scene, 5.2, 'long')
      m.position.set(15.5, 0.02, this.front + 5.7)
      m.rotation.y = Math.PI / 2
      this.scene.add(m)
    }
    if (tuk.status === 'fulfilled') {
      // A tuktuk drives past in the far lane every so often, its headlight on.
      const m = fit(tuk.value.scene, 2.6, 'long')
      const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#fff1c8', transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }))
      head.scale.setScalar(1.1)
      this.scene.add(m, head)
      let x = -60, dir = 1, wait = 3
      this.life.push((t, dt) => {
        if (wait > 0) { wait -= dt; m.visible = head.visible = false; return }
        m.visible = head.visible = true
        x += dir * 6.5 * dt
        const z = this.front + (dir > 0 ? 9.9 : 6.8)
        m.position.set(x, 0.04 + Math.abs(Math.sin(t * 11)) * 0.02, z)
        m.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2
        head.position.set(x + dir * 1.35, 0.9, z)
        if (Math.abs(x) > 60) { dir = -dir as 1 | -1; x = 60 * -dir; wait = 6 + (Math.sin(t) + 1) * 5 }
      })
    }
  }

  /** (Re)builds each floor's flat: windows and a balcony door with glass that lights, shutters, balcony and props. */
  private layoutFlats(): void {
    const old = this.flats
    for (const f of old) f.wall.dispose()
    this.scene.getObjectByName('flats')?.removeFromParent()
    const group = new THREE.Group()
    group.name = 'flats'
    const z = this.front
    const b = new Batch()
    const rnd = mulberry(7)
    const recess = b.std(P.recess, { roughness: 1 }), frame = b.std(P.frame, { roughness: 0.8 }), sill = b.std(P.cornice)
    const rail = b.std(P.rail, { roughness: 0.5, metalness: 0.4 }), slab = b.std(P.slab, { roughness: 1 })
    this.flats = []
    // Openings on each floor: [x, width, height, sill height above the floor].
    const openings: [number, number, number, number][] = [[-2.9, 1.15, 1.15, 0.5], [0, 1.4, 1.6, 0.06], [2.9, 1.15, 1.15, 0.5]]
    for (let i = 1; i <= C.floors; i++) {
      const y0 = C.baseHeight + (i - 1) * C.floorHeight
      const wall = new THREE.MeshStandardMaterial({ color: P.glass, roughness: 0.35, metalness: 0.1, emissive: C.colors.empty, emissiveIntensity: C.emptyGlow })
      const glass: THREE.BufferGeometry[] = []
      const leaves: Flat['leaves'] = []
      const shutterMat = new THREE.MeshStandardMaterial({ color: P.shutters[(i - 1) % P.shutters.length], roughness: 0.8 })
      for (const [x, w, h, s] of openings) {
        const cy = y0 + s + h / 2
        b.box(recess, w + 0.06, h + 0.06, 0.1, x, cy, z)
        b.box(frame, w + 0.22, 0.1, 0.12, x, cy + h / 2 + 0.05, z + 0.05)
        b.box(frame, 0.1, h + 0.1, 0.1, x - w / 2 - 0.05, cy, z + 0.05)
        b.box(frame, 0.1, h + 0.1, 0.1, x + w / 2 + 0.05, cy, z + 0.05)
        if (s > 0.2) b.box(sill, w + 0.3, 0.08, 0.22, x, y0 + s - 0.04, z + 0.1)
        const gpl = new THREE.PlaneGeometry(w, h)
        gpl.translate(x, cy, z + 0.055)
        glass.push(gpl)
        b.box(frame, 0.05, h, 0.03, x, cy, z + 0.065)
        // Two shutter leaves hinged at the frame edges: closed they cover the glass, open they lie back on the wall.
        for (const dir of [-1, 1] as const) {
          const leafW = w / 2
          const pivot = new THREE.Object3D()
          pivot.position.set(x + dir * (w / 2), cy, z + 0.1)
          const leaf = new THREE.Mesh(shutterGeometry(leafW, h), shutterMat)
          leaf.position.x = -dir * leafW / 2
          pivot.add(leaf)
          group.add(pivot)
          leaves.push({ pivot, dir })
        }
      }
      group.add(new THREE.Mesh(mergeGeometries(glass), wall))
      // Balcony in front of the middle door: slab, rail, balusters; props vary by floor.
      const by = y0 + 0.03
      b.box(slab, 2.6, 0.12, 0.95, 0, by, z + 0.48)
      b.box(rail, 2.6, 0.05, 0.05, 0, by + 0.82, z + 0.93)
      for (const sx of [-1.3, 1.3]) b.box(rail, 0.05, 0.05, 0.95, sx, by + 0.82, z + 0.48)
      for (let k = 0; k <= 12; k++) b.box(rail, 0.025, 0.8, 0.025, -1.3 + k * (2.6 / 12), by + 0.42, z + 0.93)
      for (const sx of [-1.3, 1.3]) for (let k = 1; k < 4; k++) b.box(rail, 0.025, 0.8, 0.025, sx, by + 0.42, z + 0.93 - k * 0.22)
      const r = rnd()
      if (r < 0.45) {
        const ly = by + 1.55
        b.box(b.std(P.cable), 2.4, 0.015, 0.015, 0, ly, z + 0.86)
        const pivot = new THREE.Group()
        pivot.position.set(0, ly, z + 0.86)
        const lb = new Batch()
        for (let k = 0; k < 4; k++) lb.box(lb.std(P.laundry[(i + k) % P.laundry.length]), Math.round((0.3 + rnd() * 0.15) * 20) / 20, 0.4, 0.02, -0.9 + k * 0.6, -0.22, 0)
        lb.build(pivot)
        group.add(pivot)
        const ph = i * 1.7
        this.life.push(t => { pivot.rotation.x = 0.16 * Math.sin(t * 1.3 + ph) + 0.06 * Math.sin(t * 3.1 + ph) })
      }
      if (r > 0.3) {
        for (const px of [-1.15, 1.15].slice(0, r > 0.7 ? 2 : 1)) {
          b.cyl(b.std(P.pot), 0.12, 0.09, 0.22, px, by + 0.17, z + 0.8, 8)
          b.add(b.std(P.leaf), new THREE.IcosahedronGeometry(0.19, 0), px, by + 0.4, z + 0.8)
        }
      }
      if (rnd() < 0.7) {
        const ax = rnd() < 0.5 ? -2.9 : 2.9
        b.box(b.std(P.ac, { roughness: 0.6 }), 0.75, 0.45, 0.42, ax + 0.15, y0 + 0.24, z + 0.24)
        b.box(b.std('#9a9a96'), 0.6, 0.3, 0.02, ax + 0.15, y0 + 0.24, z + 0.455)
      }
      if (rnd() < 0.35) b.add(b.std(P.dish, { roughness: 0.4, metalness: 0.3 }), new THREE.SphereGeometry(0.28, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2.4), 1.1, by + 1.15, z + 0.9, [-1.2, 0.4, 0])
      const prev = old[i - 1]
      const f: Flat = {
        wall, level: prev?.level ?? 0, target: prev?.target ?? 0, flicker: prev?.flicker ?? 0,
        money: prev?.money ?? 0, moneyTarget: prev?.moneyTarget ?? 0, open: prev?.open ?? 0, leaves,
        anchor: new THREE.Vector3(0, this.floorY(i), z + 0.3),
      }
      this.poseShutters(f)
      this.flats.push(f)
    }
    b.build(group)
    this.scene.add(group)
  }
}

/** One shutter leaf centred on its own origin: a frame with tilted horizontal slats. Shared per size. */
const shutterCache = new Map<string, THREE.BufferGeometry>()
function shutterGeometry(w: number, h: number): THREE.BufferGeometry {
  const key = `${w.toFixed(3)}x${h.toFixed(3)}`
  const hit = shutterCache.get(key)
  if (hit) return hit
  const parts: THREE.BufferGeometry[] = []
  const t = 0.05
  const add = (g: THREE.BufferGeometry, x: number, y: number, rx = 0) => {
    if (rx) g.rotateX(rx)
    g.translate(x, y, 0)
    const n = g.toNonIndexed()
    n.deleteAttribute('uv')
    parts.push(n)
  }
  add(new THREE.BoxGeometry(w, t, 0.05), 0, h / 2 - t / 2)
  add(new THREE.BoxGeometry(w, t, 0.05), 0, -h / 2 + t / 2)
  add(new THREE.BoxGeometry(t, h, 0.05), -w / 2 + t / 2, 0)
  add(new THREE.BoxGeometry(t, h, 0.05), w / 2 - t / 2, 0)
  const n = Math.round(h / 0.085)
  for (let k = 0; k < n; k++) add(new THREE.BoxGeometry(w - t * 2, 0.07, 0.015), 0, -h / 2 + t + (k + 0.5) * ((h - 2 * t) / n), -0.5)
  const g = mergeGeometries(parts)
  shutterCache.set(key, g)
  return g
}

/** A flat sign with Arabic lettering, shaped by the browser. */
function signTexture(text: string, bg: string, fg: string, w = 512, h = 76): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')!
  g.fillStyle = bg
  g.fillRect(0, 0, w, h)
  g.strokeStyle = 'rgba(255,255,255,0.6)'
  g.lineWidth = Math.max(2, h * 0.05)
  g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2)
  g.fillStyle = fg
  g.font = `${Math.round(h * 0.62)}px Lalezar, Cairo, "Segoe UI", sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.direction = 'rtl'
  g.fillText(text, w / 2, h * 0.54)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** A parked car: body, cabin, windows, wheels, lights. `taxi` adds the black-and-white chequer stripe. */
function carShape(b: Batch, cx: number, cz: number, color: string, _yaw: number, taxi = false): void {
  const body = b.std(color, { roughness: 0.5, metalness: 0.2 }), glass = b.std(P.carGlass, { roughness: 0.3 }), tyre = b.std(P.tyre)
  b.box(body, 3.2, 0.6, 1.5, cx, 0.6, cz)
  b.box(body, 1.8, 0.55, 1.36, cx - 0.15, 1.17, cz)
  b.box(glass, 1.84, 0.4, 1.38, cx - 0.15, 1.18, cz)
  b.box(body, 1.6, 0.06, 1.4, cx - 0.15, 1.45, cz)
  for (const [dx, dz] of [[-1.0, -0.72], [1.0, -0.72], [-1.0, 0.72], [1.0, 0.72]]) b.cyl(tyre, 0.3, 0.3, 0.22, cx + dx, 0.3, cz + dz, 12, [Math.PI / 2, 0, 0])
  for (const dz of [-0.5, 0.5]) {
    b.box(b.glow('#fff1c8', 1.2), 0.04, 0.14, 0.3, cx + 1.61, 0.7, cz + dz)
    b.box(b.glow('#ff4a3a', 0.9), 0.04, 0.12, 0.26, cx - 1.61, 0.72, cz + dz)
  }
  if (taxi) {
    for (let k = 0; k < 10; k++) b.box(b.std(k % 2 ? '#f1efe8' : '#1a1a1a'), 0.3, 0.12, 1.52, cx - 1.35 + k * 0.3, 0.72, cz)
    b.box(b.glow('#ffe8a0', 0.8), 0.5, 0.14, 0.3, cx - 0.15, 1.55, cz)
  }
}

/** Shared radial glow for lamp halos and headlights. */
let glowTex: THREE.CanvasTexture | null = null
function glowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  glowTex = new THREE.CanvasTexture(c)
  glowTex.colorSpace = THREE.SRGBColorSpace
  return glowTex
}
