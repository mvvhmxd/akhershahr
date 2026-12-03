import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Assets } from '../engine/assets'
import type { Renderer } from '../engine/renderer'
import { CONFIG } from '../game/config'
import type { Member } from '../sim/types'
import { FAMILY_MODELS, HOME_MODELS, STREET_MODELS } from './assetTable'

/**
 * The small live 3D Shubra apartment behind the cards. The family idles and reacts to cards,
 * the light follows the time of day, and traffic passes under the window.
 */
export type Mood = 'morning' | 'day' | 'evening' | 'dark'
export type Reaction = 'good' | 'bad' | 'neutral'
/** A family member with a model (everyone but the whole-family `family`). */
export type FamilyName = keyof typeof FAMILY_MODELS
/** A screen rectangle in CSS px. */
export type Rect = { x: number; y: number; w: number; h: number }

/** Model forward axis correction (radians) so a yaw of 0 faces +Z. */
export const MODEL_YAW = -Math.PI / 2

/** Each member's standing height (m), place in the flat and reaction clips. */
export const FAMILY: Record<FamilyName, { height: number; pos: [number, number]; clips: Record<Reaction, string[]> }> = {
  teta: { height: 1.5, pos: [-2.15, 0.55], clips: { good: ['laugh_01'], bad: ['agree'], neutral: ['agree'] } },
  mahmoud: { height: 1.74, pos: [-1.05, -0.75], clips: { good: ['cheer'], bad: ['frustrated_01', 'scratch'], neutral: ['scratch'] } },
  hanan: { height: 1.62, pos: [0.45, -1.05], clips: { good: ['clap'], bad: ['complain_01'], neutral: [] } },
  youssef: { height: 1.68, pos: [1.55, -0.25], clips: { good: ['cheer'], bad: ['frustrated_02'], neutral: [] } },
  mariam: { height: 1.2, pos: [0.25, 0.85], clips: { good: ['jump'], bad: ['fold_arms'], neutral: [] } },
}

type Prop = { url: string; size: number; axis: 'y' | 'long'; pos: [number, number, number]; yaw: number }
const PROPS: Record<keyof typeof HOME_MODELS, Prop> = {
  sofa: { url: HOME_MODELS.sofa, size: 2.0, axis: 'long', pos: [-2.72, 0, -0.55], yaw: Math.PI / 2 },
  tablia: { url: HOME_MODELS.tablia, size: 0.78, axis: 'long', pos: [-0.45, 0, 0.3], yaw: 0 },
  tv: { url: HOME_MODELS.tv, size: 0.62, axis: 'long', pos: [1.55, 0.62, -2.28], yaw: 0 },
  fridge: { url: HOME_MODELS.fridge, size: 1.72, axis: 'y', pos: [2.72, 0, -2.18], yaw: 0 },
  gas: { url: HOME_MODELS.gas, size: 0.55, axis: 'y', pos: [2.85, 0, -1.2], yaw: 0 },
  cat: { url: HOME_MODELS.cat, size: 0.42, axis: 'long', pos: [-1.0, 0, 1.35], yaw: 0.6 },
}

const MOODS: Record<Mood, { hemi: number; sky: string; ground: string; sun: number; sunColor: string; tube: number; candle: number;
  skyTop: string; skyBottom: string; glow: number; exposure: number }> = {
  morning: { hemi: 1.05, sky: '#fff1d6', ground: '#8c7b68', sun: 2.4, sunColor: '#ffd7a0', tube: 0, candle: 0, skyTop: '#8fbbe0', skyBottom: '#f4d9ac', glow: 0, exposure: 1 },
  day: { hemi: 1.0, sky: '#f6f1e6', ground: '#85796c', sun: 1.9, sunColor: '#fff0d8', tube: 0, candle: 0, skyTop: '#a3c6de', skyBottom: '#ecdfc2', glow: 0, exposure: 1 },
  evening: { hemi: 0.62, sky: '#8f98bd', ground: '#4a3d35', sun: 0, sunColor: '#ffb070', tube: 6, candle: 0, skyTop: '#151a36', skyBottom: '#b85a34', glow: 0.9, exposure: 1.05 },
  dark: { hemi: 0.22, sky: '#4c5578', ground: '#221b18', sun: 0, sunColor: '#ffb070', tube: 0, candle: 4.5, skyTop: '#0d1026', skyBottom: '#6e3a26', glow: 0.7, exposure: 1.15 },
}

class Character {
  readonly root = new THREE.Group()
  private mixer?: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private idle?: THREE.AnimationAction
  private busy = false

  constructor(readonly name: FamilyName) {}

