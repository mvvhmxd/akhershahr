import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import contentConfig from '../content/config.json'
import rawTable from '../content/situations.json'
import type { Renderer } from '../engine/renderer'
import { CONFIG } from '../game/config'
import type { Member } from '../sim/types'
import { FAMILY, fit, frameInRect, MODEL_YAW, tameMaterial, type Apartment, type FamilyName, type Framing, type Mood, type Reaction, type Rect } from './apartment'
import { FAMILY_MODELS, modelUrl } from './assetTable'

/**
 * Situation scenes (story 005, brief Features item "Situation scenes"). A card whose icon maps to a scene in
 * `src/content/situations.json` moves the 3D view behind the card into that scene (microbus stop, market stall,
 * pharmacy counter); any other screen shows the apartment. One WebGL renderer draws whichever view is active.
 *
 * A change of view is a cross-fade with no blank frame: on the switch frame the outgoing view is rendered, copied
 * into a 2D overlay canvas that sits between the 3D canvas and the cards, then the new view is rendered under it and
 * the overlay fades out over `situations.fadeMs` (config.json). Scenes are loaded, compiled and drawn once in the
 * background after the apartment has loaded, so a switch never waits on a download or a shader compile; a scene
 * that is not ready yet counts as "no scene" (the apartment stays) and switches in once it is ready.
 */
type Vec3 = [number, number, number]
type SceneDef = {
  background: string
  exposure: number
  light: { sky: string; ground: string; hemi: number; sun: string; sunIntensity: number; sunFrom: Vec3; sunTarget: Vec3
    lamps: { color: string; intensity: number; distance: number; at: Vec3 }[] }
  camera: { target: Vec3; from: Vec3; fit: [number, number]; fitTall: number; maxDistance: number; minDistance: number }
  models: { model: string; at: Vec3; yaw: number; size?: number; axis?: 'y' | 'long' }[]
  actor: { member: FamilyName; at: Vec3; yaw: number } | null
}
/** The validated `situations.json`. */
export type SituationTable = { icons: Record<string, string>; scenes: Record<string, SceneDef> }
type Timing = { fadeMs: number; preloadDelayMs: number }

/**
 * Validates the situation table and the timing block of `config.json` (the data-file boundary). Returns the
 * problems found; the table is usable only when the list is empty.
 */
export function parseSituations(raw: unknown, timingRaw: unknown): { table: SituationTable; timing: Timing; problems: string[] } {
  const problems: string[] = []
  const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  const num = (v: unknown, where: string, min = -1e6, max = 1e6) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) problems.push(`${where}: expected a number in ${min}..${max}`)
  }
  const vec = (v: unknown, n: number, where: string) => {
    if (!Array.isArray(v) || v.length !== n || v.some(x => typeof x !== 'number' || !Number.isFinite(x))) problems.push(`${where}: expected ${n} numbers`)
  }
  const color = (v: unknown, where: string) => {
    if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) problems.push(`${where}: expected a #rrggbb colour`)
  }
  const t = obj(timingRaw) ? timingRaw : {}
  num(t.fadeMs, 'config.situations.fadeMs', 0, 900)
  num(t.preloadDelayMs, 'config.situations.preloadDelayMs', 0, 10000)
  const r = obj(raw) ? raw : {}
  if (!obj(r.icons)) problems.push('situations.icons: missing')
  if (!obj(r.scenes)) problems.push('situations.scenes: missing')
  const scenes = obj(r.scenes) ? r.scenes : {}
  for (const [icon, id] of Object.entries(obj(r.icons) ? r.icons : {})) {
    if (typeof id !== 'string' || !obj(scenes[id])) problems.push(`situations.icons.${icon}: unknown scene ${String(id)}`)
  }
  for (const [id, s] of Object.entries(scenes)) {
    const at = `situations.scenes.${id}`
    if (!obj(s) || !obj(s.light) || !obj(s.camera) || !Array.isArray(s.models)) { problems.push(`${at}: needs light, camera and models`); continue }
    color(s.background, `${at}.background`)
    num(s.exposure, `${at}.exposure`, 0.2, 3)
    const l = s.light
    for (const k of ['sky', 'ground', 'sun'] as const) color(l[k], `${at}.light.${k}`)
    num(l.hemi, `${at}.light.hemi`, 0, 10)
    num(l.sunIntensity, `${at}.light.sunIntensity`, 0, 10)
    vec(l.sunFrom, 3, `${at}.light.sunFrom`)
    vec(l.sunTarget, 3, `${at}.light.sunTarget`)
    if (!Array.isArray(l.lamps)) problems.push(`${at}.light.lamps: expected a list`)
    else l.lamps.forEach((p: unknown, i) => {
      const lamp = obj(p) ? p : {}
      color(lamp.color, `${at}.light.lamps[${i}].color`)
      num(lamp.intensity, `${at}.light.lamps[${i}].intensity`, 0, 50)
      num(lamp.distance, `${at}.light.lamps[${i}].distance`, 0, 100)
      vec(lamp.at, 3, `${at}.light.lamps[${i}].at`)
    })
    const c = s.camera
    vec(c.target, 3, `${at}.camera.target`)
    vec(c.from, 3, `${at}.camera.from`)
    vec(c.fit, 2, `${at}.camera.fit`)
    num(c.fitTall, `${at}.camera.fitTall`, 0.5, 100)
    num(c.maxDistance, `${at}.camera.maxDistance`, 0.5, 100)
    num(c.minDistance, `${at}.camera.minDistance`, 0.1, 100)
    s.models.forEach((m: unknown, i) => {
      const mm = obj(m) ? m : {}
      if (typeof mm.model !== 'string' || !modelUrl(mm.model)) problems.push(`${at}.models[${i}]: no bundled model ${String(mm.model)}`)
      vec(mm.at, 3, `${at}.models[${i}].at`)
      num(mm.yaw, `${at}.models[${i}].yaw`)
      if (mm.size !== undefined) num(mm.size, `${at}.models[${i}].size`, 0.01, 100)
      if (mm.axis !== undefined && mm.axis !== 'y' && mm.axis !== 'long') problems.push(`${at}.models[${i}].axis: 'y' or 'long'`)
    })
    if (s.actor !== null) {
      const a = obj(s.actor) ? s.actor : {}
      if (typeof a.member !== 'string' || !(a.member in FAMILY_MODELS)) problems.push(`${at}.actor.member: unknown family member ${String(a.member)}`)
      vec(a.at, 3, `${at}.actor.at`)
      num(a.yaw, `${at}.actor.yaw`)
    }
  }
  const timing = { ...t } as unknown as Timing
  // A fade shorter than 100 ms reads as a pop; the floor keeps the change soft whatever the config says.
  if (typeof timing.fadeMs === 'number') timing.fadeMs = Math.max(100, timing.fadeMs)
  return { table: r as unknown as SituationTable, timing, problems }
}

