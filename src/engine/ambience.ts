/**
 * Per-scene ambience: a looping bed (one or more layers) plus occasional accent one-shots, crossfaded
 * when the scene changes. What plays where lives in `src/content/ambience.json`; this file holds no
 * scene names or levels.
 *
 * Graph, one automation owner per param:
 *   source -> voice gain (loop seam crossfade) -> layer gain (bed level) -> scene gain (scene fade) -> out
 *   accent -> accent gain (+ pan) -> scene gain
 * `out` is the Audio ambience bus, which only mute touches.
 *
 * Loops are not `loop = true` (MP3 encoder padding clicks at the seam): overlapping copies are scheduled
 * ahead in context time with equal-power crossfades. Nothing is scheduled while the context is not
 * running (before the first tap, or iOS interruptions), so copies never pile up at a frozen time.
 */

/** One bed layer of a scene: a file name (without .mp3) and its linear gain. */
export interface AmbienceLayer { file: string; gain: number }

/** One scene's sound: bed layers, optional accents and how often they come (seconds, [min, max]). */
export interface AmbienceScene {
  beds: AmbienceLayer[]
  accents?: AmbienceLayer[]
  accentEvery?: [number, number]
}

/** The shape of `src/content/ambience.json`. */
export interface AmbienceConfig {
  source?: string
  /** Seconds for the fade between scenes. */
  crossfade: number
  /** Seconds of equal-power overlap at each loop seam. */
  loopFade: number
  /** Default accent interval in seconds, [min, max]. */
  accentEvery: [number, number]
  /** Accent gain varies by up to this fraction either way. */
  accentGainJitter: number
  /** Accents pan up to this far left or right (0..1). */
  accentPan: number
  /** Scene key used for the apartment, menus and any unknown scene id. */
  home: string
  scenes: Record<string, AmbienceScene>
}

/** What the scheduler needs from the audio context, so tests can pass a fake. */
export type AmbienceContext = Pick<AudioContext, 'currentTime' | 'state' | 'createGain' | 'createBufferSource' | 'addEventListener'>
  & Partial<Pick<AudioContext, 'createStereoPanner'>>

/** Fetches and decodes one file URL. */
export type BufferLoader = (url: string) => Promise<AudioBuffer>

const LOOKAHEAD = 2.5
const START_AHEAD = 0.05
const TICK_MS = 400
const MAX_CACHED = 6
const CURVE = 64
const fadeIn = new Float32Array(CURVE)
const fadeOut = new Float32Array(CURVE)
for (let i = 0; i < CURVE; i++) {
  const x = i / (CURVE - 1)
  fadeIn[i] = Math.sin((x * Math.PI) / 2)
  fadeOut[i] = Math.cos((x * Math.PI) / 2)
}

interface BedLoop { buffer: AudioBuffer; gain: GainNode; next: number; offset: number; voices: AudioBufferSourceNode[] }
interface Layer { key: string; gain: GainNode; beds: BedLoop[]; shots: AudioBufferSourceNode[]; accents: { buffer: AudioBuffer; gain: number }[]; every: [number, number]; nextAccent: number; started: boolean }

/** Picks the scene key for a scene id: the id itself when it has an entry, otherwise the home key. */
export function ambienceKey(config: AmbienceConfig, sceneId: string | null | undefined): string {
  return sceneId && config.scenes[sceneId] ? sceneId : config.home
}

/** Checks the raw ambience.json shape and returns it typed; throws on anything malformed. */
export function parseAmbienceConfig(raw: unknown): AmbienceConfig {
  const fail = (what: string): never => { throw new Error(`ambience.json: ${what}`) }
  const c = raw as AmbienceConfig
  const num = (v: unknown, what: string) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail(what) }
  const range = (v: unknown, what: string) => {
    if (!Array.isArray(v) || v.length !== 2) fail(what)
    const [a, b] = v as number[]
    num(a, what); num(b, what)
    if (a > b) fail(what)
  }
  const layers = (v: unknown, what: string) => {
    if (!Array.isArray(v)) fail(what)
    for (const l of v as AmbienceLayer[]) {
      if (!l || typeof l.file !== 'string' || !l.file) fail(`${what} file`)
      num(l.gain, `${what} gain`)
    }
  }
  if (!c || typeof c !== 'object') fail('not an object')
  num(c.crossfade, 'crossfade'); num(c.loopFade, 'loopFade'); num(c.accentGainJitter, 'accentGainJitter'); num(c.accentPan, 'accentPan')
  range(c.accentEvery, 'accentEvery')
  if (!c.scenes || typeof c.scenes !== 'object') fail('scenes')
  for (const [id, s] of Object.entries(c.scenes)) {
    layers(s.beds, `${id}.beds`)
    if (s.accents !== undefined) layers(s.accents, `${id}.accents`)
    if (s.accentEvery !== undefined) range(s.accentEvery, `${id}.accentEvery`)
  }
  if (typeof c.home !== 'string' || !c.scenes[c.home]) fail('home must name a scene')
  return c
}