  attach(gltf: GLTF, height: number): void {
    const model = gltf.scene
    model.traverse(o => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = false
        mesh.frustumCulled = false
        tameMaterial(mesh.material)
      }
    })
    fit(model, height, 'y')
    this.root.add(model)
    this.mixer = new THREE.AnimationMixer(model)
    for (const clip of gltf.animations) this.actions.set(clip.name, this.mixer.clipAction(clip))
    this.idle = this.actions.get('idle')
    if (this.idle) {
      this.idle.play()
      this.idle.time = Math.random() * this.idle.getClip().duration
    }
    this.mixer.addEventListener('finished', e => {
      const done = e.action as THREE.AnimationAction
      if (done === this.idle || !this.idle) return
      this.idle.reset().play()
      done.crossFadeTo(this.idle, 0.35, false)
      this.busy = false
    })
  }

  play(clips: string[]): void {
    if (!this.mixer || !this.idle || this.busy || clips.length === 0) return
    const action = this.actions.get(clips[Math.floor(Math.random() * clips.length)])
    if (!action) return
    this.busy = true
    action.reset()
    action.setLoop(THREE.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    this.idle.crossFadeTo(action, 0.25, false)
  }

  update(dt: number): void {
    this.mixer?.update(dt)
  }
}

export class Apartment {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120)
  /** Shared model cache; the situation scenes clone from it rather than loading the family twice. */
  readonly assets = new Assets()
  private family = new Map<FamilyName, Character>()
  private hemi = new THREE.HemisphereLight('#fff', '#888', 1)
  private sun = new THREE.DirectionalLight('#fff', 2)
  private tube = new THREE.PointLight('#e9f4ff', 0, 9, 1.6)
  private tubeMat = new THREE.MeshStandardMaterial({ color: '#f4f7ff', emissive: '#eef6ff', emissiveIntensity: 0 })
  private candle = new THREE.PointLight('#ffb35c', 0, 6, 1.8)
  private candleMesh = new THREE.Group()
  private skyTex: THREE.CanvasTexture
  private skyCanvas = document.createElement('canvas')
  private calendar: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }
  private meterScreen: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }
  private glowMats: THREE.MeshStandardMaterial[] = []
  private ring: THREE.Mesh
  private ringTarget: FamilyName | null = null
  private vehicles: { obj: THREE.Object3D; speed: number; active: boolean; dir: number; length: number }[] = []
  private nextCar = 4
  private time = 0
  private mood: Mood = 'morning'
  private moodNow = { ...MOODS.morning }
  private free: Rect = { x: 0, y: 0, w: 1, h: 1 }
  private camBase = new THREE.Vector3(1.85, 2.2, 5.4)
  private target = new THREE.Vector3(-0.35, 0.92, -0.45)
  private renderer: Renderer
  onHonk?: () => void

  constructor(renderer: Renderer) {
    this.renderer = renderer
    this.scene.background = new THREE.Color('#3a332d')
    this.skyCanvas.width = 4
    this.skyCanvas.height = 256
    this.skyTex = new THREE.CanvasTexture(this.skyCanvas)
    this.skyTex.colorSpace = THREE.SRGBColorSpace
    this.calendar = canvasTexture(256, 320)
    this.meterScreen = canvasTexture(128, 64)
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 48), new THREE.MeshBasicMaterial({ color: '#19c46b', transparent: true, opacity: 0, depthWrite: false }))
    this.ring.rotation.x = -Math.PI / 2
    this.ring.position.y = 0.012
    this.scene.add(this.ring)
    this.buildRoom()
    this.buildLights()
    this.applyMood(1)
    this.setDay(1, 120, false)
  }

  // ─── public API ──────────────────────────────────────────────────────────
  /** Loads the family first, then the furniture, then the street. Missing models are skipped. */
  async load(onProgress: (done: number, total: number) => void): Promise<string[]> {
    const failures: string[] = []
    const jobs: { url: string; place: (g: GLTF) => void; name: string }[] = []
    for (const name of Object.keys(FAMILY) as FamilyName[]) {
      jobs.push({ name, url: FAMILY_MODELS[name], place: g => this.placeCharacter(name, g) })
    }
    for (const [name, p] of Object.entries(PROPS)) jobs.push({ name, url: p.url, place: g => this.placeProp(g, p) })
    jobs.push({ name: 'building', url: STREET_MODELS.building, place: g => this.placeBuilding(g) })
    jobs.push({ name: 'microbus', url: STREET_MODELS.microbus, place: g => this.placeVehicle(g, 5.2, 0, 1.0) })
    jobs.push({ name: 'tuktuk', url: STREET_MODELS.tuktuk, place: g => this.placeVehicle(g, 2.6, Math.PI / 2, 1.5) })
    let done = 0
    let next = 0
    const worker = async () => {
      while (next < jobs.length) {
        const job = jobs[next++]
        try {
          const gltf = await this.assets.gltf(job.url)
          job.place(gltf)
          this.renderer.gl.compile(this.scene, this.camera)
        } catch (err) {
          console.warn(`Model ${job.name} failed to load`, err)
          failures.push(job.name)
        }
        done += 1
        onProgress(done, jobs.length)
      }
    }
    await Promise.all([worker(), worker(), worker()])
    return failures
  }

  setMood(mood: Mood): void {
    this.mood = mood
  }

  setDay(day: number, meter: number, low: boolean): void {
    drawCalendar(this.calendar.canvas, day)
    this.calendar.tex.needsUpdate = true
    drawMeter(this.meterScreen.canvas, meter, low)
    this.meterScreen.tex.needsUpdate = true
  }

  /** Highlights who a card is about; `family` or null clears the ring. */
  focus(who: Member | null): void {
    this.ringTarget = who && who !== 'family' ? who : null
  }

  react(who: Member, kind: Reaction): void {
    const names = who === 'family' ? (Object.keys(FAMILY) as FamilyName[]) : [who]
    names.forEach((name, i) => {
      const c = this.family.get(name)
      if (!c) return
      const clips = FAMILY[name].clips[kind]
      if (i === 0) c.play(clips)
      else window.setTimeout(() => c.play(clips), 120 * i + Math.random() * 200)
    })
  }

  /** Screen rectangle (CSS px) not covered by the card; the room is framed inside it. */
  setFreeRect(rect: Rect): void {
    this.free = rect
  }

  update(dt: number): void {
    this.time += dt
    this.applyMood(1 - Math.exp(-dt * 2.2))
    for (const c of this.family.values()) c.update(dt)
    // Candle flicker and focus ring.
    if (this.candle.intensity > 0.01) {
      const f = 0.85 + Math.sin(this.time * 13) * 0.06 + Math.sin(this.time * 7.3) * 0.08
      this.candle.intensity = this.moodNow.candle * f
    }
    const ringMat = this.ring.material as THREE.MeshBasicMaterial
    const target = this.ringTarget ? this.family.get(this.ringTarget) : undefined
    if (target) {
      this.ring.position.x = target.root.position.x
      this.ring.position.z = target.root.position.z
    }
    ringMat.opacity += ((target ? 0.55 + Math.sin(this.time * 4) * 0.2 : 0) - ringMat.opacity) * Math.min(1, dt * 6)
    this.updateTraffic(dt)
    this.updateCamera()
  }

  render(): void {
    this.renderer.gl.toneMappingExposure = CONFIG.scene.exposure * this.moodNow.exposure
    this.renderer.render(this.scene, this.camera)
  }

  // ─── building the room ───────────────────────────────────────────────────
  private buildRoom(): void {
    const H = 3.6
    const X0 = -3.2
    const X1 = 3.2
    const ZB = -2.6
    const ZF = 9
    const wallTex = wallTexture()
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92 })
    // Floor tiles.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, ZF - ZB), new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.65 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.set(0, 0, (ZB + ZF) / 2)
    floor.receiveShadow = true
    this.scene.add(floor)
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, ZF - ZB), new THREE.MeshStandardMaterial({ color: '#e4dccb', roughness: 1 }))
    ceiling.rotation.x = Math.PI / 2
    ceiling.position.set(0, H, (ZB + ZF) / 2)
    this.scene.add(ceiling)
    // Back wall with the window opening (x -1.65..-0.25, y 1.0..2.3).
    const wx0 = -1.65
    const wx1 = -0.25
    const wy0 = 1.0
    const wy1 = 2.3
    const back = (x0: number, x1: number, y0: number, y1: number) => this.wallPiece(wallMat, x0, x1, y0, y1, 'back', ZB, H)
    back(X0, wx0, 0, H)
    back(wx1, X1, 0, H)
    back(wx0, wx1, 0, wy0)
    back(wx0, wx1, wy1, H)
    // Side walls; the right wall has the front door (z 0.5..1.45).
    this.wallPiece(wallMat, ZB, ZF, 0, H, 'left', X0, H)
    this.wallPiece(wallMat, ZB, 0.5, 0, H, 'right', X1, H)
    this.wallPiece(wallMat, 1.45, ZF, 0, H, 'right', X1, H)
    this.wallPiece(wallMat, 0.5, 1.45, 2.15, H, 'right', X1, H)
    const corridor = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.15), new THREE.MeshBasicMaterial({ color: '#151216' }))
    corridor.position.set(X1 + 0.6, 1.075, 0.975)
    corridor.rotation.y = -Math.PI / 2
    this.scene.add(corridor)
    const door = box(0.05, 2.1, 0.92, '#6b4a33')
    door.position.set(X1 + 0.35, 1.05, 0.55 + 0.46)
    door.rotation.y = -0.9
    this.scene.add(door)
    // Skirting line.
    const skirt = new THREE.MeshStandardMaterial({ color: '#5f6f66', roughness: 0.6 })
    for (const [w, d, x, z] of [[X1 - X0, 0.03, 0, ZB + 0.015], [0.03, ZF - ZB, X0 + 0.015, (ZB + ZF) / 2]] as const) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), skirt)
      m.position.set(x, 0.05, z)
      this.scene.add(m)
    }
    this.buildWindow(wx0, wx1, wy0, wy1, ZB)
    this.buildOutside()
    // Rug.
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.9), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 0.95 }))
    rug.rotation.x = -Math.PI / 2
    rug.position.set(-0.4, 0.006, 0.35)
    rug.receiveShadow = true
    this.scene.add(rug)
    // TV cabinet.
    const cab = box(1.25, 0.6, 0.42, '#7b5536')
    cab.position.set(1.55, 0.3, -2.36)
    cab.castShadow = true
    cab.receiveShadow = true
    this.scene.add(cab)
    // Fluorescent tube on the back wall.
    const fixture = box(1.3, 0.07, 0.08, '#d9d6cc')
    fixture.position.set(0.9, 2.62, ZB + 0.05)
    this.scene.add(fixture)
    const tubeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.18, 10), this.tubeMat)
    tubeMesh.rotation.z = Math.PI / 2
    tubeMesh.position.set(0.9, 2.57, ZB + 0.1)
    this.scene.add(tubeMesh)
    // Wall calendar, framed photo and the prepaid meter by the door.
    const cal = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.52), new THREE.MeshStandardMaterial({ map: this.calendar.tex, roughness: 0.9 }))
    cal.position.set(-2.45, 1.75, ZB + 0.012)
    this.scene.add(cal)
    const frame = box(0.62, 0.46, 0.03, '#a07a3c')
    frame.position.set(0.55, 1.85, ZB + 0.02)
    this.scene.add(frame)
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.36), new THREE.MeshStandardMaterial({ map: photoTexture(), roughness: 0.8 }))
    photo.position.set(0.55, 1.85, ZB + 0.037)
    this.scene.add(photo)
    const meterBox = box(0.05, 0.42, 0.3, '#c9c4b8')
    meterBox.position.set(X1 - 0.03, 1.55, 0.05)
    this.scene.add(meterBox)
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), new THREE.MeshBasicMaterial({ map: this.meterScreen.tex, toneMapped: false }))
    screen.position.set(X1 - 0.058, 1.62, 0.05)
    screen.rotation.y = -Math.PI / 2
    this.scene.add(screen)
    // Candle for nights without electricity.
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 12), new THREE.MeshStandardMaterial({ color: '#f3ead6' }))
    wax.position.y = 0.07
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), new THREE.MeshBasicMaterial({ color: '#ffd27a' }))
    flame.position.y = 0.16
    flame.scale.y = 1.8
    this.candleMesh.add(wax, flame)
    this.candleMesh.position.set(-0.45, 0.36, 0.3)
    this.candleMesh.visible = false
    this.scene.add(this.candleMesh)
  }

  private wallPiece(mat: THREE.Material, a0: number, a1: number, y0: number, y1: number, side: 'back' | 'left' | 'right', at: number, H: number): void {
    const w = a1 - a0
    const h = y1 - y0
    const geo = new THREE.PlaneGeometry(w, h)
    const uv = geo.attributes.uv as THREE.BufferAttribute
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i += 1) {
      const lx = pos.getX(i) + w / 2
      const ly = pos.getY(i) + h / 2
      uv.setXY(i, (a0 + lx) / 3, (y0 + ly) / H)
    }
    const m = new THREE.Mesh(geo, mat)
    m.receiveShadow = true
    if (side === 'back') m.position.set((a0 + a1) / 2, (y0 + y1) / 2, at)
    else {
      m.position.set(at, (y0 + y1) / 2, (a0 + a1) / 2)
      m.rotation.y = side === 'left' ? Math.PI / 2 : -Math.PI / 2
      if (side === 'right') {
        // Mirror so texture u runs the same way on both side walls.
        m.position.z = (a0 + a1) / 2
      }
    }
    this.scene.add(m)
  }

  private buildWindow(x0: number, x1: number, y0: number, y1: number, z: number): void {
    const wood = '#e9e2d0'
    const t = 0.06
    const parts: [number, number, number, number][] = [
      [x1 - x0 + t * 2, t, (x0 + x1) / 2, y0 - t / 2], [x1 - x0 + t * 2, t, (x0 + x1) / 2, y1 + t / 2],
      [t, y1 - y0, x0 - t / 2, (y0 + y1) / 2], [t, y1 - y0, x1 + t / 2, (y0 + y1) / 2], [0.035, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2],
    ]
    for (const [w, h, x, y] of parts) {
      const m = box(w, h, 0.12, wood)
      m.position.set(x, y, z)
      this.scene.add(m)
    }
    const sill = box(x1 - x0 + 0.3, 0.05, 0.28, '#d8d0bd')
    sill.position.set((x0 + x1) / 2, y0 - 0.03, z + 0.1)
    this.scene.add(sill)
    // Green wooden shutters, open.
    const green = new THREE.MeshStandardMaterial({ color: '#3f7d5c', roughness: 0.7 })
    for (const side of [-1, 1]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) / 2, y1 - y0, 0.03), green)
      const hinge = new THREE.Group()
      hinge.position.set(side < 0 ? x0 : x1, (y0 + y1) / 2, z - 0.07)
      sh.position.x = side * (x1 - x0) / 4
      hinge.add(sh)
      hinge.rotation.y = side * -1.25
      this.scene.add(hinge)
      for (let i = 0; i < 7; i += 1) {
        const slat = box((x1 - x0) / 2 - 0.06, 0.02, 0.04, '#2f6248')
        slat.position.set(side * (x1 - x0) / 4, -0.5 + i * 0.16, 0.012)
        hinge.add(slat)
      }
    }
    // Sunlight patch through the window.
    this.sun.position.set(-3.5, 7, -12)
    this.sun.target.position.set(-0.6, 0, 0.6)
    this.scene.add(this.sun.target)
  }

  private buildOutside(): void {
    drawSky(this.skyCanvas, MOODS.morning.skyTop, MOODS.morning.skyBottom)
    this.skyTex.needsUpdate = true
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(90, 40), new THREE.MeshBasicMaterial({ map: this.skyTex, toneMapped: false, fog: false }))
    sky.position.set(0, 10, -40)
    this.scene.add(sky)
    const street = new THREE.Mesh(new THREE.PlaneGeometry(80, 12), new THREE.MeshStandardMaterial({ color: '#5d5853', roughness: 1 }))
    street.rotation.x = -Math.PI / 2
    street.position.set(0, -1.2, -10)
    this.scene.add(street)
    // Simple blocks behind the main building, lit at night.
    const rnd = mulberry(7)
    for (let i = 0; i < 9; i += 1) {
      const w = 4 + rnd() * 4
      const h = 9 + rnd() * 14
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.08, 0.18, 0.5 + rnd() * 0.15), roughness: 1, map: windowsTexture(rnd), emissive: '#ffcf8a', emissiveIntensity: 0 })
      mat.emissiveMap = mat.map
      this.glowMats.push(mat)
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 4), mat)
      b.position.set(-22 + i * 5.5 + rnd() * 2, -1.2 + h / 2, -24 - rnd() * 6)
      this.scene.add(b)
    }
  }

  private buildLights(): void {
    this.scene.add(this.hemi)
    this.sun.castShadow = true
    const size = this.renderer.shadowMapSize
    this.sun.shadow.mapSize.set(size, size)
    const cam = this.sun.shadow.camera
    cam.left = -5; cam.right = 5; cam.top = 5; cam.bottom = -5; cam.near = 1; cam.far = 30
    this.sun.shadow.bias = -0.0008
    this.scene.add(this.sun)
    this.tube.position.set(0.6, 3.25, -0.6)
    this.scene.add(this.tube)
    this.candle.position.set(-0.45, 0.62, 0.3)
    this.scene.add(this.candle)
    const fill = new THREE.PointLight('#ffe7c4', 0.6, 12, 2)
    fill.position.set(2, 2.6, 2.5)
    this.scene.add(fill)
  }

  private applyMood(k: number): void {
    const to = MOODS[this.mood]
    const n = this.moodNow
    for (const key of ['hemi', 'sun', 'tube', 'candle', 'glow', 'exposure'] as const) n[key] += (to[key] - n[key]) * k
    for (const key of ['sky', 'ground', 'sunColor', 'skyTop', 'skyBottom'] as const) {
      n[key] = '#' + new THREE.Color(n[key]).lerp(new THREE.Color(to[key]), k).getHexString()
    }
    this.hemi.intensity = n.hemi
    this.hemi.color.set(n.sky)
    this.hemi.groundColor.set(n.ground)
    this.sun.intensity = n.sun
    this.sun.color.set(n.sunColor)
    this.tube.intensity = n.tube
    this.tubeMat.emissiveIntensity = n.tube > 0.2 ? 0.8 : 0
    this.candle.intensity = n.candle
    this.candleMesh.visible = n.candle > 0.3
    for (const m of this.glowMats) m.emissiveIntensity = n.glow * 0.55
    drawSky(this.skyCanvas, n.skyTop, n.skyBottom)
    this.skyTex.needsUpdate = true
  }

  // ─── models ──────────────────────────────────────────────────────────────
  private placeCharacter(name: FamilyName, gltf: GLTF): void {
    const def = FAMILY[name]
    const c = new Character(name)
    c.attach(gltf, def.height)
    const [x, z] = def.pos
    c.root.position.set(x, 0, z)
    const look = new THREE.Vector3(this.camBase.x, 0, this.camBase.z)
    c.root.rotation.y = Math.atan2(look.x - x, look.z - z) * 0.75 + MODEL_YAW
    this.scene.add(c.root)
    this.family.set(name, c)
  }

  private placeProp(gltf: GLTF, p: Prop): void {
    const model = gltf.scene
    model.traverse(o => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
        tameMaterial(mesh.material)
      }
    })
    fit(model, p.size, p.axis === 'y' ? 'y' : 'long')
    const pivot = new THREE.Group()
    pivot.add(model)
    pivot.position.set(...p.pos)
    pivot.rotation.y = p.yaw
    this.scene.add(pivot)
  }

  private placeBuilding(gltf: GLTF): void {
    const model = gltf.scene
    model.traverse(o => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) {
        const mat = mesh.material as THREE.MeshStandardMaterial
        tameMaterial(mat)
        if (mat.map) {
          mat.emissiveMap = mat.map
          mat.emissive = new THREE.Color('#ffcf8a')
          mat.emissiveIntensity = 0
          this.glowMats.push(mat)
        }
      }
    })
    fit(model, 15, 'y')
    const pivot = new THREE.Group()
    pivot.add(model)
    pivot.position.set(-1.4, -1.2, -15)
    this.scene.add(pivot)
  }

  private placeVehicle(gltf: GLTF, length: number, yaw: number, speedScale: number): void {
    const model = gltf.scene
    model.traverse(o => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) tameMaterial(mesh.material)
    })
    fit(model, length, 'long')
    const inner = new THREE.Group()
    inner.add(model)
    inner.rotation.y = yaw
    const pivot = new THREE.Group()
    pivot.add(inner)
    pivot.visible = false
    this.scene.add(pivot)
    this.vehicles.push({ obj: pivot, speed: 6 * speedScale, active: false, dir: 1, length })
  }

  private updateTraffic(dt: number): void {
    this.nextCar -= dt
    if (this.nextCar <= 0) {
      this.nextCar = 5 + Math.random() * 9
      const idle = this.vehicles.filter(v => !v.active)
      if (idle.length) {
        const v = idle[Math.floor(Math.random() * idle.length)]
        v.active = true
        v.dir = Math.random() < 0.5 ? 1 : -1
        v.obj.visible = true
        v.obj.position.set(-v.dir * 26, -1.2, v.dir > 0 ? -8.6 : -10.4)
        v.obj.rotation.y = v.dir > 0 ? 0 : Math.PI
        if (Math.random() < 0.45) window.setTimeout(() => this.onHonk?.(), 1800 + Math.random() * 1500)
      }
    }
    for (const v of this.vehicles) {
      if (!v.active) continue
      v.obj.position.x += v.dir * v.speed * dt
      v.obj.position.y = -1.2 + Math.abs(Math.sin(this.time * 9)) * 0.02
      if (Math.abs(v.obj.position.x) > 27) {
        v.active = false
        v.obj.visible = false
      }
    }
  }

  // ─── camera framing ──────────────────────────────────────────────────────
  private updateCamera(): void {
    frameInRect(this.camera, this.renderer.canvas, this.free, {
      target: this.target, from: this.camBase, fit: [5.4, 2.3], fitTall: 4.7, maxDistance: 10.5, minDistance: 3.5, time: this.time,
    })
  }
}

