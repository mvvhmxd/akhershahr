// Parity fixtures for the Swift port (ios/GameCore): runs the ORIGINAL TypeScript sim and writes
// what it produced. Deterministic: running it again must produce byte-identical files.
// Usage: node scripts/ios-fixtures.mjs
import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = 'ios/GameCore/Tests/GameCoreTests/Fixtures'
const server = await createServer({ root: process.cwd(), server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
try {
  const { content } = await server.ssrLoadModule('/src/content/index.ts')
  const bots = await server.ssrLoadModule('/src/sim/bots.ts')
  const eng = await server.ssrLoadModule('/src/sim/engine.ts')
  const prof = await server.ssrLoadModule('/src/sim/profile.ts')
  const { scoreRun } = await server.ssrLoadModule('/src/sim/score.ts')
  mkdirSync(OUT, { recursive: true })

  // ── whole months: the complete final state (choice log and per-day history included) and score ──
  const runs = []
  for (const [adapt, seeds] of [[true, 100], [false, 25]]) {
    content.config.adapt.enabled = adapt
    for (const bot of bots.STYLE_BOTS) {
      for (let seed = 1; seed <= seeds; seed += 1) {
        const state = bots.playRun(content, seed, bot)
        runs.push({
          seed, bot, adapt, state, net: eng.net(state), totalDebt: eng.totalDebt(state),
          score: scoreRun(content, state), classification: prof.classify(state.profile),
        })
      }
    }
  }
  content.config.adapt.enabled = true
  writeFileSync(join(OUT, 'runs.json'), JSON.stringify(runs))

  // ── step-by-step traces: every card view, choice result and day result ──
  // Compact rows; ios/GameCore/Tests/GameCoreTests/ParityTests.swift builds the same shapes.
  const stats3 = a => [a.health ?? null, a.morale ?? null, a.education ?? null]
  const en = t => (t ? t.en : null)
  const slimView = v => [v.id, v.kind, v.icon, v.who, v.vars, v.aiGenerated === true,
    v.options.map(o => [o.id, en(o.label), o.cost, o.income, o.affordable, o.needsBorrow, o.hidden, stats3(o.arrows)])]
  const slimChoice = r => [en(r.note), r.borrow, r.ended, r.spent, r.gained, stats3(r.deltas)]
  const slimDay = r => [r.ledger.map(l => [en(l.label), l.amount, l.note ?? null]), r.income, r.spent, stats3(r.deltas), r.debtDelta, en(r.moment), r.ended]
  const covered = new Set()

  // A player that wanders: any offered option (borrow sources and "back" included), leaning to ones that need a loan.
  const wanderer = seed => {
    let x = (seed * 2654435761) >>> 0 || 1
    const rand = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 }
    return view => {
      let pool = view.options.filter(o => o.affordable)
      const loan = pool.filter(o => o.needsBorrow)
      const dear = [...pool].sort((a, b) => b.cost - a.cost)[0]
      const r = rand()
      if (loan.length && r < 0.6) pool = loan
      else if (seed % 2 === 0 && r < 0.8) pool = [dear]
      return pool[Math.floor(rand() * pool.length)].id
    }
  }

  function trace(seed, driver, { adapt = true, roomRun = false, unranked = false, styles = null, tweak = null } = {}) {
    const c = content.config
    const usual = { salary: c.salary.value, health: c.start.health, credit: { ...c.credit } }
    if (tweak) {
      c.salary.value = tweak.salary
      c.start.health = tweak.health ?? usual.health
      if (tweak.noCredit) Object.assign(c.credit, { brotherMax: 0, grocerMax: 0, ringValue: 0 })
    }
    const s = eng.createRun(content, seed, unranked, adapt, roomRun)
    if (styles) styles.forEach((style, i) => prof.setWeekStyle(s, i + 2, style))
    const wander = driver === 'wander' ? wanderer(seed) : null
    const steps = []
    for (let guard = 0; s.phase !== 'ended'; guard += 1) {
      if (guard > 5000) throw new Error(`trace ${seed}/${driver} did not finish`)
      if (s.phase === 'morning') {
        const ticker = en(s.ticker)
        eng.startCards(content, s)
        steps.push(['start', s.rng, ticker])
      } else if (s.phase === 'cards' && s.current) {
        const view = eng.currentView(content, s)
        const slim = slimView(view)
        const option = wander ? wander(view) : bots.pick(driver, content, s, view)
        covered.add(`${view.id}:${option}`)
        const r = slimChoice(eng.choose(content, s, option))
        steps.push(['choose', s.rng, slim, option, r])
      } else if (s.phase === 'cards') {
        const r = slimDay(eng.endDay(content, s))
        steps.push(['end', s.rng, r])
      } else {
        eng.nextDay(content, s)
        steps.push(['next', s.rng])
      }
    }
    const out = { seed, driver, adapt, roomRun, unranked, styles, tweak, steps, state: s, score: scoreRun(content, s) }
    c.salary.value = usual.salary
    c.start.health = usual.health
    c.credit = usual.credit
    return out
  }
  const traces = []
  for (const bot of bots.STYLE_BOTS) for (let seed = 101; seed <= 102; seed += 1) traces.push(trace(seed, bot))
  for (let seed = 1; seed <= 20; seed += 1) traces.push(trace(seed, 'wander', { adapt: seed % 5 !== 0 }))
  const styles = ['saver', 'borrower', 'spender', 'balanced']
  for (let seed = 201; seed <= 204; seed += 1) {
    traces.push(trace(seed, 'wander', { roomRun: true, unranked: seed % 2 === 0, styles: styles.slice(seed - 201).concat(styles.slice(0, seed - 201)) }))
  }
  // Tweaked months reach what normal ones never do: unaffordable cards, unpaid rent, stats at zero.
  const tweaks = [{ salary: 0 }, { salary: 500, health: 2 }, { salary: 2500, health: 4 }, { salary: 0, noCredit: true }]
  for (let seed = 301; seed <= 312; seed += 1) traces.push(trace(seed, 'wander', { tweak: tweaks[seed % 4] }))

  // ── small pure functions ──
  const month = Array.from({ length: content.config.month.days + 5 }, (_, i) => eng.weekday(content, i + 1))
  const fresh = eng.createRun(content, 7)
  const prices = Object.fromEntries(Object.keys(content.config.prices).map(k => [k, eng.price(content, fresh, k)]))
  const seeds = ['1', '  42abc', '-3', '0', '999999', '1000000', '12.9', 'abc', '', '+7', '0x10', '1e3']
  const profiles = runs.filter(r => r.seed <= 6 && r.adapt).map(r => r.state.profile)
  const misc = {
    weekdays: month, prices,
    seeds: seeds.map(raw => ({ raw, out: eng.normalizeSeed(raw) })),
    profiles, classifications: profiles.map(p => prof.classify(p)),
    room: prof.classifyRoom(profiles), emptyRoom: prof.classifyRoom([]),
  }
  writeFileSync(join(OUT, 'traces.json'), JSON.stringify({ traces, misc }))

  const all = [...content.decisions, ...content.events].flatMap(c => c.options.map(o => `${c.id}:${o.id}`))
  for (const r of runs) for (const l of r.state.log) covered.add(`${l.card}:${l.option}`)
  const missed = all.filter(k => !covered.has(k))
  console.log(`runs ${runs.length}, traces ${traces.length}, card options exercised ${all.length - missed.length}/${all.length}`)
  console.log(`never taken: ${missed.join(' ') || '-'}`)
  console.log(`skip ${[...covered].filter(k => k.endsWith(':__skip')).length} cards, end ${[...covered].filter(k => k.endsWith(':__end')).length} cards, borrow ${[...covered].filter(k => k.startsWith('D35:')).join(' ')}`)
} finally {
  await server.close()
}