/** Every file name a config refers to (beds and accents). */
export function ambienceFiles(config: AmbienceConfig): string[] {
  const names = new Set<string>()
  for (const s of Object.values(config.scenes)) for (const l of [...s.beds, ...(s.accents ?? [])]) names.add(l.file)
  return [...names]
}

/** Scene ambience player. Call `setScene()` whenever the view changes; repeated calls are free. */
export class Ambience {
  private wanted: string | null = null
  private layer: Layer | null = null
  private gen = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private cache = new Map<string, Promise<AudioBuffer>>()

  /**
   * @param ctx    the audio context (or a fake with the same scheduling calls)
   * @param out    where the ambience goes: the Audio ambience bus
   * @param config the parsed ambience.json
   * @param urls   file name (without .mp3) -> bundled URL
   * @param loader fetch + decode; injected so the player can be driven without a network
   * @param random 0..1 source for offsets, accent timing, gain and pan; injectable for deterministic tests
   */
  constructor(
    private ctx: AmbienceContext,
    private out: AudioNode,
    private config: AmbienceConfig,
    private urls: Record<string, string>,
    private loader: BufferLoader,
    private random: () => number = Math.random,
  ) {
    // Resuming after a tap or an iOS interruption: schedule straight away instead of waiting a tick.
    ctx.addEventListener('statechange', () => this.tick())
  }

  /** The scene key last asked for (after unknown ids fall back to home), or null before the first call. */
  get scene(): string | null { return this.wanted }

  /** The scene key whose sound is actually loaded and scheduled, or null while loading / before start. */
  get playing(): string | null { return this.layer?.started ? this.layer.key : null }

  /**
   * Moves the ambience to a scene id (null or an id without an entry = home). Fades the old scene out
   * and the new one in over `crossfade` seconds once its files are loaded.
   */
  setScene(sceneId: string | null | undefined): void {
    const key = ambienceKey(this.config, sceneId)
    if (key === this.wanted) return
    this.wanted = key
    const gen = ++this.gen
    this.fadeOutLayer()
    const scene = this.config.scenes[key]
    if (!scene) return
    const files = [...scene.beds, ...(scene.accents ?? [])].map(l => l.file)
    Promise.all(files.map(f => this.buffer(f))).then(buffers => {
      if (gen !== this.gen) return
      this.startLayer(key, scene, buffers)
    }).catch(err => console.warn('Ambience unavailable for', key, err))
  }

  /** Stops everything at once (no fade) and the scheduler. */
  dispose(): void {
    this.gen++
    this.wanted = null
    if (this.layer) this.killLayer(this.layer)
    this.layer = null
    clearInterval(this.timer)
    this.timer = undefined
  }

  private buffer(file: string): Promise<AudioBuffer> {
    const url = this.urls[file]
    if (!url) return Promise.reject(new Error(`no bundled ambience file ${file}`))
    let p = this.cache.get(file)
    if (p) this.cache.delete(file)
    else p = this.loader(url)
    this.cache.set(file, p)
    p.catch(() => { if (this.cache.get(file) === p) this.cache.delete(file) })
    // Decoded beds are ~8 MB each; keep only the few most recent so touring every scene stays light on phones.
    const keep = new Set(this.layer ? this.layerFiles(this.layer.key) : [])
    for (const name of this.cache.keys()) {
      if (this.cache.size <= MAX_CACHED) break
      if (name !== file && !keep.has(name)) this.cache.delete(name)
    }
    return p
  }

  private layerFiles(key: string): string[] {
    const s = this.config.scenes[key]
    return s ? [...s.beds, ...(s.accents ?? [])].map(l => l.file) : []
  }

  private startLayer(key: string, scene: AmbienceScene, buffers: AudioBuffer[]): void {
    const ctx = this.ctx
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(this.out)
    const beds: BedLoop[] = scene.beds.map((l, i) => {
      const g = ctx.createGain()
      g.gain.value = l.gain
      g.connect(gain)
      const buffer = buffers[i]
      // Start somewhere inside the bed so a return visit does not replay the same first seconds.
      const offset = this.random() * Math.max(0, buffer.duration - 2 * this.fade(buffer))
      return { buffer, gain: g, next: -1, offset, voices: [] }
    })
    const accents = (scene.accents ?? []).map((l, i) => ({ buffer: buffers[scene.beds.length + i], gain: l.gain }))
    this.layer = { key, gain, beds, shots: [], accents, every: scene.accentEvery ?? this.config.accentEvery, nextAccent: -1, started: false }
    if (!this.timer) this.timer = globalThis.setInterval(() => this.tick(), TICK_MS)
    this.tick()
  }