/** How a camera frames its subject inside the free rectangle above the card. */
export type Framing = {
  /** Point the camera looks at. */
  target: THREE.Vector3
  /** Any point on the line the camera looks along (sets the direction only). */
  from: THREE.Vector3
  /** Width and height (m) that must fit in the free rectangle; `fitTall` replaces the width on portrait rectangles. */
  fit: [number, number]
  fitTall: number
  /** The camera stays within this distance of the target (inside the room); a narrow screen widens the lens instead. */
  maxDistance: number
  minDistance: number
  /** Seconds, for the idle drift (`CONFIG.scene.sway`). */
  time: number
}

/**
 * Frames `f.fit` metres of the scene inside the screen rectangle `free` with an off-centre view, so the subject sits
 * in the gap above the card rather than under it. Shared by the apartment and the situation scenes.
 */
export function frameInRect(camera: THREE.PerspectiveCamera, canvas: HTMLCanvasElement, free: Rect, f: Framing): void {
  const W = canvas.clientWidth || window.innerWidth
  const H = canvas.clientHeight || window.innerHeight
  const fw = Math.max(80, free.w)
  const fh = Math.max(80, free.h)
  let vfov = THREE.MathUtils.degToRad(CONFIG.scene.fov)
  const fitW = fw / Math.max(1, fh) < 1 ? f.fitTall : f.fit[0]
  const ppm = Math.min(fw / fitW, fh / f.fit[1])
  const maxD = f.maxDistance
  let d = (H / 2) / (ppm * Math.tan(vfov / 2))
  if (d > maxD) {
    vfov = Math.min(THREE.MathUtils.degToRad(72), 2 * Math.atan((H / 2) / (ppm * maxD)))
    d = Math.min(maxD, (H / 2) / (ppm * Math.tan(vfov / 2)))
  }
  d = Math.max(f.minDistance, d)
  const dir = f.from.clone().sub(f.target).normalize()
  const sway = CONFIG.scene.sway
  const swayV = new THREE.Vector3(Math.sin(f.time * 0.21) * 0.12 * sway, Math.sin(f.time * 0.17) * 0.05 * sway, 0)
  camera.position.copy(f.target).addScaledVector(dir, d).add(swayV)
  camera.lookAt(f.target)
  const cx = free.x + fw / 2
  const cy = free.y + fh / 2
  const Wf = 2 * Math.max(cx, W - cx)
  const Hf = 2 * Math.max(cy, H - cy)
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(vfov / 2) * Hf / H))
  camera.aspect = Wf / Hf
  camera.setViewOffset(Wf, Hf, Wf / 2 - cx, Hf / 2 - cy, W, H)
  camera.updateProjectionMatrix()
}

