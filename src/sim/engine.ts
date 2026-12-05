import { cardFactor, emptyProfile, recordBorrow, recordChoice, resolveWeekStyle } from './profile'
import {
  CATEGORIES, STATS,
  type Card, type CardView, type Content, type Cond, type CostSpec, type DayResult, type DebtSource, type Effects,
  type LedgerLine, type Member, type Option, type OptionView, type PriceCategory, type RunState, type StatKey, type Text,
} from './types'

/**
 * Pure month simulation. Every function takes the content tables and mutates a JSON-serializable
 * RunState; all randomness comes from the seeded generator stored in the state, so the same seed
 * plus the same choices always replays the same month.
 */

export const BORROW_CARD = 'D35'
const ZERO_CARD: Record<StatKey, string> = { health: 'Z_HEALTH', morale: 'Z_MORALE', education: 'Z_EDU' }

// ─── random ────────────────────────────────────────────────────────────────
export function random(s: RunState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const randInt = (s: RunState, a: number, b: number) => a + Math.floor(random(s) * (b - a + 1))
function pickWeighted<T>(s: RunState, items: T[], weight: (t: T) => number): T | undefined {
  const total = items.reduce((n, t) => n + Math.max(0, weight(t)), 0)
  if (total <= 0) return undefined
  let r = random(s) * total
  for (const t of items) {
    r -= Math.max(0, weight(t))
    if (r < 0) return t
  }
  return items[items.length - 1]
}
export function normalizeSeed(raw: unknown): number | null {
  const n = typeof raw === 'string' ? Number.parseInt(raw, 10) : typeof raw === 'number' ? raw : NaN
  if (!Number.isFinite(n) || n < 1 || n > 999_999) return null
  return Math.floor(n)
}

// ─── lookup ────────────────────────────────────────────────────────────────
const indexCache = new WeakMap<Content, Map<string, Card>>()
export function cardById(content: Content, id: string): Card {
  let index = indexCache.get(content)
  if (!index) {
    index = new Map([...content.decisions, ...content.events].map(c => [c.id, c]))
    indexCache.set(content, index)
  }
  const card = index.get(id)
  if (!card) throw new Error(`Unknown card ${id}`)
  return card
}
export function hasCard(content: Content, id: string): boolean {
  try { cardById(content, id); return true } catch { return false }
}

// ─── calendar ──────────────────────────────────────────────────────────────
export function weekday(content: Content, day: number): number {
  const m = content.config.month
  return new Date(Date.UTC(m.year, m.month - 1, day)).getUTCDay()
}
export function isWorkday(content: Content, day: number): boolean {
  return content.config.month.workdays.includes(weekday(content, day))
}

// ─── money ─────────────────────────────────────────────────────────────────
export const roundPrice = (v: number) => (v < 50 ? Math.round(v) : Math.round(v / 5) * 5)
export function price(content: Content, s: RunState, key: string): number {
  const p = content.config.prices[key]
  if (!p) throw new Error(`Unknown price ${key}`)
  return roundPrice(p.value * s.mult[p.category])
}
export function resolveCost(content: Content, s: RunState, spec: CostSpec | undefined): number {
  if (spec === undefined) return 0
  if (typeof spec === 'number') return spec
  if (typeof spec === 'string') {
    if (spec.startsWith('debt:')) {
      const [, src, part] = spec.split(':') as [string, DebtSource, string?]
      const owed = s.debts[src] ?? 0
      return part === 'half' ? Math.round(owed / 2 / 50) * 50 : owed
    }
    return price(content, s, spec)
  }
  return roundPrice(price(content, s, spec.price) * (spec.mult ?? 1) + (spec.add ?? 0))
}
export const totalDebt = (s: RunState) => s.debts.brother + s.debts.grocer + s.debts.gameya
/** Month result: cash plus savings, minus debts, next month's deductions and any sold assets. */
export const net = (s: RunState) => s.money + s.savings - totalDebt(s) - s.deductions - (s.counters.assetSold ?? 0)

function brotherAvailable(s: RunState) { return s.debts.brother === 0 && !s.flags.includes('brotherUsed') }
function grocerRoom(content: Content, s: RunState) { return s.flags.includes('grocerStopped') ? 0 : Math.max(0, content.config.credit.grocerMax - s.debts.grocer) }
function ringAvailable(s: RunState) { return !s.flags.includes('ringSold') }
export function creditAvailable(content: Content, s: RunState): number {
  const c = content.config.credit
  return (brotherAvailable(s) ? c.brotherMax : 0) + grocerRoom(content, s) + (ringAvailable(s) ? c.ringValue : 0)
}

// ─── conditions ────────────────────────────────────────────────────────────
function statValue(content: Content, s: RunState, key: NonNullable<Cond['stat']>): number {
  switch (key) {
    case 'money': return s.money
    case 'debt': return totalDebt(s)
    case 'loans': return s.debts.brother + s.debts.grocer
    case 'net': return net(s)
    case 'day': return s.day
    case 'meter': return s.meter
    case 'gas': return s.gas
    case 'grocer': return s.debts.grocer
    case 'brother': return s.debts.brother
    default: return content.config && s.stats[key as StatKey] !== undefined ? s.stats[key as StatKey] : 0
  }
}
export function check(content: Content, s: RunState, c: Cond | undefined): boolean {
  if (!c) return true
  if (c.all && !c.all.every(x => check(content, s, x))) return false
  if (c.any && !c.any.some(x => check(content, s, x))) return false
  if (c.not && check(content, s, c.not)) return false
  if (c.flag && !s.flags.includes(c.flag)) return false
  if (c.notFlag && s.flags.includes(c.notFlag)) return false
  if (c.tag && !s.tags.includes(c.tag)) return false
  if (c.plan && c.is !== undefined) {
    const allowed = Array.isArray(c.is) ? c.is : [c.is]
    if (!allowed.includes(s.plans[c.plan])) return false
  }
  if (c.workday !== undefined && isWorkday(content, s.day) !== c.workday) return false
  if (c.weekday && !c.weekday.includes(weekday(content, s.day))) return false
  if (c.seen && !(c.seen in s.seen)) return false
  if (c.notSeen && c.notSeen in s.seen) return false
  if (c.stat !== undefined || c.counter !== undefined) {
    const v = c.stat !== undefined ? statValue(content, s, c.stat) : (s.counters[c.counter!] ?? 0)
    if (c.lt !== undefined && !(v < c.lt)) return false
    if (c.lte !== undefined && !(v <= c.lte)) return false
    if (c.gt !== undefined && !(v > c.gt)) return false
    if (c.gte !== undefined && !(v >= c.gte)) return false
  }
  return true
}

// ─── run lifecycle ─────────────────────────────────────────────────────────
export function createRun(content: Content, seed: number, unranked = false, adapt = content.config.adapt.enabled, roomRun = false): RunState {
  const c = content.config
  const s: RunState = {
    v: 1, seed, rng: (Math.imul(seed, 2654435761) ^ 0x9e3779b9) >>> 0, day: 0, phase: 'morning',
    money: 0, savings: 0, deductions: 0, debts: { brother: 0, grocer: 0, gameya: 0 },
    stats: { health: c.start.health, morale: c.start.morale, education: c.start.education },
    flags: [], counters: {}, plans: { ...c.defaults },
    mult: Object.fromEntries(CATEGORIES.map(k => [k, 1])) as Record<PriceCategory, number>,
    pendingMults: [], scheduled: [], guaranteed: {}, seen: {}, queue: [], current: null, shownApplied: false, pending: null,
    meter: c.start.meter, gas: c.start.gas, busy: 0, away: 0, orderBonus: 0, extraOrders: 0, bonus: c.rules.bonus,
    zeroCount: { health: 0, morale: 0, education: 0 }, ledger: [],
    dayStart: { money: 0, net: 0, debt: 0, stats: { health: c.start.health, morale: c.start.morale, education: c.start.education } },
    history: [], ticker: null, momentsUsed: [], moment: null, tags: [], lastNote: null,
    endReason: null, ending: null, choices: 0, unranked, log: [],
    profile: emptyProfile(), styleByWeek: {}, adapt, roomRun,
  }
  for (let i = 0; i < 3; i += 1) random(s)
  for (const card of [...content.decisions, ...content.events]) {
    if (card.guaranteed) s.guaranteed[card.id] = randInt(s, card.guaranteed[0], card.guaranteed[1])
  }
  beginDay(content, s)
  return s
}

const KIND_PRIORITY: Record<Card['kind'], number> = { zero: 0, borrow: 0, shock: 2, good: 3, decision: 4 }
function cardPriority(card: Card): number {
  return card.priority ?? (card.critical ? 1 : KIND_PRIORITY[card.kind])
}
function inWindow(card: Card, day: number): boolean {
  return !card.window || (day >= card.window[0] && day <= card.window[1])
}
function canShow(content: Content, s: RunState, card: Card): boolean {
  return (s.seen[card.id] ?? 0) < (card.repeat ?? 1) && check(content, s, card.when)
}

export function beginDay(content: Content, s: RunState): void {
  const c = content.config
  s.day += 1
  s.ledger = []
  s.tags = []
  s.moment = null
  s.lastNote = null
  s.pending = null
  // Price changes that were announced earlier land this morning.
  const due = s.pendingMults.filter(p => p.day <= s.day)
  s.pendingMults = s.pendingMults.filter(p => p.day > s.day)
  for (const p of due) applyMult(s, p.mult)
  if (s.day > 1 && weekday(content, s.day) === 0) {
    s.mult.food *= 1 + c.rules.weeklyCreep
    s.tags.push('creep')
  }
  if (s.day === 1) {
    s.money += c.salary.value
    s.ledger.push({ label: c.labels.salary, amount: c.salary.value })
  }
  s.dayStart = { money: s.money, net: net(s), debt: totalDebt(s), stats: { ...s.stats } }

  // From week 2 the style (own profile, or one a room host set) shifts the random pools' weights.
  const style = resolveWeekStyle(content, s)
  const factor = (card: Card) => (style ? cardFactor(content, style, card.id) : 1)
  // Today's cards: chains and fixed cards first, then at most one random shock, then random decisions.
  const forced: Card[] = []
  const add = (card: Card) => { if (!forced.includes(card) && canShow(content, s, card)) forced.push(card) }
  const scheduledToday = s.scheduled.filter(x => x.day <= s.day)
  s.scheduled = s.scheduled.filter(x => x.day > s.day)
  for (const x of scheduledToday) add(cardById(content, x.card))
  for (const card of [...content.decisions, ...content.events]) {
    if (card.days?.includes(s.day) || s.guaranteed[card.id] === s.day) add(card)
  }
  if (!forced.some(card => card.kind === 'shock' || card.kind === 'good')) {
    const pool = content.events.filter(e => e.chance && !e.chainOnly && !e.guaranteed && inWindow(e, s.day) && canShow(content, s, e))
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random(s) * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    for (const e of pool) {
      if (random(s) < (e.chance ?? 0) * c.rules.shockRate * factor(e)) {
        add(e)
        break
      }
    }
  }
  const weights = c.rules.cardsPerDay
  const target = (pickWeighted(s, weights.map((_, i) => i), i => weights[i]) ?? 1) + 1
  while (forced.length < target) {
    const pool = content.decisions.filter(d => d.kind === 'decision' && !d.chainOnly && !d.days && !d.guaranteed &&
      inWindow(d, s.day) && canShow(content, s, d) && !forced.includes(d))
    const pick = pickWeighted(s, pool, d => (d.weight ?? 1) * factor(d))
    if (!pick) break
    forced.push(pick)
  }
  forced.sort((a, b) => cardPriority(a) - cardPriority(b))
  const keep: Card[] = []
  for (const card of forced) {
    if (keep.length < c.rules.maxCardsPerDay || card.critical || card.kind === 'zero') keep.push(card)
    else s.scheduled.push({ day: s.day + 1, card: card.id })
  }
  s.queue = keep.map(card => card.id)
  s.current = null
  s.ticker = pickTicker(content, s)
  s.phase = 'morning'
}

function pickTicker(content: Content, s: RunState): Text | null {
  const tomorrow = content.events.find(e => e.ticker && s.guaranteed[e.id] === s.day + 1)
  if (tomorrow?.ticker) return tomorrow.ticker
  const today = s.queue.map(id => cardById(content, id)).find(card => card.ticker && card.kind !== 'decision')
  if (today?.ticker) return today.ticker
  if (content.tickers.length === 0) return null
  const last = s.counters.lastTicker ?? -1
  let i = Math.floor(random(s) * content.tickers.length)
  if (i === last) i = (i + 1) % content.tickers.length
  s.counters.lastTicker = i
  return content.tickers[i]
}

/** Leave the morning card and show the first decision card of the day. */
export function startCards(content: Content, s: RunState): void {
  if (s.phase !== 'morning') return
  s.phase = 'cards'
  advance(content, s)
}

function advance(content: Content, s: RunState): void {
  s.current = s.queue.shift() ?? null
  s.shownApplied = false
  if (!s.current) return
  const card = cardById(content, s.current)
  s.seen[card.id] = (s.seen[card.id] ?? 0) + 1
  if (card.onShow) applyEffects(content, s, card.onShow, card.title)
  s.shownApplied = true
  zeroChecks(content, s, false)
}

// ─── card views ────────────────────────────────────────────────────────────
function planDaily(content: Content, e: Effects | undefined, stat: StatKey): number {
  if (!e?.plan) return 0
  let v = 0
  for (const [key, value] of Object.entries(e.plan)) {
    const plan = content.config.plans[key as keyof typeof content.config.plans]?.[value]
    v += (plan?.[stat] ?? 0) * 7
  }
  return v
}
function hasHidden(content: Content, o: Option): boolean {
  const e = o.effects ?? {}
  const shown = new Set(o.show ?? [])
  if (STATS.some(st => !shown.has(st) && ((e[st] ?? 0) !== 0 || planDaily(content, e, st) !== 0))) return true
  if (o.outcomes?.length) return true
  if (e.plan && Object.entries(e.plan).some(([k, v]) => (content.config.plans[k as keyof typeof content.config.plans]?.[v]?.late ?? 0) > 0.05)) return true
  return !!(e.schedule?.length || e.set?.length || e.deduction || e.busy || e.away || e.mult || e.delayedMult || e.debt)
}

function optionView(content: Content, s: RunState, o: Option, credit: number): OptionView {
  const cost = resolveCost(content, s, o.cost)
  const arrows: OptionView['arrows'] = {}
  for (const st of o.show ?? []) {
    const v = (o.effects?.[st] ?? 0) + planDaily(content, o.effects, st)
    if (v !== 0) arrows[st] = v
  }
  return {
    id: o.id, label: o.label, cost, income: o.effects?.income ?? 0,
    affordable: cost <= s.money + credit, needsBorrow: cost > s.money,
    arrows, hidden: hasHidden(content, o),
  }
}

function borrowAmounts(content: Content, s: RunState): Record<'brother' | 'grocer' | 'ring', number> {
  const c = content.config.credit
  const short = Math.max(0, pendingCost(content, s) - s.money)
  return {
    brother: brotherAvailable(s) ? Math.min(c.brotherMax, Math.max(500, Math.ceil(short / 500) * 500)) : 0,
    grocer: Math.min(short, grocerRoom(content, s)),
    ring: ringAvailable(s) ? c.ringValue : 0,
  }
}
function pendingCost(content: Content, s: RunState): number {
  if (!s.pending) return 0
  const card = cardById(content, s.pending.card)
  const o = card.options.find(x => x.id === s.pending!.option)
  return resolveCost(content, s, o?.cost)
}

export function currentView(content: Content, s: RunState): CardView | null {
  if (!s.current) return null
  const card = cardById(content, s.current)
  const who: Member = card.who ?? 'family'
  if (card.kind === 'borrow') {
    const amounts = borrowAmounts(content, s)
    const short = Math.max(0, pendingCost(content, s) - s.money)
    const options: OptionView[] = []
    for (const o of card.options) {
      if (o.id === 'back') {
        options.push({ ...optionView(content, s, o, 0), cost: 0, affordable: true, needsBorrow: false })
        continue
      }
      const amount = amounts[o.id as keyof typeof amounts] ?? 0
      if (amount <= 0) continue
      options.push({ ...optionView(content, s, o, 0), cost: 0, income: amount, affordable: true, needsBorrow: false })
    }
    return { id: card.id, kind: card.kind, icon: card.icon, who, title: card.title, text: card.text, options, vars: { short, ...amounts } }
  }
  const credit = creditAvailable(content, s)
  const options = card.options.filter(o => check(content, s, o.when)).map(o => optionView(content, s, o, credit))
  if (!options.some(o => o.affordable)) {
    const L = content.config.labels
    options.push(card.critical
      ? { id: '__end', label: L.noWay, cost: 0, income: 0, affordable: true, needsBorrow: false, arrows: {}, hidden: false }
      : { id: '__skip', label: L.cantAfford, cost: 0, income: 0, affordable: true, needsBorrow: false, arrows: { health: -4, morale: -4 }, hidden: false })
  }
  return { id: card.id, kind: card.kind, icon: card.icon, who, title: card.title, text: card.text, options, vars: {}, ...(card.aiGenerated ? { aiGenerated: true } : {}) }
}

// ─── choices ───────────────────────────────────────────────────────────────
export type ChoiceResult = { note: Text | null; borrow: boolean; ended: boolean; spent: number; gained: number; deltas: Record<StatKey, number> }

export function choose(content: Content, s: RunState, optionId: string): ChoiceResult {
  const before = { money: s.money, stats: { ...s.stats } }
  const result = (note: Text | null, borrow = false): ChoiceResult => ({
    note, borrow, ended: s.phase === 'ended' || s.endReason !== null,
    spent: Math.max(0, before.money - s.money), gained: Math.max(0, s.money - before.money),
    deltas: { health: s.stats.health - before.stats.health, morale: s.stats.morale - before.stats.morale, education: s.stats.education - before.stats.education },
  })
  if (s.phase !== 'cards' || !s.current) throw new Error('No card to choose from')
  const card = cardById(content, s.current)
  const L = content.config.labels
  if (card.kind === 'borrow') return chooseBorrow(content, s, card, optionId, before)
  if (optionId === '__skip') {
    applyEffects(content, s, { health: -4, morale: -4, tags: ['short'] }, card.title)
    s.log.push({ day: s.day, card: card.id, option: optionId })
    s.lastNote = L.skipped
    finishChoice(content, s)
    return result(L.skipped)
  }
  if (optionId === '__end') {
    s.flags.push('rentFailed')
    s.endReason = 'rent'
    s.log.push({ day: s.day, card: card.id, option: optionId })
    finish(content, s)
    return result(null)
  }
  const o = card.options.find(x => x.id === optionId)
  if (!o || !check(content, s, o.when)) throw new Error(`Option ${optionId} not available on ${card.id}`)
  const cost = resolveCost(content, s, o.cost)
  if (cost > s.money) {
    if (cost > s.money + creditAvailable(content, s)) throw new Error(`Option ${optionId} is not affordable`)
    s.pending = { card: card.id, option: o.id }
    s.current = BORROW_CARD
    s.seen[BORROW_CARD] = (s.seen[BORROW_CARD] ?? 0) + 1
    return result(null, true)
  }
  const credit = creditAvailable(content, s)
  const peers = card.options.filter(x => check(content, s, x.when)).map(x => resolveCost(content, s, x.cost)).filter(x => x <= s.money + credit)
  s.money -= cost
  if (cost > 0) s.ledger.push({ label: card.title, amount: -cost })
  applyEffects(content, s, o.effects, card.title)
  let note = o.note ?? null
  if (o.outcomes?.length) {
    let r = random(s)
    for (const out of o.outcomes) {
      r -= out.chance
      if (r < 0) {
        applyEffects(content, s, out.effects, card.title)
        note = out.note ?? note
        break
      }
    }
  }
  recordChoice(content, s, card.id, o, cost, peers)
  s.choices += 1
  s.log.push({ day: s.day, card: card.id, option: o.id })
  s.lastNote = note
  if (s.endReason) {
    finish(content, s)
    return result(note)
  }
  finishChoice(content, s)
  return result(note)
}

function chooseBorrow(content: Content, s: RunState, card: Card, optionId: string, before: { money: number; stats: Record<StatKey, number> }): ChoiceResult {
  const c = content.config
  const pending = s.pending
  if (!pending) throw new Error('Borrow card without a pending choice')
  const o = card.options.find(x => x.id === optionId)
  if (!o) throw new Error(`Unknown borrow option ${optionId}`)
  const amounts = borrowAmounts(content, s)
  const done = (note: Text | null): ChoiceResult => ({
    note, borrow: false, ended: s.endReason !== null,
    spent: Math.max(0, before.money - s.money), gained: Math.max(0, s.money - before.money),
    deltas: { health: s.stats.health - before.stats.health, morale: s.stats.morale - before.stats.morale, education: s.stats.education - before.stats.education },
  })
  if (optionId === 'back') {
    s.current = pending.card
    s.pending = null
    return done(null)
  }
  const amount = amounts[optionId as keyof typeof amounts] ?? 0
  if (amount <= 0) throw new Error(`Borrow source ${optionId} unavailable`)
  s.money += amount
  recordBorrow(s.profile)
  if (optionId === 'brother') { s.debts.brother += amount; s.flags.push('brotherUsed') }
  if (optionId === 'grocer') s.debts.grocer += amount
  if (optionId === 'ring') { s.flags.push('ringSold'); s.counters.assetSold = (s.counters.assetSold ?? 0) + amount }
  s.ledger.push({ label: o.label, amount })
  applyEffects(content, s, o.effects, card.title)
  s.log.push({ day: s.day, card: card.id, option: optionId })
  const need = pendingCost(content, s)
  if (s.money >= need) {
    s.current = pending.card
    s.pending = null
    const r = choose(content, s, pending.option)
    return { ...r, spent: Math.max(0, before.money - s.money), gained: Math.max(0, s.money - before.money),
      deltas: { health: s.stats.health - before.stats.health, morale: s.stats.morale - before.stats.morale, education: s.stats.education - before.stats.education } }
  }
  const left = borrowAmounts(content, s)
  if (left.brother + left.grocer + left.ring <= 0) {
    s.current = pending.card
    s.pending = null
  }
  return done(o.note ?? c.labels.borrowed)
}

function finishChoice(content: Content, s: RunState): void {
  zeroChecks(content, s, false)
  advance(content, s)
}

function zeroChecks(_content: Content, s: RunState, evening: boolean): void {
  for (const st of STATS) {
    if (s.stats[st] > 0 || s.zeroCount[st] >= 2) continue
    const id = ZERO_CARD[st]
    if (s.current === id || s.queue.includes(id) || s.scheduled.some(x => x.card === id)) continue
    s.zeroCount[st] += 1
    if (evening) s.scheduled.push({ day: s.day + 1, card: id })
    else s.queue.unshift(id)
  }
}

function applyMult(s: RunState, mult: Partial<Record<PriceCategory, number>>): void {
  for (const [k, v] of Object.entries(mult)) s.mult[k as PriceCategory] *= v as number
}
const clampStat = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10))

