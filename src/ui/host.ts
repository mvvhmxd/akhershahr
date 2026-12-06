// Host screen for live rooms (story 002, part B). Opened with ?host=1 on a laptop or projector.
// Opens a room, shows the building with a QR code, moves families in as phones join, shows
// standings between days and the final reveal. Protocol: server/PROTOCOL.md.
import qrcode from 'qrcode-generator'
import { HOST_CONFIG as C } from '../game/hostConfig'
import type { RoomPlayer, RoomState } from '../net/roomClient'
import type { Building, PanelSide } from '../scene/building'
import type { Lang } from '../sim/types'
import { loadSave, writeSave } from '../store'
import { esc, num, t } from './strings'

const HOST_KEY = 'akhershahr.host.v1'

/** What survives a host reload: the room and its secret token (sessionStorage only, never the URL). */
type HostSession = { code: string; hostToken: string }

function loadHostSession(): HostSession | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(HOST_KEY) ?? 'null') as Partial<HostSession> | null
    return s && typeof s.code === 'string' && typeof s.hostToken === 'string' ? { code: s.code, hostToken: s.hostToken } : null
  } catch { return null }
}
function saveHostSession(s: HostSession | null): void {
  try { if (s) sessionStorage.setItem(HOST_KEY, JSON.stringify(s)); else sessionStorage.removeItem(HOST_KEY) } catch { /* private mode */ }
}

/** The phone join address encoded in the QR code. */
export function joinUrl(code: string): string {
  return `${location.origin}${location.pathname}?room=${code}`
}

