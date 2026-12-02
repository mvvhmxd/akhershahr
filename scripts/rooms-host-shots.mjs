// Host screen evidence for story 002 part B. Run after `pnpm run build`: `node scripts/rooms-host-shots.mjs`.
// Starts the room server on a free port, opens the host at 1280x720 (?host=1), opens a room, reloads the host
// (control must survive), joins 5 headless phones one by one, starts, plays the phones via window.game with
// different choices, finishes from the host and screenshots each stage into
// production/qa/evidence/story-002-live-rooms/ (10..14). Page errors from every page go to host-shots.txt.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { CONFIG } from '../server/rooms.mjs'
import { startServer } from '../server/index.mjs'

const OUT = new URL('../production/qa/evidence/story-002-live-rooms/', import.meta.url)
mkdirSync(OUT, { recursive: true })
const shot = name => new URL(name, OUT).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const NAMES = ['Amal', 'أحمد', 'Mona', 'فاطمة الزهراء', 'Karim']
const lines = []
const say = s => { lines.push(s); console.log(s) }
let failures = 0
const check = (ok, what) => { say(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = []
const watch = (page, label) => {
  page.on('pageerror', e => errors.push(`${label}: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/WebGL|GPU|GL_|swiftshader/i.test(m.text())) errors.push(`${label} console: ${m.text()}`) })
}

/** Plays one phone until `untilDay` (stops on that day's morning) or the end. Phone i picks option min(n, 1 + i % 3). */
async function play(page, i, untilDay = Infinity) {
  for (let step = 0; step < 5000; step++) {
    const { scene, day } = await page.evaluate(() => ({ scene: window.game.scene, day: window.game.state?.day ?? 0 }))
    if (scene === 'end') return 'end'
    if (scene === 'morning' && day >= untilDay) return 'paused'
    let key = 'Enter'
    if (scene === 'card') {
      const opts = await page.evaluate(() => [...document.querySelectorAll('.sheet .opt')].map(b => !b.disabled && b.dataset.opt !== 'back'))
      let k = Math.min(opts.length, 1 + (i % 3))
      if (!opts[k - 1]) k = opts.findIndex(Boolean) + 1 || 1
      key = `Digit${k}`
    }
    await page.evaluate(([k]) => { window.game.press(k); window.game.step(2, false) }, [key])
    if (step % 40 === 0) await sleep(5)
  }
  const why = await page.evaluate(() => ({ scene: window.game.scene, day: window.game.state?.day, seed: window.game.state?.seed, btns: [...document.querySelectorAll('.sheet button')].map(b => (b.disabled ? '[x]' : '') + (b.dataset.opt ?? '') + b.className + ':' + b.textContent.trim().slice(0, 24)) }))
  say(`  stuck detail: ${JSON.stringify(why)}`)
  return 'stuck'
}

const { port, close } = await startServer({ port: 0, config: { ...CONFIG, rateLimit: { max: 100_000, windowMs: 10_000 } } })
const base = `http://127.0.0.1:${port}`
const browser = await chromium.launch()
const pages = []
try {
  // ── host: open a room ──
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const host = await hostCtx.newPage()
  watch(host, 'host')
  await host.goto(`${base}/?host=1`)
  await host.waitForSelector('#boot', { state: 'detached', timeout: 20000 })
  await host.click('[data-act=open]')
  await host.waitForSelector('.host-qr svg')
  const code = (await host.textContent('.host-code')).trim()
  check(/^[A-Z]{4}$/.test(code), `host opened room ${code}; QR and code on screen`)
  const token = await host.evaluate(() => sessionStorage.getItem('akhershahr.host.v1'))
  check(!!token && !host.url().includes('hostToken') && !host.url().includes(JSON.parse(token).hostToken), 'host token kept in sessionStorage, not in the URL')
  const qrText = await host.evaluate(() => (window.__host.state ? `${location.origin}${location.pathname}?room=${window.__host.state.code}` : ''))
  say(`      QR encodes ${qrText}`)
  await sleep(1500)
  await host.screenshot({ path: shot('10-host-lobby-qr.png') })
  await host.reload()
  await host.waitForSelector('.host-code', { timeout: 20000 })
  check((await host.textContent('.host-code')).trim() === code, 'host reload resumed the same room (control kept)')

  // ── phones join one by one ──
  for (let i = 0; i < NAMES.length; i++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    watch(page, `phone ${i + 1}`)
    await page.goto(`${base}/?room=${code}&manual=1`)
    await page.waitForFunction(() => !!window.game)
    await page.fill('#room-name', NAMES[i])
    await page.click('.join-form button[type=submit]')
    await page.waitForSelector('.room-count')
    pages.push(page)
    if (i < 2) await host.waitForSelector(`.host[data-moved-in="${i + 1}"]`, { timeout: 15000 })
    if (i === 2) {
      await sleep(1300)
      await host.screenshot({ path: shot('11-host-move-in.png') })
      await host.waitForSelector('.host[data-moved-in="3"]', { timeout: 15000 })
    }
  }
  await host.waitForSelector('.host[data-moved-in="5"]', { timeout: 20000 })
  check(true, 'five families moved in (two queued joins played back to back)')

  // ── start ──
  await host.click('[data-act=start]')
  await Promise.all(pages.map(p => p.waitForFunction(() => window.game?.scene === 'morning', null, { timeout: 15000 })))
  check(true, 'host Start moved every phone to day 1')
  const p0 = pages[0]
  await p0.evaluate(() => window.game.step(30, true))
  await p0.screenshot({ path: shot('14-phone-chip-fixed.png') })
  const rects = await p0.evaluate(() => {
    const r = s => { const b = document.querySelector(s)?.getBoundingClientRect(); return b && { top: b.top, bottom: b.bottom, left: b.left, right: b.right, visible: !document.querySelector(s).hidden } }
    return { chip: r('.room-chip'), hud: r('.hud') }
  })
  const overlap = rects.chip && rects.hud && !(rects.chip.bottom <= rects.hud.top || rects.chip.top >= rects.hud.bottom || rects.chip.right <= rects.hud.left || rects.chip.left >= rects.hud.right)
  check(rects.chip?.visible && rects.hud?.visible && !overlap, `phone chip visible and clear of the HUD at 390x844 (chip ${Math.round(rects.chip?.top)}..${Math.round(rects.chip?.bottom)}, hud ${Math.round(rects.hud?.top)}..${Math.round(rects.hud?.bottom)})`)

  // ── mid-month standings ──
  const mid = await Promise.all(pages.map((p, i) => play(p, i, 6 + 2 * i)))
  check(mid.every(r => r === 'paused' || r === 'end'), `phones paused mid-month (${mid.join(', ')})`)
  await host.waitForFunction(() => window.__host.state?.players.every(p => p.day >= 5), null, { timeout: 15000 })
  await sleep(800)
  await host.screenshot({ path: shot('12-host-standings.png') })
  const rowCount = await host.$$eval('.host-row', r => r.length)
  check(rowCount === 5, `standings show ${rowCount} rows`)

  // ── four phones finish, the fifth stays mid-month; host finishes the room ──
  const fin = await Promise.all(pages.map((p, i) => play(p, i, i === 4 ? 18 : Infinity)))
  check(fin.slice(0, 4).every(r => r === 'end'), `phones 1-4 reached the end screen (${fin.join(', ')})`)
  await sleep(600)
  const before = await (await fetch(`${base}/api/rooms/${code}`)).json()
  check(before.phase === 'running', `room still running while phone 5 plays (phase ${before.phase})`)
  await host.click('[data-act=finish]')
  await host.click('[data-act=finish]')
  await host.waitForSelector('.host[data-phase="finished"]')
  await host.waitForSelector('.host-winner:not([hidden])', { timeout: 30000 })
  await sleep(1500)
  await host.screenshot({ path: shot('13-host-reveal.png') })
  await host.waitForSelector('.host[data-reveal="done"]', { timeout: 30000 })
  await sleep(1600)
  await host.screenshot({ path: shot('13b-host-final-list.png') })
  const end = await (await fetch(`${base}/api/rooms/${code}`)).json()
  check(end.phase === 'finished', 'room finished from the host (two-tap Finish now)')
  for (const [n, id] of end.standings.entries()) {
    const p = end.players.find(x => x.id === id)
    say(`  #${n + 1} floor ${p.floor} ${p.name}: ${p.tier} total ${p.total} (day ${p.day}, ranked ${p.ranked}, ended ${p.ended})`)
  }
  const shown = await host.$$eval('.host-row .host-who b', b => b.map(x => x.textContent))
  check(JSON.stringify(shown) === JSON.stringify(end.standings.map(id => end.players.find(p => p.id === id).name)), 'final list follows the server standings order')
  await Promise.all([...pages.map(p => p.context().close()), hostCtx.close()])
} catch (err) {
  failures++
  say(`FAIL  unexpected error: ${err?.stack ?? err}`)
}
await browser.close().catch(() => {})
await close()
say(errors.length ? `page errors (${errors.length}):\n${errors.map(e => `  ${e}`).join('\n')}` : 'page errors: none')
if (errors.length) failures++
say(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED')
writeFileSync(new URL('host-shots.txt', OUT), lines.join('\n') + '\n')
process.exit(failures ? 1 : 0)
