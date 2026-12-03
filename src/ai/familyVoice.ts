import { content } from '../content'
import contentConfig from '../content/config.json'
import fallbacks from '../content/fallbackLines.json'
import { CONFIG } from '../game/config'
import type { Lang, StatKey } from '../sim/types'
import { STATS } from '../sim/types'
import { fill, money, t } from '../ui/strings'

/**
 * The family's live voice (story 004). Every line is flavour: it goes through the server proxy
 * (`POST /api/ai/line`, the AI key never reaches the browser), is shown as text only, and is never
 * stored in RunState or read by the sim. Any failure resolves to the scripted fallback.
 */
export type LineKind = 'reaction' | 'evening' | 'ticker' | 'moment' | 'letter'
export type LineContext = {
  day?: number; speaker?: string; choiceTitle?: string; choiceLabel?: string
  shocks?: string[]; events?: string[]; money?: number; debt?: number
  stats?: Record<StatKey, number>; ending?: string; style?: string; hard?: boolean
}
export type Line = { text: string; source: 'ai' | 'script' }

const AI = contentConfig.ai
const clip = (s: string, n = 200) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

/** Trims every string to 200 chars and every array to 6 items, so the server never answers 400 for size. */
export function sanitizeContext(ctx: LineContext): LineContext {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(ctx)) {
    if (typeof v === 'string') out[k] = clip(v)
    else if (Array.isArray(v)) out[k] = v.slice(0, 6).map(x => clip(String(x)))
    else if (typeof v === 'number') { if (Number.isFinite(v)) out[k] = v }
    else if (v && typeof v === 'object') out[k] = Object.fromEntries(Object.entries(v).filter(([, n]) => Number.isFinite(n as number)))
    else if (typeof v === 'boolean') out[k] = v
  }
  return out as LineContext
}

const STATUS_RECHECK_MS = 30_000
let statusKnown: boolean | null = null
let statusInflight: Promise<boolean> | null = null
let statusFailedAt = -Infinity
/**
 * Whether the server has AI lines on. Only a 200 answer (true or false) is cached for the page; an error or timeout is
 * not, and the next call re-checks, at most once per 30 s so a down server causes no network noise. Never rejects.
 */
export function aiStatus(): Promise<boolean> {
  if (statusKnown !== null) return Promise.resolve(statusKnown)
  if (statusInflight) return statusInflight
  if (Date.now() - statusFailedAt < STATUS_RECHECK_MS) return Promise.resolve(false)
  const p = (async (): Promise<boolean> => {
    const c = new AbortController()
    const timer = setTimeout(() => c.abort(), AI.timeoutMs)
    try {
      const r = await fetch('/api/ai/status', { signal: c.signal })
      const j = r.ok ? await r.json() : null
      if (typeof j?.enabled !== 'boolean') { statusFailedAt = Date.now(); return false }
      const on: boolean = j.enabled
      statusKnown = on
      return on
    } catch { statusFailedAt = Date.now(); return false } finally { clearTimeout(timer); statusInflight = null }
  })()
  statusInflight = p
  return p
}

/** Local switches: config.json `ai.enabled`, the `?ai=off` address, and the Tweak control `ui.aiLines`. */
export function aiWanted(): boolean {
  if (!AI.enabled || CONFIG.ui.aiLines < 0.5) return false
  return new URLSearchParams(location.search).get('ai') !== 'off'
}

/**
 * One family line. Resolves to the live AI text when the server answers in time, otherwise to
 * `fallbackText` (source 'script'). Never throws; callers show the fallback first and swap.
 */
