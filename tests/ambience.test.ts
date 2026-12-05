import { afterEach, describe, expect, it } from 'vitest'
import table from '../src/content/ambience.json'
import { Ambience, ambienceFiles, ambienceKey, parseAmbienceConfig, type AmbienceConfig } from '../src/engine/ambience'

// The scene ids the situation scenes use now or are planned to (story 005 and the scene expansion).
const SCENE_IDS = ['microbus', 'market', 'clinic', 'school', 'bills', 'office', 'ahwa', 'clothes', 'stairwell', 'kiosk',
  'wedding', 'bread_line', 'gas_cart', 'repair_shop', 'street_football', 'nile_felucca']
const BED_SECONDS = 40

/** A fake audio graph that records what was scheduled, so the player runs without Web Audio. */
function fakeContext() {
  const starts: { file: string; when: number; offset: number; length: number }[] = []
  const param = () => ({
    value: 0,
    setValueAtTime(v: number) { this.value = v; return this },
    linearRampToValueAtTime(v: number) { this.value = v; return this },
    setValueCurveAtTime() { return this },
    cancelScheduledValues() { return this },
  })
  const node = () => ({ connect(n: unknown) { return n }, disconnect() {} })
  const ctx = {
    currentTime: 0,
    state: 'running' as AudioContextState,
    listeners: [] as (() => void)[],
    addEventListener(_type: string, fn: () => void) { this.listeners.push(fn) },
    createGain() { return { ...node(), gain: param() } },
    createBufferSource() {
      interface FakeSource { buffer: null | { duration: number; name: string }; onended: null; start(when: number, offset?: number, length?: number): void; stop(): void; connect(n: unknown): unknown; disconnect(): void }
      const src: FakeSource = {
        ...node(),
        buffer: null as null | { duration: number; name: string },
        onended: null,
        start(when: number, offset = 0, length = src.buffer!.duration) { starts.push({ file: src.buffer!.name, when, offset, length }) },
        stop() {},
      }
      return src
    },
  }
  return { ctx, starts }
}

const loader = (url: string) => Promise.resolve({ duration: BED_SECONDS, name: url } as unknown as AudioBuffer)
const urls = (config: AmbienceConfig) => Object.fromEntries(ambienceFiles(config).map(f => [f, f]))
const flush = () => new Promise(resolve => setTimeout(resolve, 0))
const players: Ambience[] = []
const make = (config: AmbienceConfig) => {
  const { ctx, starts } = fakeContext()
  const amb = new Ambience(ctx as unknown as AudioContext, {} as AudioNode, config, urls(config), loader, () => 0)
  players.push(amb)
  return { ctx, starts, amb }
}
afterEach(() => { while (players.length) players.pop()!.dispose() })

describe('ambience table', () => {
  const config = parseAmbienceConfig(table)

  it('gives every situation scene id its own entry', () => {
    for (const id of SCENE_IDS) expect(config.scenes[id], id).toBeDefined()
  })

  it('falls back to the home bed for null and unknown scene ids', () => {
    expect(ambienceKey(config, null)).toBe(config.home)
    expect(ambienceKey(config, 'no_such_scene')).toBe(config.home)
    expect(ambienceKey(config, 'market')).toBe('market')
  })

  it('rejects a malformed table', () => {
    expect(() => parseAmbienceConfig({ ...config, accentEvery: [20, 7] })).toThrow()
    expect(() => parseAmbienceConfig({ ...config, home: 'nowhere' })).toThrow()
  })
})

describe('ambience player', () => {
  const config = parseAmbienceConfig(table)

  it('overlaps loop copies by loopFade so the seam crossfades', async () => {
    const { starts, amb } = make({ ...config, scenes: { home: { beds: [{ file: 'home', gain: 1 }] } } })
    amb.setScene(null)
    await flush()
    expect(amb.playing).toBe('home')
    expect(starts.length).toBeGreaterThan(0)
    const first = starts[0]
    // The next copy is scheduled once it falls inside the lookahead: move time near the seam and tick via statechange.
    const { ctx } = { ctx: (amb as unknown as { ctx: { currentTime: number; listeners: (() => void)[] } }).ctx }
    ctx.currentTime = first.length - config.loopFade - 1
    ctx.listeners.forEach(fn => fn())
    expect(starts.length).toBe(2)
    expect(starts[1].when).toBeCloseTo(first.when + first.length - config.loopFade)
    expect(starts[1].offset).toBe(0)
  })

  it('schedules nothing until the context runs, then starts', async () => {
    const { ctx, starts, amb } = make(config)
    ctx.state = 'suspended'
    amb.setScene('market')
    await flush()
    expect(starts.length).toBe(0)
    expect(amb.playing).toBeNull()
    ctx.state = 'running'
    ctx.listeners.forEach(fn => fn())
    expect(amb.playing).toBe('market')
    expect(starts.map(s => s.file)).toContain('market')
  })

  it('ignores a repeated scene and drops a scene superseded while loading', async () => {
    const { starts, amb } = make(config)
    amb.setScene('market')
    amb.setScene('ahwa')
    await flush()
    expect(amb.scene).toBe('ahwa')
    expect(amb.playing).toBe('ahwa')
    expect(starts.some(s => s.file === 'market')).toBe(false)
    const before = starts.length
    amb.setScene('ahwa')
    await flush()
    expect(starts.length).toBe(before)
  })
})
