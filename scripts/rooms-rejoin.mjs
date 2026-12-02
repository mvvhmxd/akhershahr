// Story 002 evidence: a phone plays to day 5, drops (page closed), comes back on the same browser and continues
// from its saved day on the same room. Output: 18-phone-rejoined.png + rejoin.txt in the story's evidence folder.
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { startServer } from '../server/index.mjs'
import { CONFIG } from '../server/rooms.mjs'

const OUT = 'production/qa/evidence/story-002-live-rooms'
const lines = []; const say = s => { lines.push(s); console.log(s) }
let failures = 0; const check = (ok, what) => { say(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const { port, close } = await startServer({ port: 0, config: { ...CONFIG, connectedWindowMs: 2500, rateLimit: { max: 100_000, windowMs: 10_000 } } })
const base = `http://127.0.0.1:${port}`
const post = async (path, body) => (await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json()
const browser = await chromium.launch()
const errors = []
try {
  const room = await post('/api/rooms')
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }) // one context = one phone's storage
  let page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${base}/?room=${room.code}&manual=1`)
  await page.waitForSelector('#room-name', { timeout: 20000 })
  await page.fill('#room-name', 'ليلى'); await page.keyboard.press('Enter')
  await sleep(800)
  await post(`/api/rooms/${room.code}/start`, { hostToken: room.hostToken })
  await page.waitForFunction(() => window.game?.state?.day >= 1 && window.game.scene === 'morning', null, { timeout: 15000 })
  for (let i = 0; i < 4000; i++) {
    const { scene, day } = await page.evaluate(() => ({ scene: window.game.scene, day: window.game.state.day }))
    if (scene === 'morning' && day >= 5) break
    await page.evaluate(() => { const o = [...document.querySelectorAll('.sheet .opt')].find(b => !b.disabled && b.dataset.opt !== 'back'); window.game.press(o ? 'Digit' + (1 + [...document.querySelectorAll('.sheet .opt')].indexOf(o)) : 'Enter'); window.game.step(2, false) })
  }
  const before = await page.evaluate(() => ({ day: window.game.state.day, money: window.game.state.money, seed: window.game.state.seed }))
  say(`  before drop: ${JSON.stringify(before)}`)
  await page.close() // the phone drops
  await sleep(4000)
  let s = await (await fetch(`${base}/api/rooms/${room.code}`)).json()
  check(s.players[0].connected === false, 'server shows the dropped phone as offline')
  page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${base}/?room=${room.code}&manual=1`)
  await page.waitForFunction(() => window.game?.state?.day >= 1, null, { timeout: 20000 })
  await sleep(2500)
  const after = await page.evaluate(() => ({ day: window.game.state.day, money: window.game.state.money, seed: window.game.state.seed, chip: document.querySelector('.room-chip')?.textContent?.trim() }))
  say(`  after rejoin: ${JSON.stringify(after)}`)
  s = await (await fetch(`${base}/api/rooms/${room.code}`)).json()
  check(after.day === before.day && after.money === before.money && after.seed === before.seed, 'phone continues from its saved day, money and room seed')
  check(s.players.length === 1 && s.players[0].connected === true, 'same player back online, no duplicate created')
  check(!!after.chip && after.chip.includes(room.code), 'room chip shows the room again')
  await page.screenshot({ path: `${OUT}/18-phone-rejoined.png` })
} finally { await browser.close(); await close() }
say(`page errors: ${errors.length ? errors.join(' | ') : 'none'}`); if (errors.length) failures++
say(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED')
writeFileSync(`${OUT}/rejoin.txt`, lines.join('\n') + '\n')
process.exit(failures ? 1 : 0)
