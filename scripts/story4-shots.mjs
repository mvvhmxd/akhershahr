// Story 004 evidence + checks: "Family talks back". Run after nothing else: it builds dist itself.
//   node scripts/story4-shots.mjs
// Starts the room server with AI_BASE_URL -> a FAKE upstream (canned dignified lines) and ANTHROPIC_API_KEY=test-key,
// drives the game in a phone-sized Chromium, and saves 01..06 PNGs to the story's evidence folder. Also asserts:
// same-origin /api/ai/* only, no key in requests or page text, a slow upstream never delays the game, and a month
// played with ?ai=off and with AI on is identical (determinism).
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'file:///C:/Users/Mahmoud/Desktop/akhershahr/node_modules/playwright/index.mjs'

const OUT = 'production/qa/evidence/story-004-family-talks-back'
mkdirSync(OUT, { recursive: true })
const KEY = 'test-key-8f3a91'
let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
const sleep = ms => new Promise(r => setTimeout(r, ms))

const build = spawnSync('pnpm', ['run', 'build'], { stdio: 'ignore', shell: true })
if (build.status !== 0) { console.error('build failed'); process.exit(1) }

// ── fake upstream (Anthropic messages shape) ──────────────────────────────────
const CANNED = {
  ar: {
    reaction: 'ماشي يا محمود، ده اللي لازم يتعمل. الباقي نظبطه سوا بكرة.',
    evening: 'الدفتر عندي والحساب ماشي. نامو مطمنين، بكرة يوم جديد.',
    ticker: 'عاجل: أسعار الوقود ترتفع والمواصلات تتبعها، والبيوت بتعيد حساباتها.',
    moment: 'حنان راجعت الدفتر على نور الشباك، ومحمود حط جنبها كوباية شاي من غير كلام.',
    letter: 'عزيزي اللي كان ماسك الدفتر معانا،\nالشهر ده عدّى بحلوه ومره. حسبنا كل جنيه، وقعدنا سوا كل ليلة نظبط اليوم اللي بعده. الدوا اتشرى والمدرسة فضلت مفتوحة قدام يوسف ومريم.\nشكرًا إنك فضلت جنبنا لحد آخر الشهر.\nمحمود وحنان والعيال',
  },
  en: {
    reaction: 'All right, Mahmoud. That had to be done. We will sort the rest out together tomorrow.',
    evening: 'I have the notebook and the numbers hold. Sleep well, tomorrow is a new day.',
    ticker: 'Breaking: fuel prices rise and fares follow, and households recount their budgets.',
    moment: 'Hanan went over the notebook by the window light, and Mahmoud set a glass of tea beside her without a word.',
    letter: 'Dear friend with the notebook,\nThis month came with its good and its hard. We counted every pound and sat together each night to plan the next day. The medicine was bought and school stayed open for Youssef and Mariam.\nThank you for staying with us to the end of the month.\nMahmoud, Hanan and the kids',
  },
}
async function fakeUpstream(mode) {
  const seen = { n: 0, keys: new Set() }
  const srv = createServer((req, res) => {
    let body = ''
    req.on('data', c => { body += c })
    req.on('end', () => {
      seen.n++
      seen.keys.add(req.headers['x-api-key'])
      const user = JSON.parse(body).messages[0].content
      const kind = /kind: (\w+)/.exec(user)[1]
      const lang = user.includes('lang: ar') ? 'ar' : 'en'
      const answer = () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ content: [{ type: 'text', text: CANNED[lang][kind] }] })) }
      if (mode === 'fail') { res.writeHead(500); res.end('{}') } else if (mode === 'late') setTimeout(() => { try { answer() } catch {} }, 1500)
      else if (mode === 'slow') setTimeout(() => { try { answer() } catch {} }, 6000)
      else answer()
    })
  })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${srv.address().port}`, seen, close: () => { srv.closeAllConnections?.(); srv.close() } }
}
const { startServer } = await import('../server/index.mjs')
const { CONFIG } = await import('../server/rooms.mjs')
async function stack(mode) {
  const up = await fakeUpstream(mode)
  const s = await startServer({ port: 0, env: { ANTHROPIC_API_KEY: KEY, AI_BASE_URL: up.url }, config: { ...CONFIG, rateLimit: { max: 100_000, windowMs: 10_000 }, aiRateLimit: { max: 100_000, windowMs: 10_000 } } })
  return { base: `http://127.0.0.1:${s.port}`, up, close: async () => { await s.close(); up.close() } }
}