type Built = { def: SceneDef; scene: THREE.Scene; camera: THREE.PerspectiveCamera; framing: Omit<Framing, 'time'>; slot: THREE.Group }
type Actor = { root: THREE.Object3D; mixer: THREE.AnimationMixer }
/** One requested change of view, for the evidence script: when it was asked for and when it was fully on screen. */
export type ViewChange = { to: string; requestedAt: number; shownAt: number | null }

/**
 * Owns the situation scenes and the apartment, and stands in for the apartment toward the UI: it implements the
 * same scene hooks (mood, day, focus, react, free rect) plus `setSituation`. The game loop calls `update` and
 * `render` on it instead of on the apartment. The apartment keeps updating while hidden so it never jumps back.
 */
export class Situations {
  private table: SituationTable | null
  private timing: Timing = { fadeMs: 350, preloadDelayMs: 200 }
  private built = new Map<string, Built>()
  private actors = new Map<FamilyName, Actor>()
  private actor: Actor | null = null
  private placed: FamilyName | null = null
  private warm: string[] = []
  private want: string | null = null
  private who: Member | null = null
  /** The scene on screen; null = the apartment. */
  private active: string | null = null
  private overlay = document.createElement('canvas')
  private ctx: CanvasRenderingContext2D | null
  private fadeLeft = 0
  private fadeTotal = 0
  private fadeStart = 0
  private time = 0
  private free: Rect = { x: 0, y: 0, w: 1, h: 1 }
  private fades = 0
  private changes: ViewChange[] = []

  constructor(private renderer: Renderer, readonly home: Apartment) {
    const parsed = parseSituations(rawTable, contentConfig.situations)
    if (parsed.problems.length) {
      for (const p of parsed.problems) console.warn(`Situation scenes off: ${p}`)
      this.table = null
    } else {
      this.table = parsed.table
      this.timing = parsed.timing
    }
    this.overlay.className = 'scene-fade'
    this.overlay.setAttribute('aria-hidden', 'true')
    this.overlay.hidden = true
    this.ctx = this.overlay.getContext('2d')
    renderer.canvas.after(this.overlay)
    // After a context loss three.js re-uploads on demand; draw every built scene once more off-screen before it is needed.
    renderer.canvas.addEventListener('webglcontextrestored', () => { this.warm.push(...this.built.keys()) })
  }

