import * as THREE from 'three'
import { Assets } from '../engine/assets'
import type { Renderer } from '../engine/renderer'
import { HOST_CONFIG as C } from '../game/hostConfig'
import { STREET_MODELS } from './assetTable'

/** Where the side panel sits, so the building is framed in the free part of the screen. */
export type PanelSide = 'left' | 'right' | 'none'

type Flat = {
  wall: THREE.MeshStandardMaterial
  level: number
  target: number
  flicker: number
  money: number
  moneyTarget: number
  anchor: THREE.Vector3
}

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }

/**
 * The Shubra building in cutaway for the host screen: the building GLB (or plain boxes if it
 * fails to load) with one flat band per floor that can be lit, dimmed or glow in the money
 * colour, and a camera that pans slowly on the front and can zoom to one floor.
 */
export class Building {
  readonly scene = new THREE.Scene()
  private free: { x: number; y: number; w: number; h: number } | null = null
  readonly camera = new THREE.PerspectiveCamera(C.fov, 16 / 9, 0.1, 400)
  /** True once the GLB is in; false if the plain-box fallback is used. */
  usedGlb = false
  private flats: Flat[] = []
  private width = 9
  private depth = 6
  private height = C.baseHeight + C.floors * C.floorHeight + C.roofHeight
  private front = 3
  private fallback = new THREE.Group()
  private time = 0
  private focusFloor: number | null = null
  private focusY = 0
  private focusT = 0
  private focusSpeed = 1
  private side: PanelSide = 'none'
  private sideX = 0