// ── driving helpers ───────────────────────────────────────────────────────────
const browser = await chromium.launch()
const errors = []
const requests = []
async function phone(base, query) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => requests.push({ url: r.url(), body: r.postData() ?? '', base }))
  await page.goto(`${base}/?manual=1&${query}`)
  await page.waitForFunction(() => window.game)
  return page
}
/** Taps like a player until `done()` (run in the page) is true. */
async function playUntil(page, done, limit = 8000) {
  for (let i = 0; i < limit; i++) {
    const hit = await page.evaluate(done)
    if (hit) return true
    const scene = await page.evaluate(() => {
      const opts = [...document.querySelectorAll('.sheet .opt')]
      const o = opts.find(b => !b.disabled && b.dataset.opt !== 'back')
      window.game.press(o ? 'Digit' + (1 + opts.indexOf(o)) : 'Enter')
      window.game.step(2, false)
      return window.game.scene
    })
    if (scene === 'end' && (await page.evaluate(done))) return true
    if (scene === 'evening') await sleep(30)
  }
  return false
}
const shot = async (page, name, sel) => {
  if (sel) await page.evaluate(s => document.querySelector(s)?.scrollIntoView({ block: 'center' }), sel)
  await sleep(700)
  await page.screenshot({ path: `${OUT}/${name}` })
}
const startPlay = async page => { await page.evaluate(() => window.game.press('Enter')); await page.evaluate(() => window.game.step(2, false)) }
const tagUp = (page, sel) => page.waitForSelector(`${sel} .ai-tag:not([hidden])`, { timeout: 5000 }).then(() => true, () => false)
const visibleTags = page => page.evaluate(() => [...document.querySelectorAll('.ai-tag')].filter(e => e.getClientRects().length > 0).length)
const stateOf = page => page.evaluate(() => JSON.stringify(window.game.state))

