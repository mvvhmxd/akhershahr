// Dev-only preview of the host building (not bundled: vite build only follows index.html).
// /scripts/preview/building.html?lit=1,2,3&panel=right|left|none&focus=3&money=2&t=4&flick=3
import { Renderer, suggestQuality } from '../../src/engine/renderer'
import { Building, type PanelSide } from '../../src/scene/building'

const q = new URLSearchParams(location.search)
const nums = (k: string) => (q.get(k) ?? '').split(',').filter(Boolean).map(Number)
const renderer = new Renderer(document.querySelector<HTMLCanvasElement>('#game')!, suggestQuality())
const b = new Building(renderer)
const side = (q.get('panel') ?? 'none') as PanelSide
if (side !== 'none') { const d = document.createElement('div'); d.className = 'panel'; d.style[side] = '0'; document.body.append(d) }
await b.load()
await (b as unknown as { extras: Promise<void> | null }).extras
b.setPanel(side)
const money = nums('money')
for (const f of nums('lit')) { b.setFloor(f, 1, { money: money.includes(f) }); b.snapFloor(f) }
for (const f of nums('flick')) b.setFloor(f, 1, { flicker: true, money: money.includes(f) })
const focus = q.get('focus')
if (focus) b.focus(Number(focus))
const t = Number(q.get('t') ?? 3)
for (let i = 0; i < t * 60; i++) b.update(1 / 60)
b.render()
;(window as unknown as { __ready: boolean; __b: Building }).__ready = true
;(window as unknown as { __b: Building }).__b = b
let last = performance.now()
const loop = () => { const now = performance.now(); b.update(Math.min(0.05, (now - last) / 1000)); last = now; b.render(); if (!q.get('still')) requestAnimationFrame(loop) }
if (!q.get('still')) requestAnimationFrame(loop)