  private fade(buffer: AudioBuffer): number {
    return Math.min(this.config.loopFade, buffer.duration / 4)
  }

  /** Schedules whatever falls inside the lookahead window. Does nothing while the context is not running. */
  private tick(): void {
    const layer = this.layer
    if (!layer || this.ctx.state !== 'running') return
    try {
      this.schedule(layer)
    } catch (err) {
      // A browser that rejects an automation call must not throw every tick: drop this scene's sound once.
      console.warn('Ambience stopped for', layer.key, err)
      this.layer = null
      this.killLayer(layer)
    }
  }

  private schedule(layer: Layer): void {
    const now = this.ctx.currentTime
    // Fresh starts sit just ahead of the clock so no automation event is ever in the past.
    const soon = now + START_AHEAD
    if (!layer.started) {
      layer.started = true
      const p = layer.gain.gain
      p.setValueAtTime(0, now)
      p.linearRampToValueAtTime(1, now + this.config.crossfade)
      for (const bed of layer.beds) bed.next = soon
      layer.nextAccent = soon + this.interval(layer.every)
    }
    for (const bed of layer.beds) {
      if (bed.buffer.duration < 0.5) continue
      // A throttled timer can fall behind; restart the loop from now rather than scheduling in the past.
      if (bed.next < now) bed.next = soon
      while (bed.next < now + LOOKAHEAD) this.scheduleCopy(bed)
    }
    if (layer.accents.length) {
      if (layer.nextAccent < now) layer.nextAccent = soon
      while (layer.nextAccent < now + LOOKAHEAD) {
        this.playAccent(layer, layer.nextAccent)
        layer.nextAccent += this.interval(layer.every)
      }
    }
  }

  private interval([min, max]: [number, number]): number {
    return min + this.random() * Math.max(0, max - min)
  }

  private scheduleCopy(bed: BedLoop): void {
    const ctx = this.ctx
    const f = this.fade(bed.buffer)
    const start = bed.next
    const offset = bed.offset
    const length = bed.buffer.duration - offset
    const src = ctx.createBufferSource()
    src.buffer = bed.buffer
    const v = ctx.createGain()
    src.connect(v).connect(bed.gain)
    // The first copy fades in under the scene fade; every later copy crossfades with the one before it.
    // (fadeIn starts at 0 and the source is silent before `start`, so no setValueAtTime is needed here.)
    v.gain.setValueCurveAtTime(fadeIn, start, f)
    v.gain.setValueCurveAtTime(fadeOut, start + length - f, f)
    src.start(start, offset, length)
    src.onended = () => {
      v.disconnect()
      bed.voices = bed.voices.filter(s => s !== src)
    }
    bed.voices.push(src)
    bed.offset = 0
    bed.next = start + length - f
  }

  private playAccent(layer: Layer, when: number): void {
    const ctx = this.ctx
    const pick = layer.accents[Math.floor(this.random() * layer.accents.length) % layer.accents.length]
    const src = ctx.createBufferSource()
    src.buffer = pick.buffer
    const g = ctx.createGain()
    const j = this.config.accentGainJitter
    g.gain.value = pick.gain * (1 - j + 2 * j * this.random())
    let tail: AudioNode = g
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner()
      pan.pan.value = (this.random() * 2 - 1) * this.config.accentPan
      g.connect(pan)
      tail = pan
    }
    tail.connect(layer.gain)
    src.connect(g)
    src.start(when)
    src.onended = () => {
      g.disconnect()
      tail.disconnect()
      layer.shots = layer.shots.filter(s => s !== src)
    }
    layer.shots.push(src)
  }

  private fadeOutLayer(): void {
    const layer = this.layer
    this.layer = null
    if (!layer) return
    if (!layer.started || this.ctx.state !== 'running') { this.killLayer(layer); return }
    const now = this.ctx.currentTime
    const p = layer.gain.gain
    p.cancelScheduledValues(now)
    p.setValueAtTime(p.value, now)
    p.linearRampToValueAtTime(0, now + this.config.crossfade)
    globalThis.setTimeout(() => this.killLayer(layer), this.config.crossfade * 1000 + 150)
  }

  private killLayer(layer: Layer): void {
    for (const src of [...layer.beds.flatMap(b => b.voices), ...layer.shots]) {
      try { src.stop() } catch { /* never started or already stopped */ }
    }
    for (const bed of layer.beds) bed.voices = []
    layer.shots = []
    layer.gain.disconnect()
  }
}
