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
 * the overlay fades out over `situations.fadeMs` (config.json). Scenes load lazily: after the apartment has loaded,
 * the family actors are loaded, then scenes are fetched, built and compiled one at a time — the scene a card is
 * asking for first, the rest in idle time (skipped entirely on Save-Data or a 2g/3g connection, where a scene is
 * fetched only when a card needs it). A scene that is not ready yet counts as "no scene" (the apartment stays) and
 * switches in once it is ready, so a switch never waits on a download or a shader compile mid-fade.
 *
 * Signs (`signs` in the JSON) are drawn at runtime on a CanvasTexture with the page's own fonts (Lalezar, Cairo),
 * so Arabic is shaped by the browser; no text is baked into geometry.
 */
type Vec3 = [number, number, number]
/** A flat sign drawn at runtime: `text` lines (\n splits), centred on `at`, `size` = [width, height] in metres. */
type SignDef = { text: string; at: Vec3; yaw: number; size: [number, number]; bg: string; fg: string; font?: 'display' | 'body'; border?: string; pitch?: number }
type SceneDef = {
  background: string
  exposure: number
  light: { sky: string; ground: string; hemi: number; sun: string; sunIntensity: number; sunFrom: Vec3; sunTarget: Vec3
    lamps: { color: string; intensity: number; distance: number; at: Vec3 }[] }
  camera: { target: Vec3; from: Vec3; fit: [number, number]; fitTall: number; maxDistance: number; minDistance: number }
  models: { model: string; at: Vec3; yaw: number; size?: number; axis?: 'y' | 'long' }[]
  actor: { member: FamilyName; at: Vec3; yaw: number } | null
  signs?: SignDef[]
}
/** The validated `situations.json`. */
/** `cards` overrides the icon for one card id: a scene id, or 'apartment' to stay home. */
export type SituationTable = { icons: Record<string, string>; cards?: Record<string, string>; scenes: Record<string, SceneDef> }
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
  if (r.cards !== undefined && !obj(r.cards)) problems.push('situations.cards: expected an object')
  for (const [card, id] of Object.entries(obj(r.cards) ? r.cards : {})) {
    if (typeof id !== 'string' || (id !== 'apartment' && !obj(scenes[id]))) problems.push(`situations.cards.${card}: unknown scene ${String(id)}`)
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
    if (s.signs !== undefined && !Array.isArray(s.signs)) problems.push(`${at}.signs: expected a list`)
    else (s.signs as unknown[] | undefined)?.forEach((g: unknown, i) => {
      const sg = obj(g) ? g : {}
      if (typeof sg.text !== 'string' || !sg.text) problems.push(`${at}.signs[${i}].text: expected text`)
      vec(sg.at, 3, `${at}.signs[${i}].at`)
      num(sg.yaw, `${at}.signs[${i}].yaw`)
      vec(sg.size, 2, `${at}.signs[${i}].size`)
      color(sg.bg, `${at}.signs[${i}].bg`)
      color(sg.fg, `${at}.signs[${i}].fg`)
      if (sg.border !== undefined) color(sg.border, `${at}.signs[${i}].border`)
      if (sg.pitch !== undefined) num(sg.pitch, `${at}.signs[${i}].pitch`)
      if (sg.font !== undefined && sg.font !== 'display' && sg.font !== 'body') problems.push(`${at}.signs[${i}].font: 'display' or 'body'`)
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
  /** Lazy loading: scenes not built yet, whether idle-time loading is allowed, and the loader's state. */
  private queue: string[] = []
  private failed = new Set<string>()
  private background = true
  private started = false
  private pumping: Promise<void> | null = null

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
  setSituation(icon: string | null, who: Member | null, cardId: string | null = null): void {
    const byCard = cardId ? this.table?.cards?.[cardId] : undefined
    this.want = byCard !== undefined ? (byCard === 'apartment' ? null : byCard) : (icon && this.table?.icons[icon]) || null
    this.who = who
    const to = this.want ?? 'apartment'
    const last = this.changes[this.changes.length - 1]
    if ((last?.to ?? 'apartment') !== to) this.changes.push({ to, requestedAt: performance.now(), shownAt: null })
    this.markShown()
    // A card wants a scene that is not loaded: fetch it now, ahead of any idle-time loading.
    if (this.want && this.started && !this.built.has(this.want)) void this.pump()
  }

  /** Read-only state for checks: the view on screen, whether a fade runs, ready scenes, fade count and view changes. */
  get status(): { view: string; fading: boolean; ready: string[]; fades: number; changes: readonly ViewChange[] } {
    return { view: this.active ?? 'apartment', fading: this.fadeLeft > 0, ready: [...this.built.keys()], fades: this.fades, changes: this.changes }
  }

  /**
   * Loads the family actors after `preloadDelayMs`, then starts the lazy scene loader: the scene a card wants first,
   * every other scene in idle time unless the connection asks to save data. Resolves with the scenes that failed
   * once the loader goes idle. Failed scenes are skipped.
   */
  async preload(): Promise<string[]> {
    if (!this.table) return []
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
    this.queue = Object.keys(this.table.scenes)
    this.background = !saveData()
    this.started = true
    await this.pump()
    return [...this.failed]
  }

  /** Builds scenes one at a time until nothing is wanted; re-entrant calls join the running loop. */
  private pump(): Promise<void> {
    this.pumping ??= (async () => {
      const table = this.table
      while (table) {
        const wanted = this.want && !this.built.has(this.want) && !this.failed.has(this.want) ? this.want : null
        const next = wanted ?? (this.background ? this.queue.find(id => !this.built.has(id) && !this.failed.has(id)) : undefined)
        if (!next) break
        // Idle-time scenes wait for a quiet moment so they never steal frames from the card on screen.
        if (!wanted) await idle()
        if (this.built.has(next)) continue
        try {
          await this.build(next, table.scenes[next])
        } catch (err) {
          console.warn(`Situation scene ${next} failed to load`, err)
          this.failed.add(next)
        }
      }
      this.pumping = null
    })()
    return this.pumping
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
    if (def.signs?.length) {
      await fontsReady()
      for (const sg of def.signs) scene.add(makeSign(sg))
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

/** True when the browser asks to save data or reports a slow connection: scenes then load only on demand. */
function saveData(): boolean {
  const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return !!c && (c.saveData === true || /(^|-)(2g|3g)$/.test(c.effectiveType ?? ''))
}

/** Resolves at the next idle moment (or after a short pause where requestIdleCallback is missing). */
function idle(): Promise<void> {
  return new Promise(resolve => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => number }).requestIdleCallback
    if (ric) ric(() => resolve(), { timeout: 1500 })
    else window.setTimeout(resolve, 300)
  })
}

let fontsLoading: Promise<unknown> | null = null
/** Waits (at most 3 s) for the sign fonts, so Arabic is never drawn in a fallback face. */
function fontsReady(): Promise<unknown> {
  fontsLoading ??= Promise.race([
    Promise.all([document.fonts.load('64px Lalezar', 'ابت'), document.fonts.load('700 64px Cairo', 'ابت')]).catch(() => null),
    new Promise(r => window.setTimeout(r, 3000)),
  ])
  return fontsLoading
}

/**
 * Draws a sign on a CanvasTexture: rounded board in `bg`, optional border, text lines in `fg`, shaped right to left by
 * the browser. The plane is lit softly (a little self-glow) so it reads in shade without blowing out in the sun.
 */
export function makeSign(sg: SignDef): THREE.Mesh {
  const [w, h] = sg.size
  const ppm = Math.min(256, 1024 / Math.max(w, h))
  const cw = Math.max(16, Math.round(w * ppm))
  const ch = Math.max(16, Math.round(h * ppm))
  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const r = Math.min(cw, ch) * 0.12
    ctx.fillStyle = sg.border ?? sg.bg
    ctx.beginPath(); ctx.roundRect(0, 0, cw, ch, r); ctx.fill()
    if (sg.border) {
      const b = Math.min(cw, ch) * 0.07
      ctx.fillStyle = sg.bg
      ctx.beginPath(); ctx.roundRect(b, b, cw - 2 * b, ch - 2 * b, Math.max(1, r - b)); ctx.fill()
    }
    const lines = sg.text.split('\n')
    const family = sg.font === 'body' ? '800 {px}px Cairo, system-ui, sans-serif' : '{px}px Lalezar, Cairo, system-ui, sans-serif'
    let px = (ch * 0.72) / lines.length
    ctx.direction = 'rtl'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = family.replace('{px}', String(px))
    const widest = Math.max(...lines.map(l => ctx.measureText(l).width))
    if (widest > cw * 0.86) { px *= (cw * 0.86) / widest; ctx.font = family.replace('{px}', String(px)) }
    ctx.fillStyle = sg.fg
    const step = ch / lines.length
    lines.forEach((l, i) => ctx.fillText(l, cw / 2, step * (i + 0.5) + px * 0.06))
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.3, transparent: true, alphaTest: 0.5 })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
  mesh.position.set(...sg.at)
  mesh.rotation.set(sg.pitch ?? 0, sg.yaw, 0, 'YXZ')
  mesh.receiveShadow = true
  return mesh
}
