// Kill-condition check for story 002: N headless phones finish one live room together.
// Run after `pnpm run build`: `node scripts/rooms-browsers.mjs [phones=5]`.
// Starts the room server on a free port, opens N pages at ?room=CODE&manual=1, joins, starts the month from the
// "host" (HTTP), plays every page through window.game and reports each page's final score and any page errors.
// Output is saved to production/qa/evidence/story-002-live-rooms/rooms-browsers.txt. Exits non-zero on any failure.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { CONFIG } from '../server/rooms.mjs'
import { startServer } from '../server/index.mjs'

const N = Number(process.argv[2]) || 5
const lines = []
const say = s => { lines.push(s); console.log(s) }
let failures = 0
const check = (ok, what) => { say(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
const sleep = ms => new Promise(r => setTimeout(r, ms))

const { port, close } = await startServer({ port: 0, config: { ...CONFIG, rateLimit: { max: 100_000, windowMs: 10_000 } } }) // bots on one IP play far faster than humans
const base = `http://127.0.0.1:${port}`
const room = await (await fetch(`${base}/api/rooms`, { method: 'POST' })).json()
const browser = await chromium.launch()
const errors = []
const pages = []
try {
  for (let i = 0; i < N; i++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } })
    const page = await ctx.newPage()
    page.on('pageerror', e => errors.push(`phone ${i + 1}: ${e.message}`))
    page.on('console', m => { if (m.type() === 'error' && !/WebGL|GPU|GL_|swiftshader/i.test(m.text())) errors.push(`phone ${i + 1} console: ${m.text()}`) })
    await page.goto(`${base}/?room=${room.code}&manual=1`)
    await page.waitForFunction(() => !!window.game)
    await page.fill('#room-name', i === 1 ? 'أحمد' : `Phone ${i + 1}`)
    await page.click('.join-form button[type=submit]')
    await page.waitForSelector('.room-count')
    pages.push(page)
  }
  const lobby = await (await fetch(`${base}/api/rooms/${room.code}`)).json()
  check(lobby.players.length === N, `${N} phones joined the lobby, floors ${lobby.players.map(p => p.floor).join(',')}`)

  await fetch(`${base}/api/rooms/${room.code}/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hostToken: room.hostToken }) })
  await Promise.all(pages.map(p => p.waitForFunction(() => window.game?.scene === 'morning', null, { timeout: 15000 })))
  check(true, 'every phone left the waiting screen for day 1 when the host started')

  // Play: Enter on the main button, Digit1 on cards, until each page reaches the end screen.
  const results = await Promise.all(pages.map(async (page, i) => {
    for (let step = 0; step < 3000; step++) {
      const scene = await page.evaluate(() => window.game.scene)
      if (scene === 'end') break
      await page.evaluate(([k]) => { window.game.press(k); window.game.step(2, false) }, [scene === 'card' ? 'Digit1' : 'Enter'])
      if (step % 50 === 0) await sleep(5)
    }
    return page.evaluate(() => {
      const s = window.game.state
      return { seed: s.seed, day: s.day, phase: s.phase, reason: s.endReason }
    })
  }))
  check(results.every(r => r.phase === 'ended'), `all ${N} phones reached the end screen`)
  check(results.every(r => r.seed === room.seed), `all phones played the room seed ${room.seed} (no desync of seed)`)
  await sleep(500)
  const fin = await (await fetch(`${base}/api/rooms/${room.code}`)).json()
  check(fin.phase === 'finished', `room phase is "${fin.phase}" once every phone ended`)
  check(fin.players.every(p => p.ended), 'server shows every player ended')
  for (const id of fin.standings) {
    const p = fin.players.find(x => x.id === id)
    say(`  #${fin.standings.indexOf(id) + 1} floor ${p.floor} ${p.name}: ${p.tier} total ${p.total} (day ${p.day}, ranked ${p.ranked})`)
  }
  // Same seed + same inputs = same month: Digit1/Enter is deterministic, so every phone must report the same score.
  const totals = new Set(fin.players.map(p => `${p.tier}:${p.total}:${p.day}`))
  check(totals.size === 1, `identical inputs on the same seed gave identical results on all phones (${[...totals].join(' | ')})`)
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 5).join(' || ')}` : ''}`)
} catch (err) {
  failures++
  say(`FAIL  unexpected error: ${err?.stack ?? err}`)
}

await browser.close().catch(() => {})
await close()
say(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED')
mkdirSync(new URL('../production/qa/evidence/story-002-live-rooms/', import.meta.url), { recursive: true })
writeFileSync(new URL('../production/qa/evidence/story-002-live-rooms/rooms-browsers.txt', import.meta.url), lines.join('\n') + '\n')
process.exit(failures ? 1 : 0)
