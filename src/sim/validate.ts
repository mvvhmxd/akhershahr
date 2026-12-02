import { STATS, type Card, type Cond, type Content, type Effects, type Text } from './types'

/**
 * Checks the content tables for broken references: unknown prices, cards, plans and
 * placeholders, missing translations, and duplicate ids. Returns a list of problems.
 */
export function validateContent(content: Content): string[] {
  const problems: string[] = []
  const { config } = content
  const cards = [...content.decisions, ...content.events]
  const ids = new Set<string>()
  for (const card of cards) {
    if (ids.has(card.id)) problems.push(`duplicate card id ${card.id}`)
    ids.add(card.id)
  }
  const prices = config.prices
  const textOk = (t: Text | undefined, where: string) => {
    if (!t) return
    if (!t.ar?.trim() || !t.en?.trim()) problems.push(`${where}: missing ar/en text`)
    for (const lang of ['ar', 'en'] as const) {
      for (const m of t[lang].matchAll(/\{p:([a-zA-Z0-9]+)\}/g)) {
        if (!prices[m[1]]) problems.push(`${where}: unknown price placeholder ${m[1]}`)
      }
    }
  }
  const condOk = (c: Cond | undefined, where: string) => {
    if (!c) return
    if (c.plan && !config.plans[c.plan]) problems.push(`${where}: unknown plan ${c.plan}`)
    if (c.plan && c.is !== undefined) {
      for (const v of Array.isArray(c.is) ? c.is : [c.is]) if (!config.plans[c.plan]?.[v]) problems.push(`${where}: unknown plan value ${c.plan}=${v}`)
    }
    if (c.seen && !ids.has(c.seen)) problems.push(`${where}: unknown seen card ${c.seen}`)
    if (c.notSeen && !ids.has(c.notSeen)) problems.push(`${where}: unknown notSeen card ${c.notSeen}`)
    for (const x of [...(c.all ?? []), ...(c.any ?? []), ...(c.not ? [c.not] : [])]) condOk(x, where)
  }
  const effectsOk = (e: Effects | undefined, where: string) => {
    if (!e) return
    for (const x of e.schedule ?? []) if (!ids.has(x.card)) problems.push(`${where}: schedules unknown card ${x.card}`)
    for (const [k, v] of Object.entries(e.plan ?? {})) {
      if (!config.plans[k as keyof typeof config.plans]?.[v as string]) problems.push(`${where}: unknown plan ${k}=${v}`)
    }
  }
  for (const card of cards) {
    const w = card.id
    textOk(card.title, `${w}.title`)
    textOk(card.text, `${w}.text`)
    textOk(card.ticker, `${w}.ticker`)
    condOk(card.when, `${w}.when`)
    effectsOk(card.onShow, `${w}.onShow`)
    if (!card.options.length) problems.push(`${w}: no options`)
    const optionIds = new Set<string>()
    for (const o of card.options) {
      const ow = `${w}.${o.id}`
      if (optionIds.has(o.id) && !o.when) problems.push(`${ow}: duplicate option id`)
      optionIds.add(o.id)
      textOk(o.label, `${ow}.label`)
      textOk(o.note, `${ow}.note`)
      condOk(o.when, `${ow}.when`)
      effectsOk(o.effects, ow)
      if (typeof o.cost === 'string' && !o.cost.startsWith('debt:') && !prices[o.cost]) problems.push(`${ow}: unknown price ${o.cost}`)
      if (o.cost && typeof o.cost === 'object' && !prices[o.cost.price]) problems.push(`${ow}: unknown price ${o.cost.price}`)
      for (const st of o.show ?? []) if (!STATS.includes(st)) problems.push(`${ow}: unknown stat ${st}`)
      const total = (o.outcomes ?? []).reduce((n, x) => n + x.chance, 0)
      if (total > 1.0001) problems.push(`${ow}: outcome chances add to ${total}`)
      for (const out of o.outcomes ?? []) {
        effectsOk(out.effects, `${ow}.outcome`)
        textOk(out.note, `${ow}.outcome.note`)
      }
    }
    if (card.kind !== 'borrow' && !card.chainOnly && !card.days && !card.guaranteed && card.kind !== 'decision' && !card.chance) {
      problems.push(`${w}: random event without a chance`)
    }
  }
  for (const [k, plan] of Object.entries(config.plans)) {
    for (const [v, p] of Object.entries(plan)) if (p.price && !prices[p.price]) problems.push(`plan ${k}.${v}: unknown price ${p.price}`)
    if (!plan[config.defaults[k as keyof typeof config.defaults]]) problems.push(`plan ${k}: unknown default`)
  }
  const sc = config.score
  if (!sc) problems.push('missing config.score')
  else {
    const weights: [string, unknown][] = [['money', sc.money], ['zeroPenalty', sc.zeroPenalty], ...STATS.map(st => [`stats.${st}`, sc.stats?.[st]] as [string, unknown])]
    for (const [k, v] of weights) if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) problems.push(`score.${k}: must be a number >= 0`)
    if (!sc.source?.trim()) problems.push('score: missing source')
  }
  const ad = config.adapt
  if (!ad) problems.push('missing config.adapt')
  else {
    for (const k of ['startWeek', 'weekDays', 'minChoices'] as const) if (!Number.isInteger(ad[k]) || ad[k] < 1) problems.push(`adapt.${k}: must be an integer >= 1`)
    if (!(ad.minConfidence >= 0 && ad.minConfidence <= 1)) problems.push('adapt.minConfidence: must be 0..1')
    for (const [g, list] of Object.entries(ad.groups ?? {})) for (const id of list) if (!ids.has(id)) problems.push(`adapt.groups.${g}: unknown card ${id}`)
    for (const key of ad.debtOptions ?? []) {
      const [cid, oid] = key.split(':')
      if (!cards.find(c => c.id === cid)?.options.some(o => o.id === oid)) problems.push(`adapt.debtOptions: unknown option ${key}`)
    }
    for (const [style, m] of Object.entries(ad.multipliers ?? {})) for (const g of ['family', 'debt'] as const) {
      if (typeof m[g] !== 'number' || !Number.isFinite(m[g]) || m[g] < 0) problems.push(`adapt.multipliers.${style}.${g}: must be a number >= 0`)
    }
    if (!ad.multipliers?.balanced) problems.push('adapt.multipliers: missing the neutral "balanced" style')
    if (!ad.source?.trim()) problems.push('adapt: missing source')
  }
  for (const key of ['staples', 'breadMarketDaily']) if (!prices[key]) problems.push(`missing price ${key}`)
  for (const [k, p] of Object.entries(prices)) if (!p.source?.trim()) problems.push(`price ${k}: missing source`)
  for (const l of Object.values(config.labels)) textOk(l, 'label')
  for (const m of content.moments) { textOk(m.text, `moment ${m.id}`); condOk(m.when, `moment ${m.id}`) }
  for (const t of content.tickers) textOk(t, 'ticker')
  for (const e of content.endings) { textOk(e.title, `ending ${e.id}`); textOk(e.text, `ending ${e.id}`); condOk(e.when, `ending ${e.id}`) }
  if (content.endings.at(-1)?.when) problems.push('the last ending must be an unconditional fallback')
  for (const f of content.facts) { textOk(f.text, `fact ${f.id}`); if (!f.url.startsWith('https://')) problems.push(`fact ${f.id}: url`) }
  for (const need of ['D35', 'Z_HEALTH', 'Z_MORALE', 'Z_EDU', 'D24', 'D25', 'D04', 'D36']) if (!ids.has(need)) problems.push(`missing required card ${need}`)
  return problems
}

/** Cards that can appear in a run without being chained from another card. */
export const isEntryCard = (c: Card) => !c.chainOnly