// ─── helpers ───────────────────────────────────────────────────────────────
/** Keeps imported materials matte and non-metallic so they sit in the worn, flat-lit look. */
export function tameMaterial(material: THREE.Material | THREE.Material[]): void {
  for (const m of Array.isArray(material) ? material : [material]) {
    const s = m as THREE.MeshStandardMaterial
    if (s.isMeshStandardMaterial) {
      s.roughness = Math.max(s.roughness, 0.75)
      s.metalness = Math.min(s.metalness, 0.1)
    }
  }
}

/** Scales a model so its height (or longest horizontal side) equals `size`, then grounds and centers it. */
export function fit(obj: THREE.Object3D, size: number, axis: 'y' | 'long'): void {
  obj.updateMatrixWorld(true)
  const box3 = new THREE.Box3().setFromObject(obj, true)
  const s = box3.getSize(new THREE.Vector3())
  const ref = axis === 'y' ? s.y : Math.max(s.x, s.z)
  if (ref > 0) obj.scale.multiplyScalar(size / ref)
  obj.updateMatrixWorld(true)
  box3.setFromObject(obj, true)
  const c = box3.getCenter(new THREE.Vector3())
  obj.position.x -= c.x
  obj.position.z -= c.z
  obj.position.y -= box3.min.y
}