export function applyEffects(content: Content, s: RunState, e: Effects | undefined, label: Text): void {
  if (!e) return
  for (const st of STATS) if (e[st]) s.stats[st] = clampStat(s.stats[st] + (e[st] as number))
  if (e.setStat) for (const [k, v] of Object.entries(e.setStat)) s.stats[k as StatKey] = clampStat(v as number)
  if (e.income) {
    s.money += e.income
    s.ledger.push({ label, amount: e.income })
  }
  if (e.debt) for (const [k, v] of Object.entries(e.debt)) s.debts[k as DebtSource] += v as number
  if (e.repay) {
    for (const [k, v] of Object.entries(e.repay)) {
      const src = k as DebtSource
      const amount = v === 'all' ? s.debts[src] : v === 'half' ? Math.round(s.debts[src] / 2 / 50) * 50 : (v as number)
      s.debts[src] = Math.max(0, s.debts[src] - amount)
    }
  }
  if (e.savings) s.savings += e.savings
  if (e.deduction) {
    const amount = e.deduction === 'day' ? content.config.dayPay.value : e.deduction
    s.deductions += amount
    s.ledger.push({ label: content.config.labels.deduction, amount: -amount, note: 'deduction' })
    s.counters.deductedDays = (s.counters.deductedDays ?? 0) + (e.deduction === 'day' ? 1 : 0)
  }
  for (const f of e.set ?? []) if (!s.flags.includes(f)) s.flags.push(f)
  if (e.clear) s.flags = s.flags.filter(f => !e.clear!.includes(f))
  for (const t of e.tags ?? []) if (!s.tags.includes(t)) s.tags.push(t)
  if (e.plan) Object.assign(s.plans, e.plan)
  for (const x of e.schedule ?? []) {
    if (x.chance !== undefined && random(s) >= x.chance) continue
    const day = s.day + randInt(s, x.in[0], x.in[1])
    // A same-day chain joins today's queue; later ones wait for their morning.
    if (day <= s.day && s.phase === 'cards') {
      const card = cardById(content, x.card)
      if (!s.queue.includes(card.id) && canShow(content, s, card)) s.queue.unshift(card.id)
    } else s.scheduled.push({ day: Math.max(day, s.day + 1), card: x.card })
  }
  if (e.mult) applyMult(s, e.mult)
  if (e.delayedMult) s.pendingMults.push({ day: s.day + e.delayedMult.in, mult: e.delayedMult.mult })
  if (e.counter) for (const [k, v] of Object.entries(e.counter)) s.counters[k] = (s.counters[k] ?? 0) + v
  if (e.meter) s.meter += e.meter
  if (e.meterSet !== undefined) s.meter = Math.min(s.meter, e.meterSet)
  if (e.gas) s.gas = Math.max(0, s.gas) + e.gas
  if (e.busy) s.busy = Math.max(s.busy, e.busy)
  if (e.away) s.away = Math.max(s.away, e.away)
  if (e.orderBonus) s.orderBonus += e.orderBonus
  if (e.orders) s.extraOrders += e.orders
  if (e.bonus !== undefined) s.bonus = Math.min(s.bonus, e.bonus)
  if (e.end) {
    s.flags.push('rentFailed')
    s.endReason = e.end
  }
}

