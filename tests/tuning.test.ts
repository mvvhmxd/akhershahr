import { beforeEach, describe, expect, it, vi } from 'vitest'

async function fresh() {
  vi.resetModules()
  const [{ tuning }, { CONFIG, DEFAULT_CONFIG }] = await Promise.all([import('../src/game/tuning'), import('../src/game/config')])
  return { tuning, CONFIG, DEFAULT_CONFIG }
}

describe('Tweak parameter manager', () => {
  beforeEach(() => vi.resetModules())

  it('exposes valid controls whose defaults match the source config', async () => {
    const { tuning, DEFAULT_CONFIG } = await fresh()
    expect(tuning.controls.length).toBeGreaterThanOrEqual(5)
    for (const c of tuning.controls) {
      expect(c.default).toBeGreaterThanOrEqual(c.min)
      expect(c.default).toBeLessThanOrEqual(c.max)
      const [section, key] = c.id.split('.') as [keyof typeof DEFAULT_CONFIG, string]
      expect((DEFAULT_CONFIG[section] as Record<string, number>)[key]).toBe(c.default)
    }
  })

  it('applies cosmetic values live and keeps month values pending until a new month', async () => {
    const { tuning, CONFIG } = await fresh()
    tuning.apply({ 'scene.fov': 50, 'run.salary': 9000 })
    expect(CONFIG.scene.fov).toBe(50)
    expect(CONFIG.run.salary).not.toBe(9000)
    expect(tuning.read().requested['run.salary']).toBe(9000)
    expect(tuning.unranked).toBe(false)
    tuning.activate('run')
    expect(CONFIG.run.salary).toBe(9000)
    expect(tuning.unranked).toBe(true)
  })

  it('rejects invalid patches without changing anything', async () => {
    const { tuning, CONFIG } = await fresh()
    const before = JSON.stringify(CONFIG)
    expect(() => tuning.apply({ 'scene.fov': 500 })).toThrow()
    expect(() => tuning.apply({ 'nope.x': 1 })).toThrow()
    expect(() => tuning.apply({ 'scene.fov': 40, 'run.salary': 5050 })).toThrow()
    expect(() => tuning.apply([1])).toThrow()
    expect(JSON.stringify(CONFIG)).toBe(before)
  })

  it('a clean new month clears the tuned flag', async () => {
    const { tuning, DEFAULT_CONFIG } = await fresh()
    tuning.apply({ 'run.shockRate': 1.5 })
    tuning.activate('run')
    expect(tuning.unranked).toBe(true)
    tuning.apply({ 'run.shockRate': DEFAULT_CONFIG.run.shockRate })
    tuning.activate('run')
    expect(tuning.unranked).toBe(false)
  })
})
