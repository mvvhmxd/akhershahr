import { describe, expect, it } from 'vitest'
import { content } from '../src/content'
import { BOTS, playRun, type BotName } from '../src/sim/bots'
import { cardById, net } from '../src/sim/engine'

/**
 * Salary tuning. `pnpm tune` plays 2,000 months per bot and prints the report;
 * `pnpm test` plays a smaller sample and checks the targets:
 * - the careful bot's median net is within ±300 of zero
 * - the typical bot ends in debt (net < 0) at least 65% of the time
 */
declare const process: { env: Record<string, string | undefined> }
const RUNS = Number(process.env.TUNE_RUNS ?? 400)
if (process.env.SALARY) content.config.salary.value = Number(process.env.SALARY)

type Report = { bot: BotName; median: number; p10: number; p90: number; negative: number; endings: Record<string, number>; choices: number; shocks: number; borrowed: number; ring: number }

function quantile(sorted: number[], q: number) {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))]
}

function report(bot: BotName): Report {
  const nets: number[] = []
  const endings: Record<string, number> = {}
  let choices = 0
  let shocks = 0
  let borrowed = 0
  let ring = 0
  for (let seed = 1; seed <= RUNS; seed += 1) {
    const s = playRun(content, seed, bot)
    nets.push(net(s))
    endings[s.ending!] = (endings[s.ending!] ?? 0) + 1
    choices += s.choices
    shocks += Object.keys(s.seen).filter(id => cardById(content, id).kind === 'shock').reduce((n, id) => n + s.seen[id], 0)
    if (s.log.some(l => l.card === 'D35')) borrowed += 1
    if (s.flags.includes('ringSold')) ring += 1
  }
  nets.sort((a, b) => a - b)
  return {
    bot, median: quantile(nets, 0.5), p10: quantile(nets, 0.1), p90: quantile(nets, 0.9),
    negative: nets.filter(n => n < 0).length / RUNS,
    endings: Object.fromEntries(Object.entries(endings).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round((v / RUNS) * 100)])),
    choices: Math.round(choices / RUNS), shocks: Math.round((shocks / RUNS) * 10) / 10,
    borrowed: Math.round((borrowed / RUNS) * 100), ring: Math.round((ring / RUNS) * 100),
  }
}

describe('salary tuning', () => {
  const reports = BOTS.map(report)
  it('prints the tuning report', () => {
    const lines = [`Salary ${content.config.salary.value}, ${RUNS} runs per bot`]
    for (const r of reports) {
      lines.push(`${r.bot.padEnd(12)} median ${String(r.median).padStart(6)}  p10 ${String(r.p10).padStart(6)}  p90 ${String(r.p90).padStart(6)}  in debt ${Math.round(r.negative * 100)}%  choices ${r.choices}  shocks ${r.shocks}  borrowed ${r.borrowed}%  ring ${r.ring}%`)
      lines.push(`${''.padEnd(12)} endings ${JSON.stringify(r.endings)}`)
    }
    console.log(lines.join('\n'))
    expect(reports.length).toBe(3)
  })
  it('careful players end near zero', () => {
    const careful = reports.find(r => r.bot === 'careful')!
    expect(Math.abs(careful.median)).toBeLessThanOrEqual(300)
  })
  it('most typical players end in debt', () => {
    const typical = reports.find(r => r.bot === 'typical')!
    expect(typical.negative).toBeGreaterThanOrEqual(0.65)
  })
})
