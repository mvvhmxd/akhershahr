// Two phones play a room month; captures the end-screen room board live and final. Usage: node scripts/rooms-phone-board.mjs <baseUrl> <outDir>
import { chromium } from 'playwright'
const [, , base, out] = process.argv
const b = await chromium.launch(); const errs = []
const mk = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); return p }
const vis = (p, sel) => p.locator(sel + ':visible').first()
const scr = p => p.evaluate(() => document.querySelector('#ui')?.dataset.screen)
const step = p => p.evaluate(() => { const b = document.querySelector('[data-opt]:not([disabled])') ?? document.querySelector('[data-primary]'); if (b instanceof HTMLElement) b.click() })
const A = await mk()
await A.goto(base + '/', { waitUntil: 'networkidle' }); await A.waitForTimeout(2000)
await vis(A, '[data-act="multi"]').click(); await vis(A, '[data-act="open-room"]').click()
await A.waitForURL(u => /room=/.test(u.search)); const code = new URL(A.url()).searchParams.get('room')
await A.fill('#room-name', 'محمود'); await A.locator('[data-form="join"] button').click(); await A.waitForSelector('[data-act="room-start"]')
const B = await mk()
await B.goto(base + '/?room=' + code, { waitUntil: 'networkidle' }); await B.fill('#room-name', 'سارة'); await B.locator('[data-form="join"] button').click(); await B.waitForSelector('.room-count')
await A.waitForTimeout(800); await A.locator('[data-act="room-start"]').click()
await A.waitForFunction(() => document.querySelector('#ui')?.dataset.screen === 'morning'); await B.waitForFunction(() => document.querySelector('#ui')?.dataset.screen === 'morning')
// A plays to the end; B only plays a few steps (still playing)
for (let i = 0; i < 900 && (await scr(A)) !== 'end'; i++) { await step(A); await A.waitForTimeout(120) }
for (let i = 0; i < 12; i++) { await step(B); await B.waitForTimeout(150) }
console.log('A screen:', await scr(A))
await A.waitForTimeout(2500)
await A.evaluate(() => document.querySelector('.room-board')?.scrollIntoView({ block: 'center' }))
await A.screenshot({ path: out + '/09-phone-board-live.png' })
console.log('A board live:', (await A.locator('.room-board').innerText()).replace(/\s+/g, ' '))
for (let i = 0; i < 900 && (await scr(B)) !== 'end'; i++) { await step(B); await B.waitForTimeout(120) }
console.log('B screen:', await scr(B)); await A.waitForTimeout(3000)
await A.evaluate(() => document.querySelector('.room-board')?.scrollIntoView({ block: 'center' }))
await A.screenshot({ path: out + '/10-phone-board-final.png' })
console.log('A board final:', (await A.locator('.room-board').innerText()).replace(/\s+/g, ' '))
console.log('page errors:', errs.length, errs.slice(0, 3))
await b.close()
