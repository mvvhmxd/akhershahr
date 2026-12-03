import contentConfig from '../content/config.json'

/**
 * Live-tunable values. Scene and UI values are cosmetic; `run` values feed the month simulation
 * when a new month starts (their source defaults live in `src/content/config.json`).
 */
export const DEFAULT_CONFIG = {
  scene: {
    /** Vertical field of view of the apartment camera, in degrees. */
    fov: 38,
    /** How much the camera drifts while idle (0 = still). */
    sway: 0.5,
    exposure: 1.05,
  },
  ui: {
    /** Seconds the money counter takes to roll to a new value. */
    moneyTick: 0.9,
    /** 1 = family lines may be written live by the AI (with a scripted fallback); 0 = scripted only. */
    aiLines: 1,
    /** 1 = cards about the commute, food or health move the view into their situation scene (story 005); 0 = apartment only. */
    scenes: contentConfig.situations.enabled ? 1 : 0,
  },
  run: {
    salary: contentConfig.salary.value,
    shockRate: contentConfig.rules.shockRate,
    orderChance: contentConfig.rules.orderChance,
    /** 1 = the month reads the player and adapts from week 2; 0 = off. */
    adapt: contentConfig.adapt.enabled ? 1 : 0,
  },
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends number ? number : T[K] extends object ? Mutable<T[K]> : T[K] }
// Gameplay reads active values here. Source defaults stay immutable for Tweak Reset and Save.
export const CONFIG: Mutable<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