function box(w: number, h: number, d: number, color: string): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }))
}

function canvasTexture(w: number, h: number): { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return { canvas, tex }
}

function mulberry(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function wallTexture(): THREE.CanvasTexture {
  const { canvas, tex } = canvasTexture(512, 512)
  const g = canvas.getContext('2d')!
  // Lower 40%: faded mint oil paint; upper: whitewash. Texture v=0 is the floor.
  g.fillStyle = '#e6dfcf'
  g.fillRect(0, 0, 512, 512)
  g.fillStyle = '#8fb3a5'
  g.fillRect(0, 512 * 0.6, 512, 512 * 0.4)
  g.fillStyle = '#5f8578'
  g.fillRect(0, 512 * 0.6 - 4, 512, 5)
  const rnd = mulberry(3)
  for (let i = 0; i < 70; i += 1) {
    g.fillStyle = `rgba(${90 + rnd() * 40},${80 + rnd() * 30},${60 + rnd() * 20},${0.03 + rnd() * 0.05})`
    const r = 10 + rnd() * 60
    g.beginPath()
    g.ellipse(rnd() * 512, rnd() * 512, r, r * (0.4 + rnd()), rnd() * 3, 0, Math.PI * 2)
    g.fill()
  }
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

function tileTexture(): THREE.CanvasTexture {
  const { canvas, tex } = canvasTexture(256, 256)
  const g = canvas.getContext('2d')!
  const rnd = mulberry(11)
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      const light = (x + y) % 2 === 0
      g.fillStyle = light ? '#d8cdb8' : '#b9a98f'
      g.fillRect(x * 64, y * 64, 64, 64)
      for (let i = 0; i < 30; i += 1) {
        g.fillStyle = `rgba(60,50,40,${rnd() * 0.12})`
        g.fillRect(x * 64 + rnd() * 64, y * 64 + rnd() * 64, 2, 2)
      }
    }
  }
  g.strokeStyle = 'rgba(70,60,50,0.5)'
  g.lineWidth = 2
  for (let i = 0; i <= 4; i += 1) {
    g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke()
    g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke()
  }
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(4, 7)
  return tex
}

