import { content } from './content'
import { hasCard } from './sim/engine'
import { migrateRun } from './sim/profile'
import type { Lang, RunState } from './sim/types'

/** Everything kept between visits: settings, the month in progress, and a little history. */
export type Saved = { v: 1; lang: Lang; muted: boolean; run: RunState | null; best: number | null; played: number }

export const SAVE_KEY = 'akhershahr.save.v1'

export function defaultSave(lang: Lang = 'ar'): Saved {
  return { v: 1, lang, muted: false, run: null, best: null, played: 0 }
}

/** A saved run is only resumed if it still matches the current content tables. */
export function validRun(r: unknown): r is RunState {
  if (!r || typeof r !== 'object') return false
  const s = r as RunState
  if (s.v !== 1 || typeof s.seed !== 'number' || typeof s.day !== 'number' || typeof s.money !== 'number') return false
  if (!['morning', 'cards', 'evening', 'ended'].includes(s.phase)) return false
  if (!s.stats || !s.debts || !s.plans || !Array.isArray(s.queue) || !Array.isArray(s.flags)) return false
  if (s.current && !hasCard(content, s.current)) return false
  if (s.queue.some(id => !hasCard(content, id))) return false
  if (s.scheduled?.some(x => !hasCard(content, x.card))) return false
  if (s.pending && !hasCard(content, s.pending.card)) return false
  return true
}

export function loadSave(): Saved {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return defaultSave()
    const d = JSON.parse(raw) as Partial<Saved>
    const base = defaultSave(d.lang === 'en' ? 'en' : 'ar')
    return {
      ...base,
      muted: d.muted === true,
      run: validRun(d.run) ? migrateRun(d.run, content.config.adapt.enabled) : null,
      best: typeof d.best === 'number' ? d.best : null,
      played: typeof d.played === 'number' ? d.played : 0,
    }
  } catch {
    return defaultSave()
  }
}

export function writeSave(s: Saved): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s))
  } catch {
    // Private mode or full storage: the run continues in memory.
  }
}
