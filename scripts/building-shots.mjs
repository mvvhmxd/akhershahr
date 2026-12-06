// Building (host screen) evidence: renders the dev-only preview page at 1280x800 (panel on the right) and 390x844
// (no panel), empty, with a few floors moved in, mid move-in (zoomed, flicker) and the money-lit winner.
//   node scripts/building-shots.mjs [baseUrl]   (a running `pnpm exec vite`)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
const OUT = 'production/qa/evidence/scenes-v2'
mkdirSync(OUT, { recursive: true })
const base = process.argv[2] ?? 'http://127.0.0.1:3000'
const SHOTS = [
  ['empty', 'lit=&t=4'],
  ['three-in', 'lit=1,2,4&t=6'],
  ['move-in', 'lit=1,2,4&flick=5&focus=5&t=1.2'],
  ['full-winner', 'lit=1,2,3,4,5,6,7,8&money=6&t=6'],
]
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const errors = []
for (const [tag, w, h, panel, dpr] of [['landscape', 1280, 800, 'right', 1], ['portrait', 390, 844, 'none', 2]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })
  for (const [name, qs] of SHOTS) {
    const page = await ctx.newPage()
    page.on('pageerror', e => errors.push(`${tag}/${name}: ${e.message}`))
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${tag}/${name}: ${m.text()}`) })
    await page.goto(`${base}/scripts/preview/building.html?${qs}&panel=${panel}&still=1`)
    await page.waitForFunction(() => window.__ready, null, { timeout: 60000 })
    await page.waitForTimeout(300)
    const file = `${OUT}/20-building-${name}-${tag}.png`
    await page.screenshot({ path: file })
    console.log(file)
    await page.close()
  }
  await ctx.close()
}
await browser.close()
for (const e of errors) console.log('LOG', e)