  constructor(private renderer: Renderer) {
    this.scene.background = new THREE.Color(C.colors.sky)
    this.scene.fog = new THREE.Fog(C.colors.sky, 60, 140)
    this.scene.add(new THREE.HemisphereLight('#a9b8d8', '#3a2f25', 1.1))
    const sun = new THREE.DirectionalLight('#ffb878', 1.6)
    sun.position.set(-14, 22, 18)
    this.scene.add(sun)
    const fill = new THREE.DirectionalLight('#8fa6d0', 0.5)
    fill.position.set(16, 8, 10)
    this.scene.add(fill)
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ color: C.colors.ground, roughness: 1 }))
    ground.rotation.x = -Math.PI / 2
    this.scene.add(ground)
    const street = new THREE.Mesh(new THREE.PlaneGeometry(300, 7), new THREE.MeshStandardMaterial({ color: '#2c2a2c', roughness: 1 }))
    street.rotation.x = -Math.PI / 2
    street.position.set(0, 0.01, 9)
    this.scene.add(street)
    this.buildNeighbours()
    this.buildFallbackShell()
    this.layoutFlats()
    this.focusY = this.floorY(Math.ceil(C.floors / 2))
  }

  /** Loads the building GLB. Resolves false (and keeps the box building) if it fails. */
  async load(): Promise<boolean> {
    try {
      const gltf = await new Assets().gltf(STREET_MODELS.building)
      const model = gltf.scene
      model.traverse(o => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const s = m as THREE.MeshStandardMaterial
          if (s.isMeshStandardMaterial) { s.roughness = Math.max(s.roughness, 0.8); s.metalness = Math.min(s.metalness, 0.05) }
        }
      })
      model.rotation.y = C.glbYaw
      model.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(model, true)
      const size = box.getSize(new THREE.Vector3())
      model.scale.multiplyScalar(this.height / size.y)
      model.updateMatrixWorld(true)
      box.setFromObject(model, true)
      const c = box.getCenter(new THREE.Vector3())
      model.position.x -= c.x
      model.position.z -= c.z
      model.position.y -= box.min.y
      model.updateMatrixWorld(true)
      box.setFromObject(model, true)
      const s2 = box.getSize(new THREE.Vector3())
      this.width = s2.x
      this.depth = s2.z
      this.front = box.max.z
      this.fallback.visible = false
      this.scene.add(model)
      this.usedGlb = true
      this.layoutFlats()
      return true
    } catch (err) {
      console.warn('Building model failed to load; using plain floors', err)
      return false
    }
  }

  /** Floors 1..floors from the bottom: the centre height of that floor's flat band. */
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

  /** Advances lights and camera by `dt` seconds. */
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
      const lit = new THREE.Color(C.colors.warm).lerp(new THREE.Color(C.colors.money), f.money)
      const on = Math.min(1, k * 3)
      f.wall.emissive.copy(new THREE.Color(C.colors.empty).lerp(lit, on))
      f.wall.emissiveIntensity = C.emptyGlow * (1 - on) + k * (1.15 + f.money * 0.6)
    }
    this.updateCamera(dt)
  }

  /** Draws one frame. */
  render(): void {
    this.renderer.render(this.scene, this.camera)
  }

  // ─── internals ─────────────────────────────────────────────────────────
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
    const dH = (this.height * 0.5 / 0.84) / tan + this.depth / 2
    const dW = this.width / (1.6 * freeFrac * tan * aspect) + this.depth / 2
    const full = Math.max(dH, dW)
    const dist = THREE.MathUtils.lerp(full, full * C.zoomDistFrac, z)
    const bob = Math.sin((this.time / C.bobPeriod) * Math.PI * 2) * C.bobFloors * C.floorHeight * (1 - z)
    const ty = THREE.MathUtils.lerp(this.height * 0.5, this.focusY, z) + bob
    // Building centre goes to the middle of the free region: NDC x = -panelFrac*side.
    const halfW = (dist - this.depth / 2) * tan * aspect
    const tx = this.sideX * C.panelFrac * halfW
    const yaw = THREE.MathUtils.degToRad(C.panYawDeg) * Math.sin((this.time / C.panPeriod) * Math.PI * 2)
    cam.position.set(tx + Math.sin(yaw) * dist, ty + 1.2 * (1 - z), Math.cos(yaw) * dist)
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
    } else if (cam.view?.enabled) {
      cam.clearViewOffset()
      cam.fov = C.fov
      cam.aspect = W / H
      cam.updateProjectionMatrix()
    }
  }

  private buildFallbackShell(): void {
    const body = new THREE.Mesh(new THREE.BoxGeometry(this.width, this.height, this.depth), new THREE.MeshStandardMaterial({ color: C.colors.concrete, roughness: 0.95 }))
    body.position.y = this.height / 2
    this.fallback.add(body)
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 0.1), new THREE.MeshStandardMaterial({ color: '#3b2b22' }))
    door.position.set(0, 1.1, this.depth / 2 + 0.05)
    this.fallback.add(door)
    this.scene.add(this.fallback)
  }

  /** (Re)builds the flat bands in front of the facade; keeps each floor's light state. */
  private layoutFlats(): void {
    const old = this.flats
    for (const f of old) f.wall.dispose()
    this.scene.getObjectByName('flats')?.removeFromParent()
    const group = new THREE.Group()
    group.name = 'flats'
    const bw = this.width * C.bandWidth
    const bh = C.floorHeight * C.bandHeight
    const z = this.front + 0.06
    const frameMat = new THREE.MeshStandardMaterial({ color: C.colors.frame, roughness: 0.9 })
    const slabMat = new THREE.MeshStandardMaterial({ color: C.colors.slab, roughness: 0.95 })
    const darkMat = new THREE.MeshStandardMaterial({ color: '#2a2630', roughness: 1 })
    this.flats = []
    for (let i = 1; i <= C.floors; i++) {
      const y = this.floorY(i)
      const wall = new THREE.MeshStandardMaterial({ color: C.colors.darkFlat, roughness: 0.9, emissive: C.colors.warm, emissiveIntensity: 0 })
      const back = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), wall)
      back.position.set(0, y, z)
      group.add(back)
      // Frame: top, bottom (balcony slab), sides; a mullion and two furniture silhouettes read as a flat.
      const t = 0.12
      const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, yy: number, zz: number) => {
        const m = new THREE.Mesh(geo, mat); m.position.set(x, yy, zz); group.add(m)
      }
      add(new THREE.BoxGeometry(bw + t * 2, t, 0.3), frameMat, 0, y + bh / 2 + t / 2, z + 0.1)
      add(new THREE.BoxGeometry(bw + 0.8, 0.18, 0.9), slabMat, 0, y - bh / 2 - 0.09, z + 0.35)
      add(new THREE.BoxGeometry(t, bh, 0.3), frameMat, -bw / 2 - t / 2, y, z + 0.1)
      add(new THREE.BoxGeometry(t, bh, 0.3), frameMat, bw / 2 + t / 2, y, z + 0.1)
      add(new THREE.BoxGeometry(0.07, bh, 0.12), frameMat, bw * (i % 2 ? 0.18 : -0.22), y, z + 0.04)
      add(new THREE.BoxGeometry(bw * 0.26, bh * 0.3, 0.1), darkMat, bw * (i % 2 ? -0.22 : 0.2), y - bh * 0.35, z + 0.05)
      add(new THREE.BoxGeometry(0.06, bh * 0.55, 0.06), darkMat, bw * (i % 2 ? 0.34 : -0.38), y - bh * 0.22, z + 0.05)
      // Balcony rail.
      add(new THREE.BoxGeometry(bw + 0.8, 0.06, 0.06), frameMat, 0, y - bh / 2 + 0.38, z + 0.78)
      const prev = old[i - 1]
      this.flats.push({
        wall, level: prev?.level ?? 0, target: prev?.target ?? 0, flicker: prev?.flicker ?? 0,
        money: prev?.money ?? 0, moneyTarget: prev?.moneyTarget ?? 0, anchor: new THREE.Vector3(0, y, z),
      })
    }
    this.scene.add(group)
  }

  /** Dim blocks either side so the building stands in a street, not a void. */
  private buildNeighbours(): void {
    const mat = new THREE.MeshStandardMaterial({ color: C.colors.neighbour, roughness: 1 })
    const win = new THREE.MeshStandardMaterial({ color: '#1a1820', emissive: '#ffcf8a', emissiveIntensity: 0.9 })
    const blocks = [[-15, 13, 9, -2], [-24, 17, 8, -6], [15, 15, 9, -2], [24, 12, 8, -5], [-33, 10, 9, -9], [33, 18, 9, -9]]
    blocks.forEach(([x, h, w, z], n) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 8), mat)
      b.position.set(x, h / 2, z)
      this.scene.add(b)
      for (let r = 0; r < Math.floor(h / 2.4); r++) {
        for (let c = 0; c < 3; c++) {
          if ((r * 7 + c * 3 + n * 5) % 4 !== 0) continue
          const p = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.9), win)
          p.position.set(x - w / 3 + (c * w) / 3, 2 + r * 2.4, z + 4.01)
          this.scene.add(p)
        }
      }
    })
  }
}
