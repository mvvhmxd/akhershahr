// Story 002 evidence: host standings and final list with a rent-unpaid player, an unranked (tuned) player,
// an offline phone and a player stopped mid-month. Players are driven through the HTTP API (no phone pages),
// so each state is set exactly. Output: production/qa/evidence/story-002-live-rooms/15..17 PNGs + edge-shots.txt
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { startServer } from '../server/index.mjs'
import { CONFIG } from '../server/rooms.mjs'

const OUT = 'production/qa/evidence/story-002-live-rooms'
const lines = []
const say = s => { lines.push(s); console.log(s) }
let failures = 0
const check = (ok, what) => { say(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
const sleep = ms => new Promise(r => setTimeout(r, ms))

const { port, close } = await startServer({ port: 0, config: { ...CONFIG, connectedWindowMs: 2500, rateLimit: { max: 100_000, windowMs: 10_000 } } })
const base = `http://127.0.0.1:${port}`
const post = async (path, body) => { const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }); return r.json() }
const streams = []
/** Keeps a player's event stream open so the server counts them as connected. */
const stay = (code, id) => { const ac = new AbortController(); streams.push(ac); fetch(`${base}/api/rooms/${code}/events?playerId=${id}`, { signal: ac.signal }).then(r => r.body.getReader().read()).catch(() => {}) }

const browser = await chromium.launch()
const errors = []
try {
  const room = await post('/api/rooms')
  const people = [
    { name: 'سلمى', report: { tier: 'finished', ranked: true, net: 9200, stats: { health: 80, morale: 72, education: 70 } }, online: true },
    { name: 'Omar', report: { tier: 'finished', ranked: true, net: 6100, stats: { health: 64, morale: 55, education: 60 } }, online: false },
    { name: 'هدى', report: { tier: 'rent', ranked: true, net: -1800, stats: { health: 40, morale: 22, education: 35 } }, online: true, endDay: 21 },
    { name: 'Youssef', report: { tier: 'finished', ranked: false, net: 15000, stats: { health: 90, morale: 90, education: 90 } }, online: true },
    { name: 'كريم', report: { tier: 'finished', ranked: true, net: 7000, stats: { health: 70, morale: 66, education: 64 } }, online: true, stopAt: 18 },
  ]
  for (const p of people) {
    const j = await post(`/api/rooms/${room.code}/join`, { name: p.name })
    p.id = j.playerId
    if (p.online) stay(room.code, p.id)
  }
  await post(`/api/rooms/${room.code}/start`, { hostToken: room.hostToken })
  const total = r => r.net + 30 * (r.stats.health + r.stats.morale + r.stats.education)
  const report = (p, day, ended) => post(`/api/rooms/${room.code}/progress`, { playerId: p.id, day, ended, total: total(p.report), features: Array(9).fill(0.5), ...p.report })
  for (const p of people) await report(p, p.endDay ?? 15, !!p.endDay)

  const host = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  host.on('pageerror', e => errors.push(`host: ${e.message}`))
  await host.addInitScript(([s]) => sessionStorage.setItem('akhershahr.host.v1', s), [JSON.stringify({ code: room.code, hostToken: room.hostToken })])
  await host.goto(`${base}/?host=1`)
  await host.waitForSelector('#boot', { state: 'detached', timeout: 20000 })
  await sleep(4000) // Omar has no stream: offline after connectedWindowMs
  await host.waitForFunction(() => document.querySelectorAll('.host-row').length === 5, null, { timeout: 10000 })
  const rows = await host.evaluate(() => [...document.querySelectorAll('.host-row')].map(r => ({ cls: r.className, text: r.textContent.replace(/\s+/g, ' ').trim() })))
  rows.forEach(r => say(`  row: [${r.cls}] ${r.text}`))
  check(rows.some(r => /\brent\b/.test(r.cls) && r.text.includes('هدى')), 'rent-unpaid player shows the rent mark')
  check(/\bunranked\b/.test(rows.at(-1).cls) && rows.at(-1).text.includes('Youssef'), 'unranked player listed last, greyed')
  check(rows.some(r => /\boff\b/.test(r.cls) && r.text.includes('Omar')), 'offline phone dimmed with the offline tag')
  const rentIdx = rows.findIndex(r => r.text.includes('هدى')); const lastRanked = rows.findLastIndex(r => !/unranked/.test(r.cls))
  check(rentIdx === lastRanked, 'rent-unpaid player at the bottom of the ranked list')
  await host.screenshot({ path: `${OUT}/15-host-standings-edge-cases.png` })

  // Finish: everyone but كريم (stops at day 18) ends; the offline phone ends too (reports work without a stream).
  for (const p of people) if (!p.endDay && !p.stopAt) await report(p, 30, true)
  await report(people[4], people[4].stopAt, false)
  await host.click('[data-act=finish]')
  await host.click('[data-act=finish]')
  await host.waitForSelector('.host[data-phase="finished"]', { timeout: 10000 })
  await sleep(2500)
  await host.screenshot({ path: `${OUT}/16-host-reveal-edge-cases.png` })
  await host.waitForFunction(() => document.querySelector('[data-reveal]')?.dataset.reveal === 'done', null, { timeout: 30000 }).catch(() => {})
  await sleep(1500)
  const fin = await host.evaluate(() => [...document.querySelectorAll('.host-row')].map(r => r.textContent.replace(/\s+/g, ' ').trim()))
  fin.forEach((t, i) => say(`  final #${i + 1}: ${t}`))
  const order = fin.map(t => people.find(p => t.includes(p.name))?.name)
  check(JSON.stringify(order) === JSON.stringify(['سلمى', 'Omar', 'كريم', 'هدى', 'Youssef']), 'final order: finished > stopped mid-month > rent > unranked')
  check(fin.some(t => t.includes('كريم') && t.includes('وقف عند يوم')), 'stopped player tagged with the day they stopped')
  await host.screenshot({ path: `${OUT}/17-host-final-edge-cases.png` })
} finally {
  streams.forEach(a => a.abort())
  await browser.close()
  await close()
}
say(`page errors: ${errors.length ? errors.join(' | ') : 'none'}`)
if (errors.length) failures++
say(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED')
writeFileSync(`${OUT}/edge-shots.txt`, lines.join('\n') + '\n')
process.exit(failures ? 1 : 0)
