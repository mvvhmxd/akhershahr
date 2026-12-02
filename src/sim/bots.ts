import {
  choose, createRun, currentView, endDay, nextDay, random, startCards, cardById,
} from './engine'
import { takesDebt } from './profile'
import { STATS, type CardView, type Content, type Effects, type Option, type RunState, type StatKey } from './types'

/**
 * Headless players used by the salary tuning script and the balance tests.
 * - careful: the cheapest option that keeps every stat comfortably above zero
 * - typical: weighted random, leaning toward the middle option
 * - comfortable: the option that is best for the family, money second
 * - borrower: like comfortable, but takes any installment or debt option offered and prefers choices that need a loan
 * The salary tuning (`BOTS`) uses the first three; the style model also trains on `borrower` (`STYLE_BOTS`).
 */
export type BotName = 'careful' | 'typical' | 'comfortable' | 'borrower'
export const BOTS: BotName[] = ['careful', 'typical', 'comfortable']
export const STYLE_BOTS: BotName[] = ['careful', 'typical', 'comfortable', 'borrower']

function planImpact(content: Content, s: RunState, e: Effects | undefined, st: StatKey, days: number): number {
  let v = 0
  for (const [k, val] of Object.entries(e?.plan ?? {})) {
    // Tutoring is chosen once for the month; commute and food are re-decided weekly.
    const span = k === 'tutoring' ? content.config.month.days - s.day + 1 : days
    v += (content.config.plans[k as keyof typeof content.config.plans]?.[val]?.[st] ?? 0) * span
  }
  return v
}

/** Expected stat change of an option, including standing plans and random outcomes. */
export function expectedDeltas(content: Content, s: RunState, o: Option, withPlans = true): Record<StatKey, number> {
  const days = Math.max(1, Math.min(7, content.config.month.days - s.day + 1))
  const d = {} as Record<StatKey, number>
  for (const st of STATS) {
    d[st] = (o.effects?.[st] ?? 0) + (withPlans ? planImpact(content, s, o.effects, st, days) : 0)
    for (const out of o.outcomes ?? []) d[st] += out.chance * (out.effects?.[st] ?? 0)
    if (o.effects?.setStat?.[st] !== undefined) d[st] += (o.effects.setStat[st] as number) - s.stats[st]
  }
  // Deferred penalties the bots know about from playing before.
  if (o.effects?.schedule?.some(x => x.card === 'S08')) d.health -= 4
  if (o.effects?.schedule?.some(x => x.card === 'D22W')) d.health -= 2
  return d
}

function expectedMoney(content: Content, s: RunState, o: Option, cost: number): number {
  const days = Math.max(1, Math.min(7, content.config.month.days - s.day + 1))
  let m = -cost + (o.effects?.income ?? 0)
  for (const out of o.outcomes ?? []) m += out.chance * (out.effects?.income ?? 0)
  if (o.effects?.deduction) m -= o.effects.deduction === 'day' ? content.config.dayPay.value : o.effects.deduction
  for (const out of o.outcomes ?? []) if (out.effects?.deduction) m -= out.chance * content.config.dayPay.value
  if (o.effects?.debt) m -= Object.values(o.effects.debt).reduce((n, v) => n + (v ?? 0), 0)
  const commute = o.effects?.plan?.commute
  if (commute) {
    const p = content.config.plans.commute[commute]?.price
    if (p) m -= content.config.prices[p].value * s.mult.transport * days * (5 / 7)
  }
  return m
}

/** Daily stat drift under a set of standing plans. */
function trendWith(content: Content, plans: RunState['plans']): Record<StatKey, number> {
  const c = content.config
  const out = {} as Record<StatKey, number>
  for (const st of STATS) {
    out[st] = c.rules.drift[st] + (c.plans.food[plans.food]?.[st] ?? 0) + (c.plans.tutoring[plans.tutoring]?.[st] ?? 0) +
      (c.plans.commute[plans.commute]?.[st] ?? 0) * (22 / 30)
  }
  return out
}

