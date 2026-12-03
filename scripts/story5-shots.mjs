// Story 005 evidence + checks: "Situation scenes". Needs a built dist (pnpm run build).
//   node scripts/story5-shots.mjs
// Serves dist with the room server (no AI key: family lines use their scripted fallback), plays seeded months in a
// phone-sized Chromium with the real game loop running, and saves 01..06 PNGs to the story's evidence folder.
// Checks: each mapped card switches the view to its scene and back after the choice, an unmapped card never starts a
// fade, every view change is fully on screen within 1000 ms (card shown -> fade finished, read from the scene's own
// change log on window.__game, the existing read-only debug object), no sampled frame during a fade is blank, the
// family line bubble still shows over a scene, a room phone switches too, and nothing logs an error or fails to load.
// A second run under 4x CPU throttling is logged for information only (headless desktop is not a real phone).
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { startServer } from '../server/index.mjs'
import { CONFIG } from '../server/rooms.mjs'

const OUT = 'production/qa/evidence/story-005-situation-scenes'
mkdirSync(OUT, { recursive: true })
if (!existsSync('dist/index.html')) { console.error('build first: pnpm run build'); process.exit(1) }
const json = p => JSON.parse(readFileSync(p, 'utf8'))
const ICON = Object.fromEntries([...json('src/content/decisions.json'), ...json('src/content/events.json')].map(c => [c.id, c.icon]))
const SCENE_OF = json('src/content/situations.json').icons
const sceneFor = id => (id ? SCENE_OF[ICON[id]] ?? null : null)
const LIMIT = 1000

let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
const info = what => console.log(`INFO  ${what}`)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const errors = []

const { port, close } = await startServer({ port: 0, config: { ...CONFIG, rateLimit: { max: 100_000, windowMs: 10_000 } } })
const base = `http://127.0.0.1:${port}`
const post = async (path, body) => (await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json()
// Real GPU (headless): SwiftShader renders on the CPU at a few fps, which says nothing about a phone's frame times.
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })

