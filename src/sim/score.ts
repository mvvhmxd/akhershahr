import { net } from './engine'
import { STATS, type Content, type RunState, type StatKey } from './types'

/**
 * End-of-month wellbeing score (design/game-brief.md, "Goal & fail state"; story 001).
 * Read-only: it looks at a finished `RunState` and the weights in `config.score`.
 * The month sim never imports this module, so the score cannot feed back into balance.
 */

/** One line of the breakdown. `zero` lines are penalties for a stat that hit zero (`hits` times). */
export type ScorePart =
  | { key: 'money'; amount: number; value: number }
  | { key: StatKey; amount: number; value: number }
  | { key: 'zero'; stat: StatKey; amount: number; hits: number }

/**
 * A run's score. `tier` ranks before `total`: every `'rent'` run (month ended early on
 * unpaid rent) sorts below every `'finished'` run. `ranked` is false for Tweak-tuned runs;
 * they still get a score but standings and leaderboards should leave them out.
 */
export type Score = {
  tier: 'finished' | 'rent'
  total: number
  parts: ScorePart[]
  ranked: boolean
}

/**
 * Scores a run: money saved (the ending's net) plus each family stat times its weight,
 * minus a penalty per time a stat hit zero. Each part is rounded, and `total` is the sum
 * of the rounded parts so the breakdown on screen always adds up. Pure and deterministic.
 */
export function scoreRun(content: Content, s: RunState): Score {
  const w = content.config.score
  const saved = net(s)
  const parts: ScorePart[] = [{ key: 'money', value: saved, amount: Math.round(saved * w.money) }]
  for (const st of STATS) {
    // The ending shows the rounded stat; score that same number.
    const value = Math.round(s.stats[st])
    parts.push({ key: st, value, amount: Math.round(value * w.stats[st]) })
  }
  for (const st of STATS) {
    const hits = s.zeroCount[st] ?? 0
    if (hits > 0) parts.push({ key: 'zero', stat: st, hits, amount: -Math.round(hits * w.zeroPenalty) })
  }
  return {
    tier: s.endReason === 'rent' ? 'rent' : 'finished',
    total: parts.reduce((n, p) => n + p.amount, 0),
    parts,
    ranked: !s.unranked,
  }
}

/**
 * Sort comparator, best first: finished runs above rent runs, then higher total first.
 * Use as `scores.sort(compareScores)`. Does not look at `ranked`; filter unranked runs first.
 */
export function compareScores(a: Score, b: Score): number {
  if (a.tier !== b.tier) return a.tier === 'finished' ? -1 : 1
  return b.total - a.total
}
