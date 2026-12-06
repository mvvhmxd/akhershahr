// Scenes v2 evidence: frames each situation scene against the NEW phone layout contract and saves screenshots.
//   node scripts/scenes-v2-shots.mjs [baseUrl] [scene ...]      (default base http://127.0.0.1:3000, a running `pnpm exec vite`)
// Portrait sizes are shot through the real game: a seeded month is played until a card whose icon maps to the scene
// is on screen (else the scene is forced behind whatever card is up), with the sheet capped at 42 % and the HUD at
// 13 % of the height by an injected style (harness only, the real CSS is the lead's) and the free rect set to that
// contract. Landscape has no side panel in today's CSS, so the UI is hidden and a box marks the 420 px panel.
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const OUT = 'production/qa/evidence/scenes-v2'
mkdirSync(OUT, { recursive: true })
const args = process.argv.slice(2)
const base = args[0]?.startsWith('http') ? args.shift() : 'http://127.0.0.1:3000'
const table = JSON.parse(readFileSync('src/content/situations.json', 'utf8'))
const order = Object.keys(table.scenes)
const want = args.length ? args : order
const iconOf = id => Object.entries(table.icons).find(([, s]) => s === id)?.[0]
const VIEWS = [
  { tag: 'portrait', game: true, w: 390, h: 844, rect: (W, H) => ({ x: 0, y: Math.round(H * 0.13), w: W, h: Math.round(H * 0.45) }) },
  { tag: 'small', game: true, w: 360, h: 640, rect: (W, H) => ({ x: 0, y: Math.round(H * 0.13), w: W, h: Math.round(H * 0.45) }) },
  { tag: 'landscape', w: 1280, h: 800, rect: (W, H) => ({ x: 0, y: 0, w: W - 420, h: H }), boxes: (W, H) => [[W - 420, 0, 420, H]] },
]
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const errors = []
for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.w < 900 ? 2 : 1 })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(`${v.tag}: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${v.tag} console: ${m.text()}`) })
  await page.goto(base + '/?seed=12')
  await page.waitForFunction(() => window.__game?.scene?.status, null, { timeout: 60000 })
  if (v.game) {
    await page.addStyleTag({ content: '.sheet{max-height:42dvh!important;overflow:hidden!important}.hud{max-height:13dvh!important;overflow:hidden!important}' })
    await page.click('[data-act=seed]')
    for (const id of want) {
      const n = String(order.indexOf(id) + 1).padStart(2, '0')
      const icons = Object.entries(table.icons).filter(([, s]) => s === id).map(([i]) => i)
      let real = false
      for (let i = 0; i < 400; i++) {
        const st = await page.evaluate(() => ({ screen: window.game.scene, icon: window.__game.app.run && window.game.scene === 'card' ? document.querySelector('.sheet')?.innerHTML ?? '' : '' , view: window.__game.scene.status.view }))
        if (st.screen === 'card' && st.view === id) { real = true; break }
        if (st.screen === 'end') {
          // Month over: start a fresh seeded month so the next scenes are still shot over a real card.
          await page.goto(`${base}/?seed=${13 + i}`)
          await page.waitForFunction(() => window.__game?.scene?.status, null, { timeout: 60000 })
          await page.addStyleTag({ content: '.sheet{max-height:42dvh!important;overflow:hidden!important}.hud{max-height:13dvh!important;overflow:hidden!important}' })
          await page.click('[data-act=seed]')
          continue
        }
        await page.evaluate(() => {
          const opts = [...document.querySelectorAll('.sheet .opt')]
          const o = opts.find(b => !b.disabled && b.dataset.opt !== 'back')
          window.game.press(o ? 'Digit' + (1 + opts.indexOf(o)) : 'Enter')
        })
        await page.waitForTimeout(30)
        if (await page.evaluate(() => window.game.scene === 'card')) await page.waitForTimeout(250)
      }
      await page.evaluate(([rect, icon, who, real]) => {
        const sc = window.__game.scene
        sc.__set ??= sc.setFreeRect.bind(sc)
        sc.__set(rect)
        sc.setFreeRect = () => {}
        if (!real) { sc.__sit ??= sc.setSituation.bind(sc); sc.__sit(icon, who); sc.setSituation = () => {} }
      }, [v.rect(v.w, v.h), icons[0], table.scenes[id].actor?.member ?? null, real])
      await page.waitForFunction(id => window.__game.scene.status.view === id && !window.__game.scene.status.fading, id, { timeout: 90000 }).catch(() => {})
      await page.waitForTimeout(700)
      const file = `${OUT}/${n}-${id}-${v.tag}.png`
      await page.screenshot({ path: file })
      console.log(`${real ? 'REAL' : 'FORCED'} ${file}`)
    }
    await ctx.close()
    continue
  }
  await page.evaluate(({ rect, boxes }) => {
    const sc = window.__game.scene
    sc.setFreeRect(rect)
    sc.setFreeRect = () => {}
    window.__realSet = sc.setSituation.bind(sc)
    sc.setSituation = () => {}
    document.getElementById('ui').style.visibility = 'hidden'
    for (const [x, y, w, h] of boxes) {
      const d = document.createElement('div')
      d.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:rgba(250,245,235,.55);border:2px dashed #2b2622;box-sizing:border-box;z-index:99;pointer-events:none`
      document.body.append(d)
    }
  }, { rect: v.rect(v.w, v.h), boxes: v.boxes(v.w, v.h) })
  for (const id of want) {
    const n = String(order.indexOf(id) + 1).padStart(2, '0')
    await page.evaluate(([icon, who]) => window.__realSet(icon, who), [iconOf(id), table.scenes[id].actor?.member ?? null])
    const ok = await page.waitForFunction(id => window.__game.scene.status.view === id && !window.__game.scene.status.fading, id, { timeout: 90000 }).then(() => true, () => false)
    await page.waitForTimeout(600)
    const file = `${OUT}/${n}-${id}-${v.tag}.png`
    await page.screenshot({ path: file })
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${file}`)
  }
  await ctx.close()
}
await browser.close()
for (const e of errors) console.log('LOG', e)