function rugTexture(): THREE.CanvasTexture {
  const { canvas, tex } = canvasTexture(512, 360)
  const g = canvas.getContext('2d')!
  g.fillStyle = '#8e2f2a'
  g.fillRect(0, 0, 512, 360)
  g.strokeStyle = '#e2b55a'
  g.lineWidth = 10
  g.strokeRect(22, 22, 468, 316)
  g.strokeStyle = '#1f3d5c'
  g.lineWidth = 6
  g.strokeRect(44, 44, 424, 272)
  g.fillStyle = '#e2b55a'
  for (let i = 0; i < 5; i += 1) {
    const x = 96 + i * 80
    g.beginPath(); g.moveTo(x, 130); g.lineTo(x + 30, 180); g.lineTo(x, 230); g.lineTo(x - 30, 180); g.closePath(); g.fill()
  }
  g.fillStyle = '#1f3d5c'
  for (let i = 0; i < 5; i += 1) {
    const x = 96 + i * 80
    g.beginPath(); g.arc(x, 180, 10, 0, Math.PI * 2); g.fill()
  }
  return tex
}

function photoTexture(): THREE.CanvasTexture {
  const { canvas, tex } = canvasTexture(256, 180)
  const g = canvas.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 180)
  grad.addColorStop(0, '#c9b48e')
  grad.addColorStop(1, '#8c7457')
  g.fillStyle = grad
  g.fillRect(0, 0, 256, 180)
  // Sepia wedding photo silhouettes.
  g.fillStyle = '#4a3a2b'
  g.beginPath(); g.arc(100, 70, 18, 0, Math.PI * 2); g.fill()
  g.fillRect(84, 88, 32, 70)
  g.fillStyle = '#f2e8d6'
  g.beginPath(); g.arc(150, 74, 16, 0, Math.PI * 2); g.fill()
  g.beginPath(); g.moveTo(132, 92); g.lineTo(168, 92); g.lineTo(182, 160); g.lineTo(118, 160); g.closePath(); g.fill()
  return tex
}