  // ─── scene hooks (the UI talks to this object as it did to the apartment) ──
  setMood(mood: Mood): void { this.home.setMood(mood) }
  setDay(day: number, meter: number, low: boolean): void { this.home.setDay(day, meter, low) }
  focus(who: Member | null): void { this.home.focus(who) }
  react(who: Member, kind: Reaction): void { this.home.react(who, kind) }
  setFreeRect(rect: Rect): void {
    this.free = rect
    this.home.setFreeRect(rect)
  }

  /**
   * The card on show (its icon and who it is about), or null off the card screen. A mapped icon moves the view to
   * its scene; anything else returns to the apartment. The same scene twice in a row does not fade.
   */
  setSituation(icon: string | null, who: Member | null): void {
    this.want = (icon && this.table?.icons[icon]) || null
    this.who = who
    const to = this.want ?? 'apartment'
    const last = this.changes[this.changes.length - 1]
    if ((last?.to ?? 'apartment') !== to) this.changes.push({ to, requestedAt: performance.now(), shownAt: null })
    this.markShown()
  }

  /** Read-only state for checks: the view on screen, whether a fade runs, ready scenes, fade count and view changes. */
  get status(): { view: string; fading: boolean; ready: string[]; fades: number; changes: readonly ViewChange[] } {
    return { view: this.active ?? 'apartment', fading: this.fadeLeft > 0, ready: [...this.built.keys()], fades: this.fades, changes: this.changes }
  }

  /** Loads, builds and compiles every scene in the table, after `preloadDelayMs`. Failed scenes are skipped. */
  async preload(): Promise<string[]> {
    const failures: string[] = []
    if (!this.table) return failures
    await new Promise(resolve => window.setTimeout(resolve, this.timing.preloadDelayMs))
    for (const name of Object.keys(FAMILY_MODELS) as FamilyName[]) {
      try {
        const gltf = await this.home.assets.gltf(FAMILY_MODELS[name])
        const root = cloneSkinned(gltf.scene)
        fit(root, FAMILY[name].height, 'y')
        const mixer = new THREE.AnimationMixer(root)
        const idle = gltf.animations.find(c => c.name === 'idle')
        if (idle) mixer.clipAction(idle).play()
        this.actors.set(name, { root, mixer })
      } catch (err) {
        console.warn(`Situation actor ${name} unavailable`, err)
      }
    }
    for (const [id, def] of Object.entries(this.table.scenes)) {
      try {
        await this.build(id, def)
      } catch (err) {
        console.warn(`Situation scene ${id} failed to load`, err)
        failures.push(id)
      }
    }
    return failures
  }

  update(dt: number): void {
    this.time += dt
    this.home.update(dt)
    this.actor?.mixer.update(dt)
    // Wall clock, not frame time: on a slow phone a few long frames must not stretch the fade past its budget.
    if (this.fadeLeft > 0) {
      this.fadeLeft = this.fadeTotal - (performance.now() - this.fadeStart)
      if (this.fadeLeft <= 0) {
        this.fadeLeft = 0
        this.overlay.hidden = true
        this.overlay.width = this.overlay.height = 0 // free the snapshot bitmap
        this.markShown()
      } else this.overlay.style.opacity = String(this.fadeLeft / this.fadeTotal)
    }
  }

  render(): void {
    // A scene that finished loading is drawn once under the visible view, so its buffers and shadow map are on the GPU.
    const warm = this.warm.shift()
    if (warm) this.draw(warm)
    const target = CONFIG.ui.scenes >= 0.5 && this.want && this.built.has(this.want) ? this.want : null
    if (target !== this.active) {
      this.draw(this.active)
      this.snapshot()
      this.active = target
      if (target) this.placeActor(target)
      this.fades += 1
      this.fadeTotal = this.timing.fadeMs
      this.fadeLeft = this.fadeTotal
      this.fadeStart = performance.now()
      if (this.fadeLeft <= 0) this.overlay.hidden = true
    } else if (this.active) {
      // Next card in the same scene but about someone else: swap who stands there, no fade.
      const b = this.built.get(this.active)
      if (b && this.actorName(b) !== this.placed) this.placeActor(this.active)
    }
    this.draw(this.active)
    this.markShown()
  }