// ─── evening ───────────────────────────────────────────────────────────────
function ensureScheduled(content: Content, s: RunState, id: string, inDays: number): void {
  const card = cardById(content, id)
  const day = s.day + inDays
  if (s.scheduled.some(x => x.card === id && x.day <= day) || s.queue.includes(id)) return
  if ((s.seen[id] ?? 0) >= (card.repeat ?? 1)) return
  s.scheduled.push({ day, card: id })
}

function payPassive(content: Content, s: RunState, amount: number, label: Text): void {
  if (amount <= 0) return
  const c = content.config
  if (s.money >= amount) {
    s.money -= amount
    s.ledger.push({ label, amount: -amount })
    return
  }
  const paid = s.money
  const short = amount - paid
  s.money = 0
  if (paid > 0) s.ledger.push({ label, amount: -paid })
  const room = grocerRoom(content, s)
  const onNote = Math.min(room, short)
  if (onNote > 0) {
    s.debts.grocer += onNote
    s.ledger.push({ label, amount: -onNote, note: 'notebook' })
    if (!s.flags.includes('grocerChain')) {
      s.flags.push('grocerChain')
      s.scheduled.push({ day: s.day + randInt(s, 4, 7), card: 'D36' })
    }
  }
  if (onNote < short) {
    const p = c.rules.passiveShortfallPenalty
    s.stats.health = clampStat(s.stats.health - p)
    s.stats.morale = clampStat(s.stats.morale - p)
    if (!s.tags.includes('short')) s.tags.push('short')
    s.ledger.push({ label, amount: 0, note: 'short' })
  }
}

