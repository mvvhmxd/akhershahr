// End-to-end smoke test. Run after `pnpm build`: serves dist/, boots the game in headless Chromium,
// plays the first days of a seeded month, checks save/resume and the English toggle, fails on any
// console error, and writes screenshots to ./shots/.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}/?seed=4242`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
let browser
const guard = setTimeout(() => fail('timed out'), 180_000)

async function fail(msg) {
  console.error(`smoke: FAIL — ${msg}`)
  await browser?.close().catch(() => {})
  clearTimeout(guard)
  server.kill('SIGTERM')
  process.exit(1)
}
async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try { if ((await fetch(url)).ok) return } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  await fail('preview server did not start')
}
const html = readFileSync('dist/index.html', 'utf8')
if (!/lang="ar"[^>]*dir="rtl"/.test(html)) await fail('index.html is not Arabic RTL')

await waitForServer()
const executablePath = process.env.CHROME ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push(e.message))

const clickAny = () => page.evaluate(() => {
  const b = document.querySelector('[data-opt]:not([disabled])') ?? document.querySelector('[data-primary]')
  if (b instanceof HTMLElement) b.click()
  return document.querySelector('.sheet')?.className ?? ''
})

await page.goto(url)
await page.waitForSelector('[data-act=seed]', { timeout: 30_000 })
await page.waitForTimeout(4000)
await page.screenshot({ path: `${out}/01-title.png` })
await page.click('[data-act=seed]')
await page.waitForSelector('[data-act=start-day]')
await page.screenshot({ path: `${out}/02-morning.png` })
await page.click('[data-act=start-day]')
await page.waitForSelector('[data-opt]')
await page.screenshot({ path: `${out}/03-card.png` })

// Play until the evening of day 2.
let eveningsSeen = 0
for (let i = 0; i < 60 && eveningsSeen < 2; i += 1) {
  const cls = await clickAny()
  if (cls.includes('scr-evening')) {
    eveningsSeen += 1
    if (eveningsSeen === 1) await page.screenshot({ path: `${out}/04-evening.png` })
  }
  await page.waitForTimeout(250)
}
if (eveningsSeen < 2) await fail('did not reach the second evening')

// A refresh must keep the run (let the money counter finish animating first).
await page.waitForTimeout(2500)
const before = await page.textContent('.money-num')
await page.reload()
await page.waitForSelector('[data-act=continue]', { timeout: 30_000 })
await page.click('[data-act=continue]')
await page.waitForTimeout(2500)
const after = await page.textContent('.money-num')
if (before !== after) await fail(`balance changed across refresh: ${before} → ${after}`)

// English toggle. On portrait phones the HUD hides it; it lives in the menu there.
if (await page.locator('.hud [data-act=lang]').isVisible()) await page.click('.hud [data-act=lang]')
else {
  await page.click('.hud [data-act=menu]')
  await page.click('.sheet [data-act=lang]')
}
await page.waitForTimeout(500)
const lang = await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir])
if (lang[0] !== 'en' || lang[1] !== 'ltr') await fail(`English toggle failed: ${lang}`)
await page.screenshot({ path: `${out}/05-english.png` })

// Finish the month.
for (let i = 0; i < 700; i += 1) {
  const cls = await clickAny()
  if (cls.includes('scr-end')) break
  await page.waitForTimeout(40)
}
if (!(await page.$('.scr-end'))) await fail('month did not finish')
await page.waitForTimeout(1500)
await page.screenshot({ path: `${out}/06-end.png` })

if (errors.length) await fail(`console errors:\n${errors.join('\n')}`)
console.log(`smoke: OK — screenshots in ${out}/`)
await browser.close()
clearTimeout(guard)
server.kill('SIGTERM')