try {
  // ── AI on: 01..05 ──
  const on = await stack('ok')
  let page = await phone(on.base, 'seed=12')
  await page.evaluate(() => document.querySelector('[data-act="new"], [data-act="seed"]').click())
  check(await playUntil(page, () => !!document.querySelector('.fl-reaction')), 'a hard choice shows a family bubble')
  check(await tagUp(page, '.fl-reaction'), 'reaction swaps to the AI line with the tag')
  check((await page.textContent('.fl-reaction .line-text')) === CANNED.ar.reaction, 'reaction text is the live line')
  await shot(page, '01-reaction-ar.png')
  check(await playUntil(page, () => window.game.scene === 'morning' && window.game.state.day >= 2 && !!document.querySelector('.ticker')), 'morning ticker present on day 2+')
  check(await tagUp(page, '.ticker'), 'ticker is AI-written (tag shown)')
  check((await page.textContent('.ticker .line-text')) === CANNED.ar.ticker, 'ticker text is the live line')
  await shot(page, '02-ticker-ai-ar.png')
  check(await playUntil(page, () => window.game.scene === 'evening' && !!document.querySelector('.moment')), 'an evening human moment is shown')
  check(await tagUp(page, '.moment'), 'moment is AI-written (tag shown)')
  await tagUp(page, '.fl-evening')
  check((await page.textContent('.fl-evening .line-text')) === CANNED.ar.evening, 'evening family line is the live line')
  await shot(page, '03-moment-ar.png', '.moment')
  check(await playUntil(page, () => window.game.scene === 'end'), 'month plays to the end')
  check(await tagUp(page, '.family-letter'), 'letter is AI-written (tag shown)')
  await shot(page, '04-letter-ar.png', '.family-letter')
  await page.evaluate(() => document.querySelector('[data-act="lang"]').click())
  check(await tagUp(page, '.family-letter'), 'English letter is AI-written')
  check((await page.textContent('.family-letter .line-text')).startsWith('Dear friend'), 'English letter text')
  await shot(page, '05-letter-en.png', '.family-letter')
  const html = await page.content()
  const text = await page.evaluate(() => document.body.innerText)
  check(!html.includes(KEY) && !text.includes(KEY), 'no test key in page text or html')
  check(on.up.seen.keys.size === 1 && on.up.seen.keys.has(KEY), 'upstream got the key from the server only')
  await page.context().close()

  // ── determinism: same bot month with ?ai=off and with AI on ──
  const bot = async query => {
    const p = await phone(on.base, query)
    await p.evaluate(() => document.querySelector('[data-act="new"], [data-act="seed"]').click())
    await playUntil(p, () => window.game.scene === 'end')
    await sleep(300)
    const st = await stateOf(p)
    await p.context().close()
    return st
  }
  const a = await bot('seed=77&ai=off')
  const b = await bot('seed=77')
  const A = JSON.parse(a), B = JSON.parse(b)
  check(a === b, `month on seed 77 identical with AI off and on (net/stats/rng): money ${A.money}/${B.money}, rng ${A.rng}/${B.rng}, health ${A.stats.health}/${B.stats.health}`)

  // ── proxy fails: scripted fallback, fully playable, no tag ──
  const bad = await stack('fail')
  page = await phone(bad.base, 'seed=12')
  await page.evaluate(() => document.querySelector('[data-act="new"], [data-act="seed"]').click())
  await playUntil(page, () => !!document.querySelector('.fl-reaction'))
  await sleep(900)
  check((await visibleTags(page)) === 0, 'fallback: no AI tag on a reaction')
  await playUntil(page, () => window.game.scene === 'evening' && !!document.querySelector('.moment'))
  await sleep(1200)
  check((await visibleTags(page)) === 0, 'fallback: no AI tag in the evening')
  const evening = await page.textContent('.fl-evening .line-text')
  check(evening.length > 5 && evening !== CANNED.ar.evening, `fallback evening line shown: ${evening}`)
  await shot(page, '06-fallback-ar.png', '.moment')
  check(await playUntil(page, () => window.game.scene === 'end'), 'fallback: month fully playable to the end')
  await sleep(1200)
  check(!!(await page.textContent('.family-letter .line-text')) && (await visibleTags(page)) === 0, 'fallback: scripted letter, no tag')
  await page.context().close()
  await bad.close()

  // ── stale reply: restart the same seed while a line is in flight; the old run's reply must not paint the new run ──
  const late = await stack('late')
  page = await phone(late.base, 'seed=12')
  await page.evaluate(() => document.querySelector('[data-act="new"], [data-act="seed"]').click())
  await sleep(300) // run 1's ticker request is now in flight (upstream answers after 1.5 s)
  await page.evaluate(() => {
    window.__paints = 0
    new MutationObserver(recs => {
      for (const r of recs) if (r.type === 'childList' && r.target.classList?.contains('line-text') && r.target.closest('[data-line^="ticker:"]')) window.__paints++
    }).observe(document.querySelector('.sheet'), { childList: true, subtree: true })
    window.game.press('Escape')
  })
  await page.evaluate(() => document.querySelector('[data-act="restart"]').click())
  await page.waitForFunction(() => window.game.scene === 'morning' && window.game.state.day === 1)
  check(await tagUp(page, '.ticker'), 'stale check: run 2 gets its own live ticker line')
  await sleep(1200)
  const paints = await page.evaluate(() => window.__paints)
  check(paints === 1, `stale check: the ticker was painted once (by run 2's own reply), not also by run 1's late reply (${paints})`)
  await page.context().close()
  await late.close()

  // ── slow upstream (6 s): the game never waits ──
  const slow = await stack('slow')
  page = await phone(slow.base, 'seed=12')
  await page.evaluate(() => document.querySelector('[data-act="new"], [data-act="seed"]').click())
  const t0 = Date.now()
  await playUntil(page, () => window.game.scene === 'evening' && window.game.state.day >= 3)
  const took = Date.now() - t0
  check(took < 2800, `slow upstream: three days played in ${took} ms (< the 3 s timeout, no waiting)`)
  check((await visibleTags(page)) === 0, 'slow upstream: only scripted text on screen')
  await page.context().close()
  await slow.close()

  // ── network: only same-origin, only the two AI URLs ──
  const foreign = requests.filter(r => !r.url.startsWith(r.base) && !r.url.startsWith('data:') && !r.url.startsWith('blob:'))
  check(foreign.length === 0, `all requests same-origin (${foreign.length} foreign ${foreign[0]?.url ?? ''})`)
  const ai = requests.filter(r => r.url.includes('/api/ai'))
  check(ai.length > 0 && ai.every(r => /\/api\/ai\/(line|status)$/.test(new URL(r.url).pathname)), `AI requests only to /api/ai/line and /api/ai/status (${ai.length} seen)`)
  check(!requests.some(r => r.url.includes(KEY) || r.body.includes(KEY)), 'no request carries the key')
  const walk = d => readdirSync(d).flatMap(f => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
  check(!walk('dist').some(f => /\.(js|html|css|json)$/.test(f) && readFileSync(f, 'utf8').includes('ANTHROPIC_API_KEY') ), 'dist/ never mentions ANTHROPIC_API_KEY')
  await on.close()
} finally { await browser.close() }
check(errors.length === 0, `no page errors ${errors.join(' | ')}`)
process.exit(failures ? 1 : 0)