export function endDay(content: Content, s: RunState): DayResult {
  if (s.phase !== 'cards' || s.current) throw new Error('Cards still pending')
  const c = content.config
  const r = c.rules
  const L = c.labels
  const work = isWorkday(content, s.day) && !s.tags.includes('noWork')
  payPassive(content, s, price(content, s, 'staples'), L.staples)
  if (s.flags.includes('rationOff')) payPassive(content, s, price(content, s, 'breadMarketDaily'), L.bread)
  if (s.away > 0) payPassive(content, s, r.awayTakeaway, L.takeaway)
  const commute = c.plans.commute[s.plans.commute] ?? c.plans.commute[c.defaults.commute]
  if (work && commute.price) payPassive(content, s, price(content, s, commute.price), L.commute)
  if (s.day === r.bonusDay) {
    if (s.bonus > 0) {
      s.money += s.bonus
      s.ledger.push({ label: L.bonus, amount: s.bonus })
    }
    s.tags.push(s.bonus >= r.bonus ? 'bonus' : 'bonusCut')
  }
  // Hanan's home cooking orders.
  if (s.busy <= 0 && s.away <= 0 && s.gas > 0 && !s.tags.includes('hananBusy')) {
    let order = false
    if (s.extraOrders > 0) {
      s.extraOrders -= 1
      order = true
    } else if (random(s) < r.orderChance + s.orderBonus) order = true
    if (order) {
      const profit = randInt(s, r.orderProfit[0] / 10, r.orderProfit[1] / 10) * 10
      s.money += profit
      s.ledger.push({ label: L.order, amount: profit })
      s.gas -= 0.5
      s.tags.push('order')
      s.counters.orders = (s.counters.orders ?? 0) + 1
    }
  }
  // Prepaid electricity meter.
  const use = r.meterDaily * s.mult.energy * (s.flags.includes('heaterOff') ? 0.85 : 1)
  s.meter -= use
  if (s.meter <= 0) {
    s.meter = 0
    s.stats.morale = clampStat(s.stats.morale - 2)
    s.stats.education = clampStat(s.stats.education - 1.5)
    s.tags.push('dark')
    ensureScheduled(content, s, 'D24', 1)
  } else if (s.meter < use * 2.5) ensureScheduled(content, s, 'D24', 1)
  // Butagaz cylinder.
  s.gas -= 1 + (s.flags.includes('boilWater') ? 0.5 : 0)
  if (s.gas <= 0) {
    s.gas = 0
    s.tags.push('noGas')
    ensureScheduled(content, s, 'D25', 1)
  }
  // Traffic and walking make Mahmoud late.
  if (work && random(s) < (commute.late ?? 0)) ensureScheduled(content, s, 'D04', 1)
  // Daily drift from standing plans.
  const food = c.plans.food[s.plans.food] ?? {}
  const tutoring = c.plans.tutoring[s.plans.tutoring] ?? {}
  for (const st of STATS) {
    const delta = r.drift[st] + (food[st] ?? 0) + (tutoring[st] ?? 0) + (work ? commute[st] ?? 0 : 0)
    s.stats[st] = clampStat(s.stats[st] + delta)
  }
  s.busy = Math.max(0, s.busy - 1)
  s.away = Math.max(0, s.away - 1)
  zeroChecks(content, s, true)
  s.moment = pickMoment(content, s)
  s.history.push({ day: s.day, money: s.money, net: net(s), debt: totalDebt(s), ...s.stats })
  s.phase = 'evening'
  const income = s.ledger.filter(l => l.amount > 0).reduce((n, l) => n + l.amount, 0)
  const spent = s.ledger.filter(l => l.amount < 0 && !l.note).reduce((n, l) => n - l.amount, 0)
  return {
    ledger: [...s.ledger], income, spent,
    deltas: { health: s.stats.health - s.dayStart.stats.health, morale: s.stats.morale - s.dayStart.stats.morale, education: s.stats.education - s.dayStart.stats.education },
    debtDelta: totalDebt(s) - s.dayStart.debt, moment: s.moment,
    ended: s.day >= c.month.days || s.endReason !== null,
  }
}

