// Story 003 evidence: the ending line ("the month read you / the room as ..."), solo in Arabic and English, with adaptation
// off (no line), and on a phone in a 2-phone room. Needs a built dist (pnpm build). Output: the story's evidence folder.
import { chromium } from 'playwright'
import { startServer } from '../server/index.mjs'
import { CONFIG } from '../server/rooms.mjs'

const OUT = 'production/qa/evidence/story-003-month-reads-player'
const { port, close } = await startServer({ port: 0, config: { ...CONFIG, rateLimit: { max: 100_000, windowMs: 10_000 } } })
const base = `http://127.0.0.1:${port}`
const post = async (path, body) => (await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json()
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = []
let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }

/** Taps through the month like a player: first option that is not "back", otherwise the main button. Stops at `until(scene, day)`. */
async function play(page, until) {
  for (let i = 0; i < 8000; i++) {
    const { scene, day } = await page.evaluate(() => ({ scene: window.game.scene, day: window.game.state?.day ?? 0 }))
    if (until(scene, day)) return
    await page.evaluate(() => {
      const opts = [...document.querySelectorAll('.sheet .opt')]
      const o = opts.find(b => !b.disabled && b.dataset.opt !== 'back')
      window.game.press(o ? 'Digit' + (1 + opts.indexOf(o)) : 'Enter')
      window.game.step(2, false)
    })
    if (scene === 'evening') await sleep(40)
  }
  throw new Error('month did not finish')
}
const lineOf = page => page.evaluate(() => document.querySelector('.end-read')?.textContent?.trim() ?? null)
const atEnd = (s, d) => s === 'end'
const browser = await chromium.launch()
try {
  const phone = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    page.on('pageerror', e => errors.push(e.message))
    return page
  }
  // Solo, adaptation on (Arabic, then the same ending in English)
  let page = await phone()
  await page.goto(`${base}/?manual=1&seed=12`)
  await page.waitForFunction(() => window.game)
  await play(page, atEnd)
  const ar = await lineOf(page)
  check(!!ar && ar.startsWith('الشهر قرأك على إنك'), `solo Arabic line: ${ar}`)
  await page.screenshot({ path: `${OUT}/ending-read-you-ar.png` })
  await page.evaluate(() => document.querySelector('[data-act="lang"]').click())
  await sleep(900)
  const en = await lineOf(page)
  check(!!en && en.startsWith('The month read you as'), `solo English line: ${en}`)
  await page.screenshot({ path: `${OUT}/ending-read-you-en.png` })
  await page.context().close()

  // Solo, adaptation off: no line
  page = await phone()
  await page.goto(`${base}/?manual=1&seed=12&adapt=off`)
  await page.waitForFunction(() => window.game)
  await play(page, atEnd)
  check((await lineOf(page)) === null, 'adapt=off: no reading line on the ending')
  await page.screenshot({ path: `${OUT}/ending-adapt-off-ar.png` })
  await page.context().close()

  // Two-phone room: phone B reports its first evening, phone A plays to the end and reads the room.
  const room = await post('/api/rooms')
  const join = async (name) => {
    const p = await phone()
    await p.goto(`${base}/?room=${room.code}&manual=1`)
    await p.waitForSelector('#room-name', { timeout: 20000 })
    await p.fill('#room-name', name)
    await p.keyboard.press('Enter')
    return p
  }
  const a = await join('ليلى')
  const b = await join('سامح')
  await sleep(800)
  await post(`/api/rooms/${room.code}/start`, { hostToken: room.hostToken })
  await a.waitForFunction(() => window.game?.state?.day >= 1, null, { timeout: 15000 })
  await b.waitForFunction(() => window.game?.state?.day >= 1, null, { timeout: 15000 })
  await play(b, (s, d) => s === 'evening')
  await sleep(500)
  await play(a, atEnd)
  const roomLine = await lineOf(a)
  check(!!roomLine && roomLine.startsWith('الشهر قرأ الأوضة على إنها'), `room Arabic line: ${roomLine}`)
  await sleep(500)
  const state = await (await fetch(`${base}/api/rooms/${room.code}`)).json()
  console.log('weekStyle in room state:', JSON.stringify(state.players.map(p => p.weekStyle)))
  await a.screenshot({ path: `${OUT}/ending-room-read-ar.png` })
} finally { await browser.close(); await close() }
check(errors.length === 0, `no page errors ${errors.join(' | ')}`)
process.exit(failures ? 1 : 0)