/** SVG markup of a QR code for `text` (dark modules as one path). */
export function qrSvg(text: string): string {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  const m = 2
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + m * 2} ${n + m * 2}" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#2b2622"/></svg>`
}

type MoveIn = { id: string; floor: number; t: number; speed: number; lit: boolean }

/**
 * The host screen. Owns the room session, the event stream, the 3D building (when WebGL works)
 * and the HTML panel. Every server event is a full snapshot, so rendering is idempotent:
 * only new player ids animate, and the reveal starts once on the change to `finished`.
 */
export class HostScreen {
  /** The latest room snapshot, or null before a room is open. */
  state: RoomState | null = null
  private lang: Lang
  private session: HostSession | null = loadHostSession()
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private es: EventSource | null = null
  private link = true
  private error = ''
  private busy = false
  private known = new Set<string>()
  private shown = new Set<string>()
  private queue: MoveIn[] = []
  private moving: MoveIn | null = null
  private movedIn = 0
  private reveal: { t: number; order: RoomPlayer[]; lit: number; done: boolean } | null = null
  private armedUntil = 0
  private tags: HTMLElement[] = []
  private el: { panel: HTMLElement; labels: HTMLElement; banner: HTMLElement; winner: HTMLElement; link: HTMLElement; lang: HTMLButtonElement; brand: HTMLElement }

  constructor(private root: HTMLElement, private building: Building | null) {
    this.lang = loadSave().lang
    root.className = 'host'
    root.innerHTML = `
      <div class="host-labels"></div>
      <div class="host-winner" hidden></div>
      <div class="host-banner" hidden></div>
      <aside class="host-panel"></aside>
      <div class="host-top"><span class="host-link"></span><span class="host-brand"></span><button class="icon-btn lang-btn" data-act="lang"></button></div>`
    const q = (s: string) => root.querySelector(s) as HTMLElement
    this.el = {
      panel: q('.host-panel'), labels: q('.host-labels'), banner: q('.host-banner'), winner: q('.host-winner'),
      link: q('.host-link'), lang: q('[data-act="lang"]') as HTMLButtonElement, brand: q('.host-brand'),
    }
    for (let f = 1; f <= C.floors; f++) {
      const tag = document.createElement('div')
      tag.className = 'floor-tag'
      this.el.labels.append(tag)
      this.tags.push(tag)
    }
    root.addEventListener('click', e => this.onClick(e))
    root.dataset.phase = 'none'
    root.dataset.movedIn = '0'
    root.dataset.reveal = 'idle'
    this.applyLang()
    if (this.session) void this.resume(this.session)
  }

  /** Advances animations by `dt` seconds and places the floor labels. */
  frame(dt: number): void {
    this.stepMoveIn(dt)
    this.stepReveal(dt)
    if (this.armedUntil && performance.now() > this.armedUntil) { this.armedUntil = 0; this.renderPanel() }
    const b = this.building
    if (!b) return
    b.update(dt)
    const w = innerWidth
    const h = innerHeight
    this.tags.forEach((tag, i) => {
      if (!tag.classList.contains('on')) return
      const p = b.screenOf(i + 1, w, h)
      tag.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(${Math.min(1.25, Math.max(0.85, p.scale * 0.55)).toFixed(3)})`
    })
    b.render()
  }

  // ─── room lifecycle ─────────────────────────────────────────────────────
  private async open(): Promise<void> {
    if (this.busy) return
    this.busy = true
    this.error = ''
    this.renderPanel()
    try {
      const res = await fetch('/api/rooms', { method: 'POST' })
      if (!res.ok) throw new Error(String(res.status))
      const r = await res.json() as { code: string; hostToken: string }
      this.session = { code: r.code, hostToken: r.hostToken }
      saveHostSession(this.session)
      this.listen(r.code)
    } catch (err) {
      console.warn('Opening a room failed', err)
      this.error = t('hostOpenFailed', this.lang)
    }
    this.busy = false
    this.renderPanel()
  }

  private async resume(s: HostSession): Promise<void> {
    try {
      const res = await fetch(`/api/rooms/${s.code}`)
      if (res.status === 404) { this.reset(t('roomNotFound', this.lang)); return }
      if (!res.ok) throw new Error(String(res.status))
      if (this.session !== s) return // a new room was opened meanwhile
      this.listen(s.code)
    } catch (err) {
      console.warn('Resuming the room failed', err)
      this.error = t('roomNetwork', this.lang)
      this.renderPanel()
      // Server cold start or redeploy: keep trying until it answers or the host opens a new room.
      clearTimeout(this.retryTimer)
      this.retryTimer = setTimeout(() => { if (this.session === s) void this.resume(s) }, 3000)
    }
  }

  private listen(code: string): void {
    this.es?.close()
    const es = new EventSource(`/api/rooms/${code}/events`)
    this.es = es
    es.addEventListener('state', e => {
      this.setLink(true)
      try { this.onState(JSON.parse((e as MessageEvent<string>).data) as RoomState) } catch (err) { console.warn('Bad room state', err) }
    })
    es.onerror = () => {
      this.setLink(false)
      // A closed stream means the server answered with an error (room expired or server restarted).
      if (es.readyState === EventSource.CLOSED && this.session) void this.resume(this.session)
    }
  }

  private reset(message = ''): void {
    clearTimeout(this.retryTimer)
    this.es?.close()
    this.es = null
    this.session = null
    saveHostSession(null)
    this.state = null
    this.known.clear()
    this.shown.clear()
    this.queue = []
    this.moving = null
    this.movedIn = 0
    this.reveal = null
    this.error = message
    this.building?.focus(null)
    for (let f = 1; f <= C.floors; f++) this.building?.setFloor(f, 0)
    this.root.dataset.phase = 'none'
    this.root.dataset.reveal = 'idle'
    this.root.dataset.movedIn = '0'
    this.el.winner.hidden = true
    this.el.banner.hidden = true
    this.renderAll()
  }

  private async command(action: 'start' | 'finish'): Promise<void> {
    const s = this.session
    if (!s || this.busy) return
    this.busy = true
    this.error = ''
    try {
      const res = await fetch(`/api/rooms/${s.code}/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hostToken: s.hostToken }) })
      if (res.status === 403) this.error = t('hostBadToken', this.lang)
      else if (res.status === 404) { this.busy = false; this.reset(t('roomNotFound', this.lang)); return }
      else if (res.ok) this.onState(await res.json() as RoomState)
    } catch (err) {
      console.warn(`Room ${action} failed`, err)
      this.error = t('roomNetwork', this.lang)
    }
    this.busy = false
    this.renderPanel()
  }

  // ─── snapshots ──────────────────────────────────────────────────────────
  private onState(s: RoomState): void {
    const first = this.state === null
    const prevPhase = this.state?.phase
    this.state = s
    this.root.dataset.phase = s.phase
    for (const p of s.players) {
      if (this.known.has(p.id)) continue
      this.known.add(p.id)
      if (first || s.phase !== 'lobby') this.showNow(p)
      else this.queue.push({ id: p.id, floor: p.floor, t: 0, speed: 1, lit: false })
    }
    if (s.phase === 'finished' && prevPhase !== 'finished') this.startReveal(s)
    this.applyLights()
    this.renderAll()
  }

  /** A family that is already in (host reload, or joined after the lobby): no animation. */
  private showNow(p: RoomPlayer): void {
    this.shown.add(p.id)
    this.movedIn++
    this.root.dataset.movedIn = String(this.movedIn)
    this.building?.setFloor(p.floor, 1)
    this.building?.snapFloor(p.floor)
  }

  private applyLights(): void {
    const s = this.state
    if (!s || this.reveal) return
    for (const p of s.players) {
      if (!this.shown.has(p.id)) continue
      this.building?.setFloor(p.floor, p.connected ? 1 : C.dimLevel)
    }
  }

  private stepMoveIn(dt: number): void {
    if (!this.moving && this.queue.length) {
      const m = this.queue.shift()!
      m.speed = this.queue.length + 1 >= C.rushQueue ? C.rush : 1
      this.moving = m
      this.building?.focus(m.floor, m.speed)
      const p = this.player(m.id)
      if (p) {
        this.el.banner.hidden = false
        this.el.banner.innerHTML = `<span>${esc(t('hostMoveIn', this.lang, { name: p.name, n: p.floor }))}</span>`
      }
    }
    const m = this.moving
    if (!m) return
    m.t += dt * m.speed
    const mi = C.moveIn
    if (!m.lit && m.t >= mi.lightAt) {
      m.lit = true
      this.shown.add(m.id)
      const p = this.player(m.id)
      this.building?.setFloor(m.floor, p && !p.connected ? C.dimLevel : 1, { flicker: true })
      this.renderTags()
    }
    if (m.t >= mi.zoomIn + mi.hold) this.building?.focus(null, m.speed)
    if (m.t >= mi.zoomIn + mi.hold + mi.zoomOut) {
      this.moving = null
      this.movedIn++
      this.root.dataset.movedIn = String(this.movedIn)
      if (!this.queue.length) this.el.banner.hidden = true
    }
  }

  // ─── final reveal ───────────────────────────────────────────────────────
  private startReveal(s: RoomState): void {
    // Everyone still queued moves in at once; the reveal owns the lights from here.
    for (const m of this.queue) this.shown.add(m.id)
    if (this.moving) this.shown.add(this.moving.id)
    this.queue = []
    this.moving = null
    this.el.banner.hidden = true
    const order = s.standings.map(id => s.players.find(p => p.id === id)).filter((p): p is RoomPlayer => !!p).reverse()
    this.reveal = { t: 0, order, lit: 0, done: order.length === 0 }
    this.root.dataset.reveal = order.length ? 'running' : 'done'
    for (const p of s.players) this.building?.setFloor(p.floor, C.revealDark)
    this.building?.focus(null)
  }

  private stepReveal(dt: number): void {
    const r = this.reveal
    if (!r || r.done) return
    r.t += dt
    const R = C.reveal
    const due = Math.min(r.order.length, Math.floor((r.t - R.delay) / R.step) + 1)
    while (r.lit < due) {
      const p = r.order[r.lit++]
      const winner = r.lit === r.order.length
      this.building?.setFloor(p.floor, 1, { money: winner, flicker: true })
      if (winner) {
        this.building?.focus(p.floor, 0.7)
        this.el.winner.hidden = false
        this.el.winner.innerHTML = `<small>${esc(t('hostTop', this.lang))}</small><b>${esc(p.name)}</b><span>${esc(score(p.total, this.lang))} ${esc(t('hostPts', this.lang))}</span>`
      }
      this.renderTags()
    }
    if (r.lit === r.order.length && r.t >= R.delay + (r.order.length - 1) * R.step + R.winnerHold) {
      r.done = true
      this.root.dataset.reveal = 'done'
      this.building?.focus(null, 0.7)
      this.renderAll()
    }
  }

  /** Re-frames after the screen turns between portrait and landscape. */
  relayout(): void {
    this.renderAll()
  }

  // ─── rendering ──────────────────────────────────────────────────────────
  private renderAll(): void {
    const full = this.state?.phase === 'finished' && !this.reveal?.done
    this.root.classList.toggle('full', full)
    // Portrait (a phone or a tall screen): the panel is a card along the bottom, so the building is framed above it.
    const side: PanelSide = full || portrait() ? 'none' : this.lang === 'ar' ? 'right' : 'left'
    this.building?.setPanel(side)
    this.renderPanel()
    this.renderTags()
  }

  private renderTags(): void {
    const s = this.state
    const L = this.lang
    const rankOf = new Map<string, number>()
    s?.standings.forEach((id, i) => rankOf.set(id, i + 1))
    const r = this.reveal
    const revealed = new Set(r ? r.order.slice(0, r.lit).map(p => p.id) : [])
    const winnerId = r && r.lit === r.order.length ? r.order[r.order.length - 1]?.id : undefined
    this.tags.forEach((tag, i) => {
      const p = s?.players.find(x => x.floor === i + 1)
      const on = !!p && this.shown.has(p.id) && (!r || revealed.has(p.id))
      tag.classList.toggle('on', on)
      if (!p) { tag.textContent = ''; return }
      tag.classList.toggle('off', !p.connected && !r)
      tag.classList.toggle('win', p.id === winnerId)
      const rank = r && p.ranked ? `<i class="rk">${esc(num(rankOf.get(p.id) ?? 0, L))}</i>` : ''
      tag.innerHTML = `${rank}<bdi>${esc(p.name)}</bdi>`
    })
  }

  private renderPanel(): void {
    const s = this.state
    const L = this.lang
    const err = this.error ? `<p class="host-error" role="alert">${esc(this.error)}</p>` : ''
    let html: string
    if (!s) {
      html = `<div class="host-center">
        <h1>${esc(t('title', L))}</h1>
        <p class="host-intro">${esc(t('hostIntro', L))}</p>
        ${this.session ? `<p class="host-intro">${esc(t('connecting', L))}</p>` : `<button class="btn primary" data-act="open" ${this.busy ? 'disabled' : ''}>${esc(t('hostOpen', L))}</button>
        <button class="btn ghost" data-act="solo">${esc(t('playAlone', L))}</button>`}
        ${err}</div>`
    } else if (s.phase === 'lobby') {
      const url = `${location.host}${location.pathname}`.replace(/\/$/, '')
      const names = s.players.filter(p => this.shown.has(p.id)).map(p => `<span>${esc(p.name)}</span>`).join('')
      html = `<p class="eyebrow">${esc(t('roomEyebrow', L, { code: s.code }))}</p>
        <p class="host-scan">${esc(t('hostScan', L))}</p>
        <div class="host-code" aria-label="room code">${esc(s.code)}</div>
        <p class="host-url">${esc(t('hostOrOpen', L))} <bdi dir="ltr">${esc(url)}</bdi></p>
        <p class="host-count">${esc(s.players.length ? t('hostFamilies', L, { n: s.players.length, max: C.floors }) : t('hostWaiting', L))}</p>
        <div class="host-names">${names}</div>
        ${err}
        <div class="host-actions"><button class="btn primary" data-act="start" ${s.players.length && !this.busy ? '' : 'disabled'}>${esc(t('hostStart', L))}</button></div>`
    } else if (s.phase === 'running') {
      const armed = this.armedUntil > 0
      html = `<h2>${esc(t('hostStandings', L))}</h2>
        <p class="eyebrow">${esc(t('roomEyebrow', L, { code: s.code }))}</p>
        ${this.standingsHtml(s)}
        ${err}
        <div class="host-actions"><button class="btn${armed ? ' armed' : ''}" data-act="finish" ${this.busy ? 'disabled' : ''}>${esc(t(armed ? 'hostSure' : 'hostFinish', L))}</button></div>`
    } else {
      html = `<h2>${esc(t('hostFinal', L))}</h2>
        <p class="eyebrow">${esc(t('roomEyebrow', L, { code: s.code }))}</p>
        ${this.standingsHtml(s)}
        ${err}
        <div class="host-actions"><button class="btn ghost" data-act="new">${esc(t('hostNewRoom', L))}</button></div>`
    }
    this.el.panel.innerHTML = html
  }

  /** Rows in the server's `standings` order: ranked players first (rent tier at their bottom), then unranked, greyed. */
  private standingsHtml(s: RoomState): string {
    const L = this.lang
    const rows: string[] = []
    let rank = 0
    let sepDone = false
    for (const id of s.standings) {
      const p = s.players.find(x => x.id === id)
      if (!p) continue
      if (!p.ranked && !sepDone) { sepDone = true; rows.push(`<p class="host-sep">${esc(t('scoreUnranked', L))}</p>`) }
      if (p.ranked) rank++
      const cls = ['host-row', p.ranked ? '' : 'unranked', p.ranked && p.tier === 'rent' ? 'rent' : '', p.connected ? '' : 'off', p.ranked && rank === 1 && p.tier !== 'rent' && p.day > 0 ? 'first' : ''].filter(Boolean).join(' ')
      const stopped = s.phase === 'finished' && !p.ended && p.tier !== 'rent'
      const day = p.ended ? t('hostDone', L) : p.day > 0 ? t('hostDay', L, { d: p.day }) : t('hostNotYet', L)
      const tags = (p.tier === 'rent' ? `<span class="tag rent">${esc(t('hostRent', L))}</span>` : '') + (stopped ? `<span class="tag off">${esc(t('hostStopped', L, { d: p.day }))}</span>` : '') + (p.connected ? '' : `<span class="tag off">${esc(t('hostOffline', L))}</span>`)
      const bar = (key: 'health' | 'morale' | 'education') => {
        const v = Math.max(0, Math.min(100, p.stats[key]))
        const lvl = v < 25 ? ' low' : v < 50 ? ' mid' : ''
        return `<span class="bar${lvl}" title="${esc(t(key, L))} ${esc(num(v, L))}" aria-label="${esc(t(key, L))} ${esc(num(v, L))}"><i style="inline-size:${v}%"></i></span>`
      }
      rows.push(`<div class="${cls}">
        <span class="rank">${p.ranked ? esc(num(rank, L)) : '·'}</span>
        <span class="host-who"><b>${esc(p.name)}</b><small>${esc(t('yourFloor', L, { n: p.floor }))}${tags}</small></span>
        <span class="day">${esc(day)}</span>
        <span class="bars">${bar('health')}${bar('morale')}${bar('education')}</span>
        <span class="total">${esc(score(p.total, L))}</span></div>`)
    }
    return `<div class="host-list">${rows.join('')}</div>`
  }

  private setLink(up: boolean): void {
    if (this.link === up) return
    this.link = up
    this.el.link.textContent = up ? '' : t('connecting', this.lang)
  }

  private applyLang(): void {
    const L = this.lang
    document.documentElement.lang = L
    document.documentElement.dir = L === 'ar' ? 'rtl' : 'ltr'
    document.title = `${t('title', L)} · ${t('hostOpen', L)}`
    this.el.lang.textContent = t('language', L)
    this.el.brand.textContent = t('title', L)
    this.el.link.textContent = this.link ? '' : t('connecting', L)
    this.renderAll()
    if (this.reveal?.done === false && this.el.winner.hidden === false) {
      const w = this.reveal.order[this.reveal.order.length - 1]
      if (w) this.el.winner.innerHTML = `<small>${esc(t('hostTop', L))}</small><b>${esc(w.name)}</b><span>${esc(score(w.total, L))} ${esc(t('hostPts', L))}</span>`
    }
  }

  private onClick(e: Event): void {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act
    if (!act) return
    if (act === 'lang') {
      this.lang = this.lang === 'ar' ? 'en' : 'ar'
      writeSave({ ...loadSave(), lang: this.lang })
      this.applyLang()
    } else if (act === 'open') void this.open()
    else if (act === 'start') void this.command('start')
    else if (act === 'finish') {
      if (this.armedUntil > performance.now()) { this.armedUntil = 0; void this.command('finish') }
      else { this.armedUntil = performance.now() + C.finishArm * 1000; this.renderPanel() }
    } else if (act === 'new') this.reset()
    else if (act === 'solo') location.href = location.pathname
  }

  private player(id: string): RoomPlayer | undefined {
    return this.state?.players.find(p => p.id === id)
  }
}

/**
 * Boots the host screen: builds the 3D building (falls back to the panel alone without WebGL),
 * starts the frame loop and exposes `window.__host` for the screenshot script.
 */
export async function startHost(progress: (p: number) => void): Promise<HostScreen> {
  document.body.classList.add('host')
  // Keep a projector laptop from sleeping during the room.
  const wake = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {}) }
  wake(); document.addEventListener('visibilitychange', wake)
  const root = document.createElement('div')
  document.body.append(root)
  let building: Building | null = null
  try {
    const [{ Renderer, suggestQuality }, { Building }] = await Promise.all([import('../engine/renderer'), import('../scene/building')])
    building = new Building(new Renderer(document.querySelector<HTMLCanvasElement>('#game')!, suggestQuality()))
    progress(0.7)
    await Promise.race([building.load(), new Promise(r => setTimeout(r, 8000))])
  } catch (err) {
    console.warn('3D building unavailable', err)
    document.body.classList.add('no-3d')
  }
  const host = new HostScreen(root, building)
  let last = performance.now()
  let wasTall = portrait()
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    host.frame(dt)
    if (building) {
      const tall = portrait()
      if (tall !== wasTall) { wasTall = tall; host.relayout() }
      // In portrait, frame the building in the strip above the panel card (whole screen once the panel hides for the reveal).
      const panel = root.querySelector<HTMLElement>('.host-panel')
      const top = panel && !root.classList.contains('full') ? panel.getBoundingClientRect().top : innerHeight
      building.setFreeRect(tall ? { x: 0, y: 0, w: innerWidth, h: Math.max(160, top - 8) } : null)
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  ;(window as unknown as { __host: HostScreen }).__host = host
  return host
}

/** True when the screen is taller than wide (a phone held upright): the host panel moves to the bottom. */
function portrait(): boolean {
  return innerHeight > innerWidth
}

/** A score with the same sign convention as the game's money: a true minus sign before the digits. */
function score(n: number, lang: Lang): string {
  return `${n < 0 ? '−' : ''}${num(Math.abs(n), lang)}`
}
