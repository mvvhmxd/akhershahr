import model from '../content/styleModel.json'
import type { Content, Option, Profile, RunState } from './types'

/**
 * The player-style profile: how the player has chosen so far, summarised as a few running totals,
 * plus a small offline-trained classifier (`src/content/styleModel.json`, built by
 * `scripts/train-style.mjs`) that turns those totals into a style. Everything here is pure:
 * no randomness, no clock, so the same choices always give the same profile and style.
 */

/** The classifier's answer: the winning style, its probability, and the probability of every style. */
export type Classification = { style: string; confidence: number; scores: Record<string, number> }

/** A fresh profile with nothing recorded. */
export function emptyProfile(): Profile {
  return { n: 0, multi: 0, cheapest: 0, priciest: 0, spent: 0, familySpent: 0, borrows: 0, debtOptions: 0, statSum: 0, moneySum: 0, debtSum: 0 }
}

/** True if this option puts the family on an installment or other debt (an explicit debt effect, or listed in `config.adapt.debtOptions`). */
export function takesDebt(content: Content, cardId: string, o: Option): boolean {
  return !!o.effects?.debt || content.config.adapt.debtOptions.includes(`${cardId}:${o.id}`)
}

/**
 * Records one finished decision. Call after its effects are applied.
 * @param peers costs of every option that was affordable when the choice was made (including the chosen one)
 */
export function recordChoice(content: Content, s: RunState, cardId: string, o: Option, cost: number, peers: number[]): void {
  const p = s.profile
  p.n += 1
  if (peers.length > 1) {
    p.multi += 1
    if (cost <= Math.min(...peers)) p.cheapest += 1
    if (cost >= Math.max(...peers)) p.priciest += 1
  }
  p.spent += cost
  if (content.config.adapt.groups.family.includes(cardId)) p.familySpent += cost
  if (takesDebt(content, cardId, o)) p.debtOptions += 1
  p.statSum += (s.stats.health + s.stats.morale + s.stats.education) / 3
  p.moneySum += s.money
  p.debtSum += s.debts.brother + s.debts.grocer + s.debts.gameya
}

/** Records that the player took a loan from the borrow card. */
export function recordBorrow(p: Profile): void {
  p.borrows += 1
}

/** Old saves have no profile: give them an empty one so they load and keep playing. */
export function migrateRun(s: RunState, adaptDefault: boolean): RunState {
  s.profile = { ...emptyProfile(), ...s.profile }
  s.styleByWeek ??= {}
  s.adapt ??= adaptDefault
  s.roomRun ??= false
  return s
}

/** Names of the features, in the order `features` returns them (the model's `features` list must match). */
export const FEATURE_NAMES = ['cheapestShare', 'priciestShare', 'familySpendShare', 'borrowsPerChoice', 'debtOptionsPerChoice', 'avgStat', 'avgMoney', 'avgDebt', 'spentPerChoice']

/** The profile as a feature vector (all zeros when nothing has been recorded). */
export function features(p: Profile): number[] {
  const n = Math.max(1, p.n)
  const multi = Math.max(1, p.multi)
  return [p.cheapest / multi, p.priciest / multi, p.familySpent / Math.max(1, p.spent), p.borrows / n, p.debtOptions / n, p.statSum / n, p.moneySum / n, p.debtSum / n, p.spent / n]
}

/** Rounded so every phone compares confidence against the threshold on the same number. */
const round6 = (v: number) => Math.round(v * 1e6) / 1e6

/** Classifies a raw feature vector with the shipped model (multinomial logistic regression on standardised features). */
export function classifyFeatures(f: number[]): Classification {
  const z = f.map((v, i) => (v - model.mean[i]) / (model.std[i] || 1))
  const logits = model.weights.map((w, k) => w.reduce((n, wi, i) => n + wi * z[i], model.bias[k]))
  const top = Math.max(...logits)
  const exp = logits.map(l => Math.exp(l - top))
  const sum = exp.reduce((a, b) => a + b, 0)
  const scores: Record<string, number> = {}
  let best = 0
  model.labels.forEach((label, k) => {
    scores[label] = round6(exp[k] / sum)
    if (exp[k] > exp[best]) best = k
  })
  return { style: model.labels[best], confidence: round6(exp[best] / sum), scores }
}

/** Classifies one player's choices so far. */
export function classify(p: Profile): Classification {
  return classifyFeatures(features(p))
}

/** Reads a whole room: averages the players' feature vectors and classifies the mean. Empty room: neutral. */
export function classifyRoom(profiles: Profile[]): Classification {
  const rows = profiles.filter(p => p.n > 0).map(features)
  if (rows.length === 0) return classifyFeatures(features(emptyProfile()))
  return classifyFeatures(rows[0].map((_, i) => rows.reduce((n, r) => n + r[i], 0) / rows.length))
}

/** The style the sim should use for a classification: neutral until there is enough evidence. */
export function adaptStyle(content: Content, p: Profile, c: Classification = classify(p)): string {
  const a = content.config.adapt
  return p.n >= a.minChoices && c.confidence >= a.minConfidence ? c.style : 'balanced'
}

/** Week number (1-based) of a day. */
export const weekOf = (content: Content, day: number) => Math.floor((day - 1) / content.config.adapt.weekDays) + 1

/**
 * Sets the style a week will use, before that week's first `beginDay`. A room host calls this with the
 * room's style so every player gets the same adapted shocks.
 */
export function setWeekStyle(s: RunState, week: number, style: string): void {
  s.styleByWeek[week] = style
}

/**
 * The style in force today, or null when this run does not adapt or the week is before `startWeek`.
 * Takes the style already stored for the week (e.g. set by a room host), otherwise classifies the
 * player's own profile and stores the result.
 */
export function resolveWeekStyle(content: Content, s: RunState): string | null {
  const a = content.config.adapt
  const week = weekOf(content, s.day)
  if (!s.adapt || week < a.startWeek) return null
  // A room run waits for the room's style (setWeekStyle); until it is set the week is neutral and nothing is stored.
  if (s.roomRun) return s.styleByWeek[week] ?? 'balanced'
  return (s.styleByWeek[week] ??= adaptStyle(content, s.profile))
}

/** Weight multiplier a style applies to a card (1 for cards in neither group). */
export function cardFactor(content: Content, style: string, cardId: string): number {
  const a = content.config.adapt
  const m = a.multipliers[style] ?? a.multipliers.balanced
  if (a.groups.family.includes(cardId)) return m.family
  if (a.groups.debt.includes(cardId)) return m.debt
  return 1
}
