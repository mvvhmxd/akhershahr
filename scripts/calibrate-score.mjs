// Wellbeing-score calibration (story 001). Not part of the test suite.
// Plays the three bots plus a throwaway "money-only" policy (always the cheapest option,
// borrows from the grocer first) over N seeds and prints a Markdown report: score medians per
// policy and, per seed, how often a balanced bot outranks the money-only run.
// Usage: node scripts/calibrate-score.mjs [N]   (try weights with SCORE_STAT=25 SCORE_ZERO=1500)
import { createServer } from 'vite'

const N = Number(process.argv[2] ?? 500)
const server = await createServer({ root: process.cwd(), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { content } = await server.ssrLoadModule('/src/content/index.ts')
  const { playRun } = await server.ssrLoadModule('/src/sim/bots.ts')
  const eng = await server.ssrLoadModule('/src/sim/engine.ts')
  const { scoreRun, compareScores } = await server.ssrLoadModule('/src/sim/score.ts')
  const w = content.config.score
  if (process.env.SCORE_STAT) for (const k of Object.keys(w.stats)) w.stats[k] = Number(process.env.SCORE_STAT)
  if (process.env.SCORE_ZERO) w.zeroPenalty = Number(process.env.SCORE_ZERO)

  const moneyPick = view => {
    if (view.kind === 'borrow') { const ids = view.options.map(o => o.id); return ['grocer', 'brother', 'ring', 'back'].find(i => ids.includes(i)) }
    const ch = view.options.filter(o => o.affordable)
    ch.sort((a, b) => (a.cost - a.income) - (b.cost - b.income) || Number(a.needsBorrow) - Number(b.needsBorrow))
    return ch[0].id
  }
  const play = (seed, bot) => {
    if (bot !== 'money-only') return playRun(content, seed, bot)
    const s = eng.createRun(content, seed)
    for (let g = 0; s.phase !== 'ended'; g += 1) {
      if (g > 5000) throw new Error(`money-only ${seed} did not finish`)
      if (s.phase === 'morning') eng.startCards(content, s)
      else if (s.phase === 'cards') s.current ? eng.choose(content, s, moneyPick(eng.currentView(content, s))) : eng.endDay(content, s)
      else eng.nextDay(content, s)
    }
    return s
  }
  const q = (a, p) => { const x = [...a].sort((m, n) => m - n); return x[Math.round(p * (x.length - 1))] }
  const policies = ['careful', 'typical', 'comfortable', 'money-only']
  const runs = Object.fromEntries(policies.map(p => [p, []]))
  for (let seed = 1; seed <= N; seed += 1) for (const p of policies) {
    const s = play(seed, p)
    const a = scoreRun(content, s)
    const b = scoreRun(content, play(seed, p))
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`non-deterministic score ${p}/${seed}`)
    runs[p].push({ s, sc: a })
  }

  const out = []
  out.push(`Weights: money x${w.money}, stats ${JSON.stringify(w.stats)} per point, zero penalty ${w.zeroPenalty} per hit. ${N} seeds (1..${N}).`, '')
  out.push('| Policy | Score p10 | Score median | Score p90 | Net median | Health / Morale / Education median | Runs with a zero hit | Zero hits median | Rent runs |')
  out.push('|---|---:|---:|---:|---:|---|---:|---:|---:|')
  for (const p of policies) {
    const r = runs[p], sc = r.map(x => x.sc.total), hits = r.map(x => Object.values(x.s.zeroCount).reduce((m, n) => m + n, 0))
    const st = k => q(r.map(x => Math.round(x.s.stats[k])), 0.5)
    out.push(`| ${p} | ${q(sc, 0.1)} | ${q(sc, 0.5)} | ${q(sc, 0.9)} | ${q(r.map(x => eng.net(x.s)), 0.5)} | ${st('health')} / ${st('morale')} / ${st('education')} | ${Math.round(hits.filter(h => h > 0).length / N * 100)}% | ${q(hits, 0.5)} | ${r.filter(x => x.s.endReason === 'rent').length} |`)
  }
  out.push('', 'Same seed, head to head against the money-only run (which ends with more money on every seed listed):', '')
  out.push('| Policy | Seeds where money-only has more net | ...and this policy still scores higher | Win rate |')
  out.push('|---|---:|---:|---:|')
  for (const p of ['careful', 'typical', 'comfortable']) {
    let richer = 0, wins = 0
    for (let i = 0; i < N; i += 1) {
      const a = runs[p][i], m = runs['money-only'][i]
      if (eng.net(m.s) <= eng.net(a.s)) continue
      richer += 1
      if (compareScores(a.sc, m.sc) < 0) wins += 1
    }
    out.push(`| ${p} | ${richer} | ${wins} | ${richer ? Math.round(wins / richer * 1000) / 10 : '-'}% |`)
  }
  // Rent tier: no policy fails rent, so check the ordering on a forced copy.
  const best = runs.careful.reduce((a, b) => (b.sc.total > a.sc.total ? b : a))
  const forced = { ...structuredClone(best.s), endReason: 'rent' }
  const worst = runs['money-only'].reduce((a, b) => (b.sc.total < a.sc.total ? b : a))
  const rentSc = scoreRun(content, forced)
  out.push('', `Rent tier check: the best careful run (score ${best.sc.total}) forced to end on rent scores ${rentSc.total} in tier "${rentSc.tier}" and sorts ${compareScores(rentSc, worst.sc) > 0 ? 'below' : 'ABOVE'} the worst finished run (money-only, score ${worst.sc.total}).`)
  console.log(out.join('\n'))
} finally {
  await server.close()
}