/** Careful: the cheapest option whose projected day-30 stats stay above the safety line. */
const CAREFUL_LINE = 30
const CAREFUL_PENALTY = 200
function carefulScore(content: Content, s: RunState, o: Option, cost: number, needsBorrow: boolean): number {
  const remaining = content.config.month.days - s.day
  const plans = { ...s.plans, ...(o.effects?.plan ?? {}) }
  const trend = trendWith(content, plans)
  const d = expectedDeltas(content, s, o, false)
  let score = expectedMoney(content, s, o, cost) - (needsBorrow ? 400 : 0)
  for (const st of STATS) {
    const now = s.stats[st] + d[st]
    const projected = now + trend[st] * remaining
    score -= Math.max(0, CAREFUL_LINE - projected) * CAREFUL_PENALTY
    if (now < 20) score -= (20 - now) * CAREFUL_PENALTY
  }
  return score
}

function statWeight(bot: BotName, value: number): number {
  if (bot === 'comfortable' || bot === 'borrower') return 30
  if (value < 22) return 60
  if (value < 35) return 14
  if (value < 50) return 3
  return 0.8
}

function pickBorrow(bot: BotName, s: RunState, view: CardView): string {
  const ids = view.options.map(o => o.id).filter(id => id !== 'back')
  const order = bot === 'comfortable' || bot === 'borrower' ? ['brother', 'grocer', 'ring'] : bot === 'careful' ? ['grocer', 'brother', 'ring'] : null
  if (order) return order.find(id => ids.includes(id)) ?? ids[0] ?? 'back'
  // A person facing the ring as the only source usually goes back and picks something cheaper.
  if (ids.length === 1 && ids[0] === 'ring' && view.options.some(o => o.id === 'back') && random(s) < 0.75) return 'back'
  const weight: Record<string, number> = { grocer: 0.5, brother: 0.4, ring: 0.1 }
  let r = random(s) * ids.reduce((n, id) => n + (weight[id] ?? 0.1), 0)
  for (const id of ids) {
    r -= weight[id] ?? 0.1
    if (r < 0) return id
  }
  return ids[ids.length - 1] ?? 'back'
}

export function pick(bot: BotName, content: Content, s: RunState, view: CardView): string {
  if (view.kind === 'borrow') return pickBorrow(bot, s, view)
  const card = cardById(content, view.id)
  const choices = view.options.filter(o => o.affordable)
  if (choices.length === 1) return choices[0].id
  if (bot === 'typical') {
    const weights = choices.map((_, i) => (choices.length === 3 ? [0.3, 0.45, 0.25][i] : choices.length === 2 ? 0.5 : 1 / choices.length))
    let r = random(s) * weights.reduce((a, b) => a + b, 0)
    for (let i = 0; i < choices.length; i += 1) {
      r -= weights[i]
      if (r < 0) return choices[i].id
    }
    return choices[choices.length - 1].id
  }
  if (bot === 'borrower') {
    const debt = choices.find(v => takesDebt(content, card.id, card.options.find(x => x.id === v.id)!))
    if (debt) return debt.id
  }
  let best = choices[0].id
  let bestScore = -Infinity
  for (const v of choices) {
    const o = card.options.find(x => x.id === v.id)
    if (!o) continue
    if (bot === 'careful') {
      const score = carefulScore(content, s, o, v.cost, v.needsBorrow)
      if (score > bestScore) { bestScore = score; best = v.id }
      continue
    }
    const d = expectedDeltas(content, s, o)
    let score = expectedMoney(content, s, o, v.cost) * (bot === 'comfortable' ? 0.35 : bot === 'borrower' ? 0.15 : 1)
    if (v.needsBorrow) score += bot === 'borrower' ? 250 : -150
    for (const st of STATS) score += d[st] * statWeight(bot, s.stats[st] + Math.min(0, d[st]))
    if (score > bestScore) { bestScore = score; best = v.id }
  }
  return best
}

/** Plays one full month with a bot and returns the final state. */
export function playRun(content: Content, seed: number, bot: BotName): RunState {
  const s = createRun(content, seed)
  let guard = 0
  while (s.phase !== 'ended') {
    if ((guard += 1) > 5000) throw new Error(`Run ${seed}/${bot} did not finish`)
    if (s.phase === 'morning') startCards(content, s)
    else if (s.phase === 'cards') {
      if (s.current) {
        const view = currentView(content, s)
        if (!view) throw new Error('No view for current card')
        choose(content, s, pick(bot, content, s, view))
      } else endDay(content, s)
    } else if (s.phase === 'evening') nextDay(content, s)
  }
  return s
}
