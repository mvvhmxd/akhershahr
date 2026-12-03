import { CONFIG, DEFAULT_CONFIG } from './config'

/**
 * The game's single Tweak parameter manager. The dev-only adapter in `scripts/manus-tuning`
 * reads and applies through this object; nothing else stores parameter copies.
 * Scene and UI controls apply live. Month controls wait for the next month (`activate('run')`).
 */
type Mode = 'LIVE' | 'NEXT_RUN'
type Boundary = 'run'
type Control = { id: string; type: 'number'; category: string; label: string; description: string; unit: string;
  default: number; min: number; max: number; step: number; applyMode: Mode; integrity: 'COSMETIC' | 'GAMEPLAY' }
type Binding = { control: Control; boundary?: Boundary; read(): number; write(value: number): void }
const bindings: Binding[] = []

function number<S extends keyof typeof CONFIG>(section: S, key: keyof typeof CONFIG[S] & string,
  label: string, description: string, min: number, max: number, step: number, unit: string, boundary?: Boundary): void {
  const values = CONFIG[section] as Record<string, number>
  const defaults = DEFAULT_CONFIG[section] as Record<string, number>
  bindings.push({ control: Object.freeze({ id: `${section}.${key}`, type: 'number',
    category: section === 'scene' ? 'Apartment' : section === 'ui' ? 'Interface' : 'Month',
    label, description: `${description} ${boundary === 'run' ? 'Applies when a new month starts.' : 'Updates this preview immediately.'}`,
    unit, default: defaults[key], min, max, step,
    applyMode: boundary === 'run' ? 'NEXT_RUN' : 'LIVE',
    integrity: section === 'run' ? 'GAMEPLAY' : 'COSMETIC' }), boundary,
    read: () => values[key], write: value => { values[key] = value } })
}

number('scene', 'fov', 'Camera field of view', 'How wide the apartment camera sees.', 24, 70, 1, '°')
number('scene', 'sway', 'Camera drift', 'Gentle idle movement of the apartment camera.', 0, 2, 0.1, '')
number('scene', 'exposure', 'Scene brightness', 'Overall exposure of the 3D apartment.', 0.5, 2, 0.05, '')
number('ui', 'moneyTick', 'Money counter speed', 'Seconds the balance takes to roll to a new value.', 0.1, 3, 0.1, 's')
number('ui', 'aiLines', 'AI family lines', '1 lets the family talk back with live AI lines; 0 shows only the scripted lines. Never changes the month.', 0, 1, 1, '')
number('ui', 'scenes', 'Situation scenes', '1 moves the view to the microbus, market or clinic for matching cards; 0 keeps the apartment. Never changes the month.', 0, 1, 1, '')
number('run', 'salary', "Mahmoud's salary", 'Monthly salary paid on day 1.', 5000, 15000, 100, 'EGP', 'run')
number('run', 'shockRate', 'Shock frequency', 'Multiplier on the chance of random shock events.', 0, 2, 0.05, '×', 'run')
number('run', 'orderChance', "Hanan's order chance", 'Daily chance of a home-cooking order.', 0, 0.5, 0.01, '', 'run')

number('run', 'adapt', 'Month reads the player', '1 lets the month adapt its shocks to your style from week 2; 0 turns it off (an unranked month).', 0, 1, 1, '', 'run')

const byId = new Map(bindings.map(binding => [binding.control.id, binding]))
let requested = Object.fromEntries(bindings.map(({ control }) => [control.id, control.default]))
let unranked = false
const gameplayModified = () => bindings.some(binding => binding.control.integrity === 'GAMEPLAY' && binding.read() !== binding.control.default)

export const tuning = {
  /** True when the current month uses tuned gameplay values; reset only by a clean new month. */
  get unranked(): boolean { return unranked },
  controls: Object.freeze(bindings.map(binding => binding.control)),
  read() {
    return { requested: { ...requested }, active: Object.fromEntries(bindings.map(binding => [binding.control.id, binding.read()])) }
  },
  apply(patch: unknown): void {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid patch')
    const entries = Object.entries(patch)
    if (entries.length > bindings.length) throw new Error('Invalid patch')
    for (const [id, value] of entries) {
      const control = byId.get(id)?.control
      if (!control || typeof value !== 'number' || !Number.isFinite(value) || value < control.min || value > control.max) throw new Error('Invalid value')
      const steps = (value - control.min) / control.step
      if (value !== control.default && Math.abs(steps - Math.round(steps)) > 1e-7) throw new Error('Invalid increment')
    }
    // Validated as a whole above; commit synchronously before the next frame.
    requested = { ...requested, ...patch } as Record<string, number>
    for (const [id, value] of entries) {
      const binding = byId.get(id)!
      if (binding.control.applyMode === 'LIVE') binding.write(value as number)
    }
    unranked ||= gameplayModified()
  },
  activate(boundary: Boundary): void {
    for (const binding of bindings) if (binding.boundary === boundary) binding.write(requested[binding.control.id])
    unranked = boundary === 'run' ? gameplayModified() : unranked || gameplayModified()
  },
}