export async function getLine(kind: LineKind, ctx: LineContext, lang: Lang, fallbackText: string): Promise<Line> {
  const fallback: Line = { text: fallbackText, source: 'script' }
  if (!aiWanted()) return fallback
  // One 3 s deadline for the whole call: the status check (started no later than this deadline) plus the line request.
  const c = new AbortController()
  const timer = setTimeout(() => c.abort(), AI.timeoutMs)
  try {
    if (!(await aiStatus()) || c.signal.aborted) return fallback
    try {
      const r = await fetch('/api/ai/line', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: c.signal,
        body: JSON.stringify({ kind, lang, context: sanitizeContext(ctx) }),
      })
      if (!r.ok) return fallback
      const j = await r.json()
      const text = typeof j?.text === 'string' ? j.text.trim() : ''
      if (j?.source !== 'ai' || !text || text.length > AI.maxLen[kind]) return fallback
      return { text, source: 'ai' }
    } finally { /* deadline timer cleared below */ }
  } catch {
    return fallback
  } finally { clearTimeout(timer) }
}

/** Is this choice "hard"? It cost at least `minSpend` or dropped a family stat by `minStatDrop`. Rule in config.json `ai.hard`. */
export function isHardChoice(spent: number, deltas: Record<StatKey, number>): boolean {
  return spent >= AI.hard.minSpend || STATS.some(s => deltas[s] <= -AI.hard.minStatDrop)
}

/** Reactions allowed per day (config.json `ai.hard.perDay`). */
export const REACTIONS_PER_DAY = AI.hard.perDay

type Pool = { ar: string[]; en: string[] }
const pick = (pool: Pool, lang: Lang, day: number) => pool[lang][Math.abs(day) % pool[lang].length]
const EVENING_SPEAKERS = ['hanan', 'mahmoud', 'youssef', 'teta', 'mariam'] as const

/** Who speaks in the evening of `day`: a fixed rotation, so a replay reads the same. */
export function eveningSpeaker(day: number): string { return EVENING_SPEAKERS[Math.abs(day) % EVENING_SPEAKERS.length] }

/** Scripted reaction: a pool by hard-choice type (medicine, school, food, else generic), picked by day. */
export function fallbackReaction(ctx: LineContext, lang: Lang): string {
  const hay = `${ctx.choiceTitle ?? ''} ${ctx.choiceLabel ?? ''}`.toLowerCase()
  const type = (['medicine', 'school', 'food'] as const).find(k => new RegExp(AI.keywords[k], 'i').test(hay)) ?? 'generic'
  return pick((fallbacks.reaction as Record<string, Pool>)[type], lang, ctx.day ?? 0)
}

/** Scripted evening line for the speaker, picked by day. */
export function fallbackEvening(ctx: LineContext, lang: Lang): string {
  const pools = fallbacks.evening as Record<string, Pool>
  return pick(pools[ctx.speaker ?? ''] ?? pools.hanan, lang, ctx.day ?? 0)
}

/** Templated letter from the final numbers (`ctx.money` is the month's net): net, debt, stats kept or at zero, style, ending tone. */
export function fallbackLetter(ctx: LineContext, lang: Lang, zeroed: StatKey[]): string {
  const L = fallbacks.letter
  const tone = (content.endings.find(e => e.id === ctx.ending)?.tone ?? 'mixed') as 'good' | 'mixed' | 'hard'
  const list = (keys: StatKey[]) => keys.map(k => t(k, lang)).join(lang === 'ar' ? ' و' : ', ')
  const kept = STATS.filter(k => (ctx.stats?.[k] ?? 0) >= 50 && !zeroed.includes(k))
  const parts = [fill(L.open[tone][lang], lang, { net: money(ctx.money ?? 0, lang, true) })]
  if ((ctx.debt ?? 0) > 0) parts.push(fill(L.debt[lang], lang, { debt: money(ctx.debt!, lang) }))
  if (kept.length) parts.push(fill(L.saved[lang], lang, { stats: list(kept) }))
  if (zeroed.length) parts.push(fill(L.hit[lang], lang, { stats: list(zeroed) }))
  const style = (L.style as Record<string, { ar: string; en: string }>)[ctx.style ?? '']
  if (style) parts.push(style[lang])
  parts.push(L.close[lang])
  return parts.join(' ')
}