function pickMoment(content: Content, s: RunState): Text | null {
  const eligible = content.moments.filter(m => !s.momentsUsed.includes(m.id) && check(content, s, m.when))
  const specific = eligible.filter(m => m.when)
  const pool = specific.length ? specific : eligible
  const m = pickWeighted(s, pool, x => x.weight ?? 1)
  if (!m) return null
  s.momentsUsed.push(m.id)
  return m.text
}

/** Move to the next morning, or end the month after day 30. */
export function nextDay(content: Content, s: RunState): void {
  if (s.phase !== 'evening') return
  if (s.day >= content.config.month.days || s.endReason) {
    finish(content, s)
    return
  }
  beginDay(content, s)
}

export function finish(content: Content, s: RunState): void {
  s.phase = 'ended'
  s.endReason ??= 'month'
  s.current = null
  s.queue = []
  if (s.history.at(-1)?.day !== s.day) s.history.push({ day: s.day, money: s.money, net: net(s), debt: totalDebt(s), ...s.stats })
  s.ending = (content.endings.find(e => check(content, s, e.when)) ?? content.endings[content.endings.length - 1]).id
}

/** Today's ledger as shown on the evening card. */
export function ledgerTotals(lines: LedgerLine[]): { income: number; spent: number } {
  return {
    income: lines.filter(l => l.amount > 0).reduce((n, l) => n + l.amount, 0),
    spent: lines.filter(l => l.amount < 0 && !l.note).reduce((n, l) => n - l.amount, 0),
  }
}