async function phone(path, throttle = 1, mobile = true) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile })
  const page = await ctx.newPage()
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  page.on('pageerror', e => errors.push(`page: ${e.message}`))
  page.on('requestfailed', r => errors.push(`request failed: ${r.url()} ${r.failure()?.errorText ?? ''}`))
  page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`) })
  if (throttle > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle })
  await page.goto(base + path)
  await page.waitForFunction(() => window.game && window.__game?.scene?.status, null, { timeout: 30000 })
  return page
}
const status = page => page.evaluate(() => {
  const s = window.__game.scene.status
  return { view: s.view, fading: s.fading, ready: s.ready, fades: s.fades, changes: s.changes.map(c => ({ ...c })),
    screen: window.game.scene, current: window.game.state?.current ?? null, reaction: !!document.querySelector('.fl-reaction') }
})
const waitReady = page => page.waitForFunction(() => window.__game.scene.status.ready.length >= 3, null, { timeout: 60000 }).then(() => true, () => false)
/** Waits until the latest view change targets `to` and is fully on screen; returns its duration in ms. */
async function shown(page, to) {
  const h = await page.waitForFunction(t => {
    const c = window.__game.scene.status.changes.at(-1)
    return c && c.to === t && c.shownAt !== null ? c.shownAt - c.requestedAt : null
  }, to, { timeout: 5000 }).catch(() => null)
  return h ? h.jsonValue() : null
}
const press = page => page.evaluate(() => {
  const opts = [...document.querySelectorAll('.sheet .opt')]
  const o = opts.find(b => !b.disabled && b.dataset.opt !== 'back')
  window.game.press(o ? 'Digit' + (1 + opts.indexOf(o)) : 'Enter')
})
/**
 * Samples every frame while a fade runs (rAF registered after the game loop's, so the WebGL buffer of this frame is
 * still readable): the composite of the overlay snapshot (at its opacity) over the WebGL frame, in the band above
 * the card. Keeps per-frame mean and spread of luminance.
 */
const installSampler = page => page.evaluate(() => {
  const gl = document.querySelector('#game')
  const ov = document.querySelector('.scene-fade')
  const S = 24
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d', { willReadFrequently: true }) }
  const a = mk(), b = mk()
  window.__frames = []
  const tick = () => {
    if (window.__game.scene.status.fading || (ov && !ov.hidden)) {
      const y0 = gl.height * 0.16, h = gl.height * 0.16
      a.clearRect(0, 0, S, S); b.clearRect(0, 0, S, S)
      a.drawImage(gl, 0, y0, gl.width, h, 0, 0, S, S)
      const op = ov.hidden ? 0 : Number(ov.style.opacity || 1)
      if (op > 0) b.drawImage(ov, 0, y0, ov.width, h, 0, 0, S, S)
      const A = a.getImageData(0, 0, S, S).data, B = b.getImageData(0, 0, S, S).data
      const lum = []
      for (let i = 0; i < A.length; i += 4) {
        const L = (p, j) => 0.2126 * p[j] + 0.7152 * p[j + 1] + 0.0722 * p[j + 2]
        lum.push(L(A, i) * (1 - op) + L(B, i) * op)
      }
      const mean = lum.reduce((n, v) => n + v, 0) / lum.length
      const sd = Math.sqrt(lum.reduce((n, v) => n + (v - mean) ** 2, 0) / lum.length)
      window.__frames.push({ mean, sd, op })
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})

const shots = { microbus: '01-microbus.png', market: '02-market.png', clinic: '03-clinic.png' }
const durations = []
const done = new Set()
let reactionOverScene = false

/** Plays a seeded solo month like a player and takes whichever shots are still missing. */
async function solo(seed, sample = false) {
  const page = await phone(`/?seed=${seed}`)
  check(await waitReady(page), `seed ${seed}: three scenes preloaded (${(await status(page)).ready.join(', ')})`)
  check(!(await page.evaluate(() => document.body.classList.contains('no-3d'))), `seed ${seed}: WebGL is on (not the no-3d fallback)`)
  if (sample) await installSampler(page)
  await page.click('[data-act=seed]')
  let backHomePending = false
  for (let i = 0; i < 3000 && (sample || done.size < 5); i++) {
    const st = await status(page)
    if (st.screen === 'end') break
    const want = st.screen === 'card' ? sceneFor(st.current) : null
    if (sample) {
      if (st.fades >= 6) break
    } else if (st.screen === 'card' && want) {
      const ms = await shown(page, want)
      check(ms !== null && ms < LIMIT, `card ${st.current} (${ICON[st.current]}) -> ${want} scene on screen in ${ms === null ? 'never' : Math.round(ms) + ' ms'}`)
      if (ms !== null) durations.push(ms)
      if ((await status(page)).reaction) reactionOverScene = true
      if (!done.has(want)) {
        await sleep(700)
        const now = await status(page)
        check(now.view === want, `${shots[want]}: view is ${now.view}`)
        await page.screenshot({ path: `${OUT}/${shots[want]}` })
        done.add(want)
        if (want === 'microbus') {
          // Opening the menu over a scene card keeps the scene (no fade home and back).
          const before = await status(page)
          await page.evaluate(() => window.game.press('Escape'))
          await sleep(600)
          const mid = await status(page)
          await page.evaluate(() => window.game.press('Escape'))
          await sleep(600)
          const after = await status(page)
          check(mid.screen === 'menu' && mid.view === 'microbus' && after.view === 'microbus' && after.fades === before.fades,
            `menu opened and closed over the microbus card: view stays microbus, no fade (${before.fades} -> ${after.fades})`)
        }
        backHomePending = !done.has('home')
      }
    } else if (backHomePending && !(st.screen === 'card' && want)) {
      const ms = await shown(page, 'apartment')
      check(ms !== null && ms < LIMIT, `after the choice (${st.screen}) the view is back home in ${ms === null ? 'never' : Math.round(ms) + ' ms'}`)
      if (ms !== null) durations.push(ms)
      await sleep(700)
      check((await status(page)).view === 'apartment', '04-back-home.png: view is the apartment')
      await page.screenshot({ path: `${OUT}/04-back-home.png` })
      done.add('home')
      backHomePending = false
    } else if (st.screen === 'card' && !want && !done.has('none') && st.view === 'apartment' && !st.fading) {
      await sleep(700)
      const now = await status(page)
      check(now.fades === st.fades && now.view === 'apartment', `card ${st.current} (${ICON[st.current]}, unmapped): no fade started, view stays the apartment`)
      await page.screenshot({ path: `${OUT}/05-no-scene.png` })
      done.add('none')
    }
    await press(page)
    await sleep(st.screen === 'evening' ? 80 : 40)
  }
  const frames = await page.evaluate(() => window.__frames)
  await page.context().close()
  return frames
}

try {
  for (const seed of [12, 4242, 77, 31]) {
    if (done.size >= 5 && reactionOverScene) break
    await solo(seed)
  }
  // Separate pass for the blank-frame check: reading the WebGL frame back every frame slows a software-GL browser,
  // so it would distort the timings above. Six view changes are sampled frame by frame.
  const frames = await solo(12, true)
  for (const k of ['microbus', 'market', 'clinic', 'home', 'none']) check(done.has(k), `shot taken: ${k}`)
  check(reactionOverScene, 'a family line bubble (story 004) showed over a situation scene')
  const worst = frames.reduce((m, f) => (f.sd < m.sd ? f : m), { sd: Infinity, mean: 0 })
  const darkest = frames.reduce((m, f) => Math.min(m, f.mean), Infinity)
  check(frames.length >= 6 && frames.every(f => f.sd > 3 && f.mean > 15),
    `no blank frame during fades: ${frames.length} frames sampled, lowest spread ${worst.sd.toFixed(1)}, darkest mean ${darkest.toFixed(1)} (blank = spread <= 3 or mean <= 15 of 255)`)
  const max = Math.max(...durations)
  check(durations.length >= 4 && max < LIMIT, `every view change under ${LIMIT} ms: ${durations.length} changes, min ${Math.round(Math.min(...durations))} / median ${Math.round(durations.sort((x, y) => x - y)[durations.length >> 1])} / max ${Math.round(max)} ms`)

  // Information only: the first commute card under 4x CPU throttling (a rough mid-range-phone stand-in).
  const slow = await phone('/?seed=12', 4)
  await waitReady(slow)
  await slow.click('[data-act=seed]')
  for (let i = 0; i < 400; i++) {
    const st = await status(slow)
    const want = st.screen === 'card' ? sceneFor(st.current) : null
    if (want) { const ms = await shown(slow, want); info(`4x CPU throttle: ${st.current} -> ${want} in ${ms === null ? 'never' : Math.round(ms) + ' ms'}`); break }
    await press(slow)
    await sleep(80)
  }
  await slow.context().close()

  // Leak check: the same views over and over must not grow GPU geometries, textures or shader programs. A desktop
  // context (high quality, bloom on) also exercises the bloom composer that every switch used to rebuild.
  const lp = await phone('/?seed=12', 1, false)
  await waitReady(lp)
  // Test setup: the street traffic uploads its textures the first time a vehicle drives past, at a random moment.
  // Show every vehicle for a moment first so that one-time upload is in the baseline, not counted as growth.
  await lp.evaluate(() => window.__game.scene.home.vehicles.forEach(v => { v.obj.visible = true }))
  await sleep(400)
  await lp.evaluate(() => window.__game.scene.home.vehicles.forEach(v => { v.obj.visible = v.active }))
  const cycle = async rounds => {
    for (let i = 0; i < rounds; i++) {
      for (const [icon, to] of [['microbus', 'microbus'], ['food', 'market'], ['pill', 'clinic'], [null, 'apartment']]) {
        await lp.evaluate(([ic]) => window.__game.scene.setSituation(ic, ic === 'pill' ? 'teta' : null), [icon])
        await shown(lp, to)
        await sleep(60)
      }
    }
    await sleep(300)
    return lp.evaluate(() => {
      const r = window.__game.scene.renderer
      return { geometries: r.gl.info.memory.geometries, textures: r.gl.info.memory.textures, programs: r.gl.info.programs.length, bloom: r.preset.bloom }
    })
  }
  // Three windows: a one-time lazy upload (e.g. a street vehicle first passing the window) may land in the first
  // stretch; a leak grows with every switch, so the last 20 switches must add nothing.
  const first = await cycle(1)
  const mid = await cycle(5)
  const later = await cycle(5)
  const fmt = k => `${first[k]} -> ${mid[k]} -> ${later[k]}`
  info(`GPU memory after 4 / 24 / 44 switches (bloom ${first.bloom ? 'on' : 'off'}): geometries ${fmt('geometries')}, textures ${fmt('textures')}, programs ${fmt('programs')}`)
  check(later.geometries <= mid.geometries && later.textures <= mid.textures && later.programs <= mid.programs && later.programs <= first.programs,
    `no GPU growth over the last 20 switches: geometries ${mid.geometries} -> ${later.geometries}, textures ${mid.textures} -> ${later.textures}, programs ${mid.programs} -> ${later.programs}`)
  await lp.context().close()

  // A phone in a live room reuses the same view: it switches scenes too.
  const room = await post('/api/rooms')
  const rp = await phone(`/?room=${room.code}`)
  await rp.waitForSelector('#room-name', { timeout: 20000 })
  await rp.fill('#room-name', 'ليلى')
  await rp.keyboard.press('Enter')
  await sleep(800)
  await post(`/api/rooms/${room.code}/start`, { hostToken: room.hostToken })
  await rp.waitForFunction(() => window.game?.state?.day >= 1, null, { timeout: 15000 })
  check(await waitReady(rp), 'room phone: scenes preloaded')
  let roomOk = false
  for (let i = 0; i < 600 && !roomOk; i++) {
    const st = await status(rp)
    const want = st.screen === 'card' ? sceneFor(st.current) : null
    if (want) {
      const ms = await shown(rp, want)
      check(ms !== null && ms < LIMIT, `room phone: ${st.current} -> ${want} in ${ms === null ? 'never' : Math.round(ms) + ' ms'}`)
      await sleep(700)
      await rp.screenshot({ path: `${OUT}/06-room-scene.png` })
      roomOk = true
      break
    }
    await press(rp)
    await sleep(st.screen === 'evening' ? 120 : 40)
  }
  check(roomOk, 'room phone reached a mapped card and switched scene')
  await rp.context().close()
} finally { await browser.close(); await close() }
check(errors.length === 0, `no console errors, page errors or failed requests ${errors.slice(0, 5).join(' | ')}`)
console.log(`${failures ? 'FAIL' : 'PASS'}: story 005 checks (${failures} failed)`)
process.exit(failures ? 1 : 0)