  // ─── internals ─────────────────────────────────────────────────────────────
  private async build(id: string, def: SceneDef): Promise<void> {
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(def.background)
    const l = def.light
    scene.add(new THREE.HemisphereLight(l.sky, l.ground, l.hemi))
    const sun = new THREE.DirectionalLight(l.sun, l.sunIntensity)
    sun.position.set(...l.sunFrom)
    sun.target.position.set(...l.sunTarget)
    sun.castShadow = true
    const size = this.renderer.shadowMapSize
    sun.shadow.mapSize.set(size, size)
    const sc = sun.shadow.camera
    sc.left = -8; sc.right = 8; sc.top = 8; sc.bottom = -8; sc.near = 1; sc.far = 40
    sun.shadow.bias = -0.0008
    scene.add(sun, sun.target)
    for (const lamp of l.lamps) {
      const p = new THREE.PointLight(lamp.color, lamp.intensity, lamp.distance, 1.6)
      p.position.set(...lamp.at)
      scene.add(p)
    }
    for (const m of def.models) {
      const gltf = await this.home.assets.gltf(modelUrl(m.model)!)
      // Clone: the street vehicles are also in the apartment, and an object can only be in one scene.
      const obj = gltf.scene.clone(true)
      obj.traverse(o => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh) {
          mesh.castShadow = true
          mesh.receiveShadow = true
          tameMaterial(mesh.material)
        }
      })
      if (m.size) fit(obj, m.size, m.axis ?? 'long')
      const pivot = new THREE.Group()
      pivot.add(obj)
      pivot.position.set(...m.at)
      pivot.rotation.y = m.yaw
      scene.add(pivot)
    }
    const slot = new THREE.Group()
    if (def.actor) {
      slot.position.set(...def.actor.at)
      slot.rotation.y = def.actor.yaw + MODEL_YAW
    }
    scene.add(slot)
    const c = def.camera
    const camera = new THREE.PerspectiveCamera(CONFIG.scene.fov, 1, 0.1, 120)
    const built: Built = { def, scene, camera, slot, framing: {
      target: new THREE.Vector3(...c.target), from: new THREE.Vector3(...c.from), fit: c.fit, fitTall: c.fitTall, maxDistance: c.maxDistance, minDistance: c.minDistance,
    } }
    // Compile with a throwaway copy of every family member in the slot (shared materials, so the same programs), so
    // whoever the card is about needs no new shader. Copies, not the shared actors: one of them may be standing in
    // a scene that is on screen right now. The real actor is placed at switch time (render).
    const stand = new THREE.Group()
    slot.add(stand)
    if (def.actor) for (const a of this.actors.values()) stand.add(cloneSkinned(a.root))
    frameInRect(camera, this.renderer.canvas, this.free, { ...built.framing, time: 0 })
    await this.renderer.gl.compileAsync(scene, camera)
    slot.remove(stand)
    this.built.set(id, built)
    this.warm.push(id)
  }

  /** Puts the card's family member in the scene's actor slot, or the scene's default for whole-family cards. */
  private placeActor(id: string): void {
    const b = this.built.get(id)
    if (!b?.def.actor) { this.actor = null; this.placed = null; return }
    const name = this.actorName(b)
    const a = (name && this.actors.get(name)) || null
    b.slot.clear()
    if (a) {
      b.slot.add(a.root)
      a.mixer.update(0) // pose now, so the first frame is the idle clip and not the bind pose
    }
    this.actor = a
    this.placed = name
  }

  private actorName(b: Built): FamilyName | null {
    if (!b.def.actor) return null
    return (this.who && this.who in FAMILY_MODELS ? this.who : b.def.actor.member) as FamilyName
  }

  private draw(id: string | null): void {
    const b = id ? this.built.get(id) : undefined
    if (!b) {
      this.home.render()
      return
    }
    frameInRect(b.camera, this.renderer.canvas, this.free, { ...b.framing, time: this.time })
    this.renderer.gl.toneMappingExposure = CONFIG.scene.exposure * b.def.exposure
    this.renderer.render(b.scene, b.camera)
  }

  /**
   * Copies what is on screen into the overlay, right after it was drawn (the WebGL buffer is still valid in this
   * task). Mid-fade, the new frame is blended onto the old snapshot at the overlay's current opacity, so the overlay
   * shows exactly the mix the player was seeing and a second switch does not pop.
   */
  private snapshot(): void {
    const ctx = this.ctx
    const src = this.renderer.canvas
    // A lost context draws nothing: never freeze a blank frame into the overlay (the change becomes a cut instead).
    if (!ctx || this.timing.fadeMs <= 0 || this.renderer.gl.getContext().isContextLost()) {
      this.overlay.hidden = true
      return
    }
    const fading = this.fadeLeft > 0 && !this.overlay.hidden
    if (this.overlay.width !== src.width || this.overlay.height !== src.height) {
      this.overlay.width = src.width
      this.overlay.height = src.height
    }
    ctx.globalAlpha = fading ? 1 - this.fadeLeft / this.fadeTotal : 1
    ctx.drawImage(src, 0, 0)
    ctx.globalAlpha = 1
    this.overlay.style.opacity = '1'
    this.overlay.hidden = false
  }

  private markShown(): void {
    const last = this.changes[this.changes.length - 1]
    if (last && last.shownAt === null && this.fadeLeft <= 0 && (this.active ?? 'apartment') === last.to) last.shownAt = performance.now()
  }
}