function windowsTexture(rnd: () => number): THREE.CanvasTexture {
  const { canvas, tex } = canvasTexture(64, 128)
  const g = canvas.getContext('2d')!
  g.fillStyle = '#2a2420'
  g.fillRect(0, 0, 64, 128)
  for (let y = 4; y < 128; y += 12) {
    for (let x = 4; x < 64; x += 14) {
      g.fillStyle = rnd() < 0.45 ? '#ffd08a' : '#3a332e'
      g.fillRect(x, y, 8, 7)
    }
  }
  return tex
}

function drawSky(canvas: HTMLCanvasElement, top: string, bottom: string): void {
  const g = canvas.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, canvas.height)
  grad.addColorStop(0, top)
  grad.addColorStop(1, bottom)
  g.fillStyle = grad
  g.fillRect(0, 0, canvas.width, canvas.height)
}

const AR_DIGITS = (n: number) => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)])

function drawCalendar(canvas: HTMLCanvasElement, day: number): void {
  const g = canvas.getContext('2d')!
  g.fillStyle = '#f7f2e7'
  g.fillRect(0, 0, 256, 320)
  g.fillStyle = '#c8402f'
  g.fillRect(0, 0, 256, 78)
  g.fillStyle = '#fff'
  g.font = '44px Lalezar, Cairo, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('نوفمبر', 128, 42)
  g.fillStyle = '#2b2622'
  g.font = '150px Lalezar, Cairo, sans-serif'
  g.fillText(AR_DIGITS(Math.max(1, Math.min(30, day))), 128, 196)
  g.fillStyle = 'rgba(43,38,34,0.5)'
  g.font = '26px Cairo, sans-serif'
  g.fillText('٢٠٢٦', 128, 292)
}

function drawMeter(canvas: HTMLCanvasElement, meter: number, low: boolean): void {
  const g = canvas.getContext('2d')!
  g.fillStyle = low ? '#3a0f0c' : '#0e2a1b'
  g.fillRect(0, 0, 128, 64)
  g.fillStyle = low ? '#ff6b57' : '#7dffb0'
  g.font = 'bold 34px monospace'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(Math.max(0, meter).toFixed(1), 64, 34)
}
