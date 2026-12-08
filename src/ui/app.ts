import type { Audio, Sfx } from '../engine/audio'
import { content } from '../content'
import situationTable from '../content/situations.json'
import credits from '../content/credits.json'
import { CONFIG } from '../game/config'
import { tuning } from '../game/tuning'
import type { Mood, Reaction } from '../scene/apartment'
import { classifyFeatures, features, setWeekStyle, weekOf } from '../sim/profile'
import { cardById, choose, createRun, currentView, endDay, net, nextDay, normalizeSeed, price, startCards, totalDebt } from '../sim/engine'
import type { CardView, Lang, LedgerLine, Member, RunState, StatKey, Text } from '../sim/types'
import { STATS } from '../sim/types'
import { scoreRun } from '../sim/score'
import { defaultSave, loadSave, writeSave, type Saved } from '../store'
import { RoomClient, RoomRequestError, createRoom, loadHostToken, loadSession, roomCodeFromUrl, saveHostToken, saveSession, type RoomState } from '../net/roomClient'
import { eveningSpeaker, fallbackEvening, fallbackLetter, fallbackReaction, getLine, isHardChoice, REACTIONS_PER_DAY, type Line, type LineContext, type LineKind } from '../ai/familyVoice'
import { icon } from './icons'
import { shareResult } from './share'
import { dateLine, esc, fill, money, num, t, WHO, type UiKey } from './strings'

/** What the UI needs from the 3D apartment. The scene may arrive late or not at all. */
export type SceneHooks = {
  setMood(mood: Mood): void
  setDay(day: number, meter: number, low: boolean): void
  focus(who: Member | null): void
  react(who: Member, kind: Reaction): void
  setFreeRect(rect: { x: number; y: number; w: number; h: number }): void
  /** The card on show (icon, who it is about) or null: a mapped icon moves the view into its situation scene (story 005). */
  setSituation(icon: string | null, who: Member | null, cardId?: string | null): void
}

type Screen = 'join' | 'wait' | 'title' | 'multi' | 'morning' | 'card' | 'note' | 'evening' | 'end' | 'menu' | 'credits'
type Note = { title: Text; choice: Text | null; note: Text | null; spent: number; gained: number; deltas: Record<StatKey, number> }

const KIND_LABEL: Record<string, Text> = {
  shock: { ar: 'مفاجأة', en: 'Shock' },
  good: { ar: 'خبر حلو', en: 'Good news' },
  zero: { ar: 'إنذار', en: 'Warning' },
  borrow: { ar: 'سلف', en: 'Borrowing' },
}

export class App {
  private save: Saved
  /** A room open or start request is in flight (blocks double taps). */
  private opening = false
  private screen: Screen = 'title'
  private back: Screen = 'title'
  private note: Note | null = null
  private scene: SceneHooks | null = null
  private shownMoney = 0
  private moneyFrom = 0
  private moneyTo = 0
  private moneyT = 1
  private tickTimer = 0
  private urlSeed: number | null
  private loadText = ''
  private loadFrac = 0
  private loadFailed = false
  private toastTimer = 0
  private busy = false
  /** Live-room state; null in solo play (no ?room= in the address). */
  private reading = false
  private room: { code: string; client: RoomClient; joined: boolean; joining: boolean; link: boolean; error: string; draft: string; players: number } | null = null
  /**
   * Family-voice lines (story 004), UI state only: never saved, never read by the sim. Rendered at once with the scripted
   * text; a live AI line swaps in (with a tag) if it arrives within the timeout. The game never waits on it.
   */
  private lines = new Map<string, Line>()
  private asked = new Set<string>()
  /** Bumped by every new or restarted month; a reply from an older generation is dropped. */
  private runGen = 0
  private reaction: { speaker: string; day: number; title: Text; label: Text; vars: Record<string, number>; hard: boolean } | null = null
  private reactCount = { day: 0, n: 0 }
  onRetryLoad?: () => void

  private el: {
    hud: HTMLElement; money: HTMLElement; day: HTMLElement; stats: HTMLElement; sheet: HTMLElement
    lang: HTMLButtonElement; mute: HTMLButtonElement; menu: HTMLButtonElement; toast: HTMLElement; chip: HTMLElement
  }

  constructor(private root: HTMLElement, private audio: Audio) {
    this.save = loadSave()
    this.urlSeed = normalizeSeed(new URLSearchParams(location.search).get('seed'))
    audio.setMuted(this.save.muted)
    root.innerHTML = `
      <header class="hud" hidden>
        <div class="hud-row">
          <button class="icon-btn" data-act="menu" aria-label="menu"><span class="burger"></span></button>
          <div class="day-line" aria-live="polite"></div>
          <button class="icon-btn lang-btn" data-act="lang"></button>
          <button class="icon-btn" data-act="mute"></button>
        </div>
        <div class="money" aria-live="polite"><span class="money-num">0</span></div>
        <div class="stats"></div>
      </header>
      <section class="sheet" role="dialog" aria-modal="false"></section>
      <div class="toast" role="status" hidden></div>
      <div class="room-chip" hidden></div>`
    const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T
    this.el = {
      hud: q('.hud'), money: q('.money-num'), day: q('.day-line'), stats: q('.stats'), sheet: q('.sheet'),
      lang: q('[data-act="lang"]'), mute: q('[data-act="mute"]'), menu: q('[data-act="menu"]'), toast: q('.toast'), chip: q('.room-chip'),
    }
    root.addEventListener('click', e => this.onClick(e))
    window.addEventListener('keydown', e => this.onKey(e))
    new ResizeObserver(() => this.reportFreeRect()).observe(this.el.sheet)
    window.addEventListener('resize', () => this.reportFreeRect())
    this.applyLang()
    root.addEventListener('submit', e => this.onSubmit(e))
    const code = roomCodeFromUrl()
    if (!code) { this.route('title'); return }
    const session = loadSession(code)
    this.room = { code, client: new RoomClient(code), joined: false, joining: false, link: true, error: '', draft: session?.name ?? '', players: 0 }
    if (session) {
      this.route('wait')
      void this.joinRoom(session.name, session.playerId)
    } else this.route('join')
  }

  // ─── live room (story 002): phone side ─────────────────────────────────────
  private onSubmit(e: Event): void {
    const codeForm = (e.target as HTMLElement).closest<HTMLFormElement>('[data-form="code"]')
    if (codeForm) {
      e.preventDefault()
      const code = roomCodeFromUrl(`?room=${encodeURIComponent(String(new FormData(codeForm).get('code') ?? ''))}`)
      if (code) location.href = `${location.pathname}?room=${code}`
      else codeForm.parentElement?.querySelector<HTMLElement>('.room-error')?.removeAttribute('hidden')
      return
    }
    const form = (e.target as HTMLElement).closest<HTMLFormElement>('[data-form="join"]')
    if (!form || !this.room) return
    e.preventDefault()
    this.audio.unlock()
    const name = String(new FormData(form).get('name') ?? '').trim()
    this.room.draft = name
    // A saved player id makes a retry after a network failure a rejoin, not a second player.
    void this.joinRoom(name, loadSession(this.room.code)?.playerId)
  }

  private async joinRoom(name: string, playerId?: string): Promise<void> {
    const r = this.room
    if (!r || r.joining) return
    r.joining = true
    r.error = ''
    try {
      const j = await r.client.join(name, playerId)
      const me = j.state.players.find(p => p.id === j.playerId)
      saveSession({ code: r.code, playerId: j.playerId, name: me?.name ?? name })
      r.draft = me?.name ?? name
      r.joined = true
      r.client.onState = s => this.onRoomState(s)
      r.client.onLink = up => { r.link = up; this.updateChip() }
      this.updateChip()
      this.onRoomState(j.state)
    } catch (err) {
      r.error = err instanceof RoomRequestError ? err.error : 'network'
      this.route('join')
    } finally {
      r.joining = false
    }
  }

  /** The server pushed the room state: start, resume or keep waiting. Standings are for the host screen, not the phone. */
  private onRoomState(s: RoomState): void {
    const r = this.room
    if (!r?.joined) return
    r.players = s.players.length
    this.updateChip()
    const mine = this.run?.seed === s.seed ? this.run : null
    if (this.screen === 'end') {
      const board = this.el.sheet.querySelector('.room-board')
      if (board) board.innerHTML = this.roomBoardHtml()
      return
    }
    const waiting = this.screen === 'wait' || this.screen === 'join'
    if (!waiting) return
    if (s.phase === 'lobby') {
      const count = this.screen === 'wait' ? this.el.sheet.querySelector('.room-count') : null
      if (count) count.textContent = t('inRoom', this.lang, { n: r.players })
      else this.route('wait')
      return
    }
    if (mine) {
      this.setMoney(mine.money, false)
      this.resume()
      this.reportProgress(mine.phase === 'ended')
    } else if (s.phase === 'running') this.startMonth(s.seed)
    else this.route('wait')
  }

  /** Tells the server how this phone is doing: score from scoreRun, plus day and stats. */
  private reportProgress(ended = false): void {
    const r = this.room
    const s = this.run
    if (!r?.joined || !s || s.seed !== r.client.seed) return
    const sc = scoreRun(content, s)
    r.client.report({
      day: s.day, total: sc.total, tier: sc.tier, ranked: sc.ranked, net: net(s), ended,
      features: features(s.profile), weekStyle: lastStyle(s),
      stats: { health: Math.round(s.stats.health), morale: Math.round(s.stats.morale), education: Math.round(s.stats.education) },
    })
  }

  private updateChip(): void {
    const r = this.room
    const chip = this.el.chip
    if (!chip) return
    chip.hidden = !r?.joined
    if (!r?.joined) return
    chip.classList.toggle('off', !r.link)
    chip.textContent = t('roomChip', this.lang, { code: r.code, floor: r.client.floor })
  }

  private joinHtml(): string {
    const L = this.lang
    const r = this.room!
    const key = ({ room_not_found: 'roomNotFound', room_full: 'roomFull', already_started: 'roomStarted' } as const)[r.error as 'room_full'] ?? 'roomNetwork'
    return `
      <div class="title-top"><button class="icon-btn lang-btn" data-act="lang">${esc(t('language', L))}</button></div>
      <p class="eyebrow">${esc(t('roomEyebrow', L, { code: r.code }))}</p>
      <h2 class="sheet-title">${esc(t('joinTitle', L))}</h2>
      <p class="how">${esc(t('joinHint', L))}</p>
      <form class="join-form" data-form="join">
        <label class="field-label" for="room-name">${esc(t('yourName', L))}</label>
        <input id="room-name" class="field" name="name" maxlength="16" autocomplete="nickname" required value="${esc(r.draft)}">
        <button class="btn primary wide" type="submit" data-primary>${esc(t('joinBtn', L))}</button>
      </form>
      ${r.error ? `<p class="room-error" role="alert">${esc(t(key, L))}</p>` : ''}`
  }

  private waitHtml(): string {
    const L = this.lang
    const r = this.room!
    if (!r.joined) return `<p class="eyebrow">${esc(t('roomEyebrow', L, { code: r.code }))}</p><h2 class="sheet-title">${esc(t('connecting', L))}</h2>`
    const finished = r.client.state?.phase === 'finished'
    return `
      <p class="eyebrow">${esc(t('roomEyebrow', L, { code: r.code }))}</p>
      <h2 class="sheet-title">${esc(r.draft)}</h2>
      <p class="floor-badge">${esc(t('yourFloor', L, { n: r.client.floor }))}</p>
      ${!finished && loadHostToken(r.code) ? `
      <p class="how">${esc(t('youHost', L))}</p>
      <div class="phone-room-code" dir="ltr">${esc(r.code)}</div>
      <p class="room-count">${esc(t('inRoom', L, { n: r.players }))}</p>
      <button class="btn primary wide" data-act="room-start" data-primary>${esc(t('hostStartPhone', L))}</button>
      <p class="room-error" role="alert" hidden></p>` : `
      <p class="how">${esc(t(finished ? 'roomFinished' : 'waitHost', L))}</p>
      <p class="room-count">${esc(t('inRoom', L, { n: r.players }))}</p>`}`
  }

  // ─── public ──────────────────────────────────────────────────────────────
  get lang(): Lang { return this.save.lang }
  get run(): RunState | null { return this.save.run }
  /** Screen rectangle (CSS px) the sheet and HUD leave free; the lobby building frames itself in it. */
  freeRect: { x: number; y: number; w: number; h: number } | null = null

  /**
   * While a phone is on a room's join or waiting screen: which floors have families in them, and this
   * phone's floor (0 before it joins). The loop then shows the building instead of the apartment.
   */
  get lobby(): { lit: number[]; mine: number } | null {
    const r = this.room
    if (!r || (this.screen !== 'join' && this.screen !== 'wait')) return null
    const players = r.client.state?.players ?? []
    return { lit: players.filter(p => p.connected).map(p => p.floor), mine: r.joined ? r.client.floor : 0 }
  }

  /** The screen on show, for the game-state hook. */
  get currentScreen(): string { return this.root.dataset.screen ?? this.screen }

  /** The game-state hook's key press: the same taps a player makes, without the double-tap guard. */
  drive(code: string): void {
    this.busy = false
    if (code === 'Escape') return this.act('menu')
    const sheet = this.el.sheet
    let b: HTMLButtonElement | null = null
    const n = /^Digit([1-4])$/.exec(code)
    if (n) b = sheet.querySelectorAll<HTMLButtonElement>('[data-opt]:not([disabled])')[Number(n[1]) - 1] ?? null
    else if (code === 'Enter' || code === 'Space') b = sheet.querySelector<HTMLButtonElement>('.btn.primary:not([disabled])')
    b?.click()
  }

  attachScene(scene: SceneHooks): void {
    this.scene = scene
    this.syncScene()
    this.reportFreeRect()
  }

  setLoading(done: number, total: number, failed: boolean): void {
    this.loadFailed = failed
    this.loadFrac = total > 0 ? done / total : 1
    this.loadText = done >= total ? '' : `${t('loading', this.lang)} ${num(Math.round((done / total) * 100), this.lang)}٪`
    if (this.lang === 'en' && this.loadText) this.loadText = `${t('loading', 'en')} ${Math.round((done / total) * 100)}%`
    const slot = this.el.sheet.querySelector('.load-slot')
    if (slot) slot.innerHTML = this.loadHtml()
  }

  frame(dt: number): void {
    if (this.moneyT < 1) {
      this.moneyT = Math.min(1, this.moneyT + dt / Math.max(0.05, CONFIG.ui.moneyTick))
      const k = 1 - Math.pow(1 - this.moneyT, 3)
      this.shownMoney = this.moneyFrom + (this.moneyTo - this.moneyFrom) * k
      this.el.money.textContent = money(this.shownMoney, this.lang)
      this.tickTimer -= dt
      if (this.tickTimer <= 0 && this.moneyT < 0.9) {
        this.tickTimer = 0.07
        this.audio.play('tick')
      }
      if (this.moneyT >= 1) this.el.money.parentElement!.classList.remove('down', 'up')
    }
  }

  // ─── routing ─────────────────────────────────────────────────────────────
  private route(screen: Screen): void {
    if (screen !== 'menu' && screen !== 'credits') this.screen = screen
    const s = this.run
    const inRun = screen !== 'title' && screen !== 'join' && screen !== 'wait' && !!s
    this.el.hud.hidden = !inRun || screen === 'end'
    this.root.classList.toggle('in-run', inRun && screen !== 'end')
    this.root.dataset.screen = screen
    let html = ''
    if (screen === 'title') html = this.titleHtml()
    else if (screen === 'join' && this.room) html = this.joinHtml()
    else if (screen === 'wait' && this.room) html = this.waitHtml()
    else if (screen === 'multi') html = this.multiHtml()
    else if (screen === 'menu') html = this.menuHtml()
    else if (screen === 'credits') html = this.creditsHtml()
    else if (s) {
      if (screen === 'morning') html = this.morningHtml(s)
      if (screen === 'card') html = this.cardHtml(s)
      if (screen === 'note') html = this.noteHtml()
      if (screen === 'evening') html = this.eveningHtml(s)
      if (screen === 'end') html = this.endHtml(s)
    }
    const sheet = this.el.sheet
    sheet.className = `sheet scr-${screen}`
    // In-run screens get a grip that folds the sheet down so the whole scene shows (small screens). A new screen always opens unfolded.
    const peekable = inRun && (screen === 'morning' || screen === 'card' || screen === 'note' || screen === 'evening')
    if (peekable) html = `<button class="sheet-grip" data-act="peek" aria-expanded="true"><i></i><span class="grip-hide">${esc(t('peekHide', this.lang))}</span><span class="grip-show">${esc(t('peekShow', this.lang))}</span></button>${html}`
    sheet.innerHTML = html
    sheet.scrollTop = 0
    void sheet.offsetWidth
    sheet.classList.add('enter')
    if (s && inRun) this.renderHud(s)
    this.syncScene()
    this.reportFreeRect()
    const first = sheet.querySelector<HTMLElement>('[data-primary]') ?? sheet.querySelector<HTMLElement>('button:not([disabled])')
    first?.focus({ preventScroll: true })
  }

  /** Puts a saved run back on the right screen. */
  private resume(): void {
    const s = this.run
    if (!s) return this.route('title')
    if (s.phase === 'ended') return this.route('end')
    if (s.phase === 'morning') return this.route('morning')
    if (s.phase === 'evening') return this.route('evening')
    if (s.current) return this.route('card')
    endDay(content, s)
    this.persist()
    this.route('evening')
  }

  private startMonth(seed: number): void {
    tuning.activate('run')
    const c = content.config
    c.salary.value = CONFIG.run.salary
    c.rules.shockRate = CONFIG.run.shockRate
    c.rules.orderChance = CONFIG.run.orderChance
    const urlAdapt = new URLSearchParams(location.search).get('adapt')
    // A live room always adapts, so every phone plays by the same rules.
    const adapt = this.room ? true : urlAdapt === 'off' ? false : urlAdapt === 'on' ? true : CONFIG.run.adapt >= 0.5
    this.runGen += 1
    this.lines.clear()
    this.asked.clear()
    this.reaction = null
    this.save.run = createRun(content, seed, tuning.unranked, adapt, !!this.room)
    this.save.played += 1
    this.urlSeed = seed
    const url = new URL(location.href)
    url.searchParams.set('seed', String(seed))
    history.replaceState(null, '', url)
    this.persist()
    this.setMoney(0, false)
    this.setMoney(this.save.run.money, true)
    this.audio.play('morning')
    this.route('morning')
    this.reportProgress()
  }

  private persist(): void {
    writeSave(this.save)
  }

  // ─── actions ─────────────────────────────────────────────────────────────
  private onClick(e: MouseEvent): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-opt]')
    if (!target || (target as HTMLButtonElement).disabled) return
    this.audio.unlock()
    if (target.dataset.opt) return this.pick(target.dataset.opt)
    const act = target.dataset.act!
    if (act !== 'mute') this.audio.play('tap')
    this.act(act, target)
  }

  private act(act: string, target?: HTMLElement): void {
    const s = this.run
    switch (act) {
      case 'lang':
        this.save.lang = this.lang === 'ar' ? 'en' : 'ar'
        this.persist()
        this.applyLang()
        this.route(this.screen === 'menu' ? this.back : this.screen)
        break
      case 'mute':
        this.save.muted = !this.save.muted
        this.audio.setMuted(this.save.muted)
        this.persist()
        this.applyLang()
        if (!this.save.muted) this.audio.play('tap')
        break
      case 'menu':
        if (this.root.dataset.screen === 'menu' || this.root.dataset.screen === 'credits') this.route(this.back)
        else {
          this.back = this.screen
          this.route('menu')
        }
        break
      case 'peek': {
        const folded = this.el.sheet.classList.toggle('peek')
        this.el.sheet.querySelector('.sheet-grip')?.setAttribute('aria-expanded', String(!folded))
        this.reportFreeRect()
        break
      }
      case 'close-menu':
        this.route(this.back)
        break
      case 'credits':
        this.creditsFrom = this.root.dataset.screen === 'menu' ? 'menu' : 'screen'
        this.route('credits')
        break
      case 'credits-back':
        this.route(this.creditsFrom === 'menu' ? 'menu' : this.screen)
        break
      case 'new':
        if (this.room) return
        this.startMonth(randomSeed())
        break
      case 'multi':
        if (!this.room) this.route('multi')
        break
      case 'host':
        location.href = `${location.pathname}?host=1`
        break
      case 'open-room':
        if (this.room || this.opening) return
        this.opening = true
        void createRoom().then(r => {
          saveHostToken(r.code, r.hostToken)
          location.href = `${location.pathname}?room=${r.code}`
        }, () => {
          this.opening = false
          const e = this.el.sheet.querySelector<HTMLElement>('.room-error')
          if (e) { e.textContent = t('roomOpenFailed', this.lang); e.hidden = false }
        })
        break
      case 'room-start': {
        const r = this.room
        const token = r && loadHostToken(r.code)
        if (!r?.joined || !token || this.opening) return
        this.opening = true
        void r.client.start(token).catch(() => {
          const e = this.el.sheet.querySelector<HTMLElement>('.room-error')
          if (e) { e.textContent = t('roomNetwork', this.lang); e.hidden = false }
        }).finally(() => { this.opening = false })
        break
      }
      case 'seed':
        if (this.room) return
        this.startMonth(Number(target?.dataset.seed) || randomSeed())
        break
      case 'continue':
        this.setMoney(s?.money ?? 0, false)
        this.resume()
        break
      case 'restart':
        if (s && !this.room) this.startMonth(s.seed)
        break
      case 'quit':
        if (!this.room) this.route('title')
        break
      case 'start-day':
        if (!s) return
        startCards(content, s)
        this.persist()
        if (s.current) this.showCard()
        else this.toEvening()
        break
      case 'after-note':
        if (!s) return
        if (s.phase === 'ended') return this.toEnd()
        if (s.current) this.showCard()
        else this.toEvening()
        break
      case 'sleep':
        if (!s) return
        if (s.roomRun && this.needsRoomStyle(s)) {
          void this.readRoomThenSleep(s)
          break
        }
        this.sleep(s)
        break
      case 'share':
        void this.share()
        break
      case 'retry-load':
        this.onRetryLoad?.()
        break
    }
  }

  private sleep(s: RunState): void {
    this.reaction = null
    nextDay(content, s)
    this.persist()
    if (s.phase === 'ended') return this.toEnd()
    this.audio.play('morning')
    this.route('morning')
  }

  /** True on the evening before a new adapted week, in a room, when the room's style for it is not yet set. */
  private needsRoomStyle(s: RunState): boolean {
    const week = weekOf(content, s.day + 1)
    return s.adapt && s.phase === 'evening' && s.day < content.config.month.days && week >= content.config.adapt.startWeek &&
      weekOf(content, s.day) < week && s.styleByWeek[week] === undefined
  }

  /**
   * Room fairness: fetch the room's frozen feature vector, classify it (same minConfidence rule as a solo month), and
   * set it as the week's style before the new day is dealt. Keeps asking until the room answers; falls back to "balanced" only when the room is gone or finished, and says so in progress.
   */
  private async readRoomThenSleep(s: RunState): Promise<void> {
    const r = this.room
    if (!r || this.reading) return
    this.reading = true
    // The status goes just above the button (not below it, off the bottom of the sheet), and the button shows it is busy.
    const btn = this.el.sheet.querySelector<HTMLButtonElement>('[data-act="sleep"]')
    btn?.insertAdjacentHTML('beforebegin', `<p class="room-reading" role="status">${esc(t('readingRoom', this.lang))}</p>`)
    if (btn) btn.disabled = true
    const week = weekOf(content, s.day + 1)
    let style = 'balanced'
    const started = Date.now()
    try {
      // Retries until the room answers. A room that is gone or finished, or one that has not answered in ~12 s
      // (a flaky network), falls back to "balanced" so no phone is ever stuck on the evening.
      const got = await r.client.weekFeatures(week, () => this.save.run === s && this.room === r && Date.now() - started < 12_000)
      if (got.aborted && (this.save.run !== s || this.room !== r)) return
      if (got.features) {
        const c = classifyFeatures(got.features)
        if (c.confidence >= content.config.adapt.minConfidence) style = c.style
      }
    } finally {
      this.reading = false
      this.el.sheet.querySelector('.room-reading')?.remove()
      if (btn) btn.disabled = false
    }
    if (this.save.run !== s || this.room !== r) return
    setWeekStyle(s, week, style)
    this.sleep(s)
    this.reportProgress()
  }

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return
    const n = Number(e.key)
    if (n >= 1 && n <= 4) {
      const opts = this.el.sheet.querySelectorAll<HTMLButtonElement>('[data-opt]:not([disabled])')
      const b = opts[n - 1]
      if (b) {
        e.preventDefault()
        b.click()
      }
    } else if (e.key === 'Escape' && this.run && this.screen !== 'title') {
      this.act('menu')
    }
  }

  private pick(optionId: string): void {
    const s = this.run
    if (!s || this.busy || s.phase !== 'cards' || !s.current) return
    this.busy = true
    window.setTimeout(() => { this.busy = false }, 180)
    const card = cardById(content, s.current)
    const view = currentView(content, s)
    const opt = view?.options.find(o => o.id === optionId)
    const r = choose(content, s, optionId)
    this.reaction = null
    if (this.reactCount.day !== s.day) this.reactCount = { day: s.day, n: 0 }
    if (!r.ended && opt && isHardChoice(r.spent, r.deltas) && this.reactCount.n < REACTIONS_PER_DAY) {
      this.reactCount.n += 1
      const who = card.who ?? 'family'
      this.reaction = { speaker: ['hanan', 'youssef', 'mariam', 'teta'].includes(who) ? who : 'hanan', day: s.day, title: card.title, label: opt.label, vars: view?.vars ?? {}, hard: true }
    }
    this.persist()
    this.audio.unlock()
    if (r.spent > r.gained) this.audio.play('spend')
    else if (r.gained > r.spent) this.audio.play('earn')
    else this.audio.play('tap')
    this.setMoney(s.money, true)
    const who = card.who ?? 'family'
    const statSum = STATS.reduce((n, st) => n + r.deltas[st], 0)
    if (r.gained > r.spent || statSum >= 3) this.scene?.react(who, 'good')
    else if (r.spent >= 500 || statSum <= -6) this.scene?.react(who === 'family' ? 'mahmoud' : who, 'bad')
    if (r.borrow) return this.showCard()
    if (r.ended) {
      this.note = { title: card.title, choice: opt?.label ?? null, note: r.note, spent: r.spent, gained: r.gained, deltas: r.deltas }
      return r.note ? this.route('note') : this.toEnd()
    }
    if (r.note) {
      this.note = { title: card.title, choice: opt?.label ?? null, note: r.note, spent: r.spent, gained: r.gained, deltas: r.deltas }
      return this.route('note')
    }
    if (s.current) this.showCard()
    else this.toEvening()
  }

  private showCard(): void {
    const s = this.run
    if (!s?.current) return this.toEvening()
    const card = cardById(content, s.current)
    const who = card.who ?? 'family'
    if (card.kind === 'shock' || card.kind === 'zero') {
      this.audio.play('shock')
      this.scene?.react(who, 'bad')
    } else if (card.kind === 'good') {
      this.audio.play('good')
      this.scene?.react(who, 'good')
    }
    this.setMoney(s.money, true)
    this.route('card')
  }

  private toEvening(): void {
    const s = this.run
    if (!s) return
    if (s.phase === 'cards') endDay(content, s)
    this.persist()
    this.reportProgress()
    this.setMoney(s.money, true)
    this.audio.play('night')
    this.route('evening')
  }

  private toEnd(): void {
    const s = this.run
    if (!s) return
    const result = net(s)
    if (!s.unranked) this.save.best = this.save.best === null ? result : Math.max(this.save.best, result)
    this.persist()
    this.reportProgress(true)
    this.audio.play('end')
    const tone = content.endings.find(e => e.id === s.ending)?.tone
    this.scene?.react('family', tone === 'hard' ? 'bad' : 'good')
    this.route('end')
  }

  private async share(): Promise<void> {
    const s = this.run
    if (!s) return
    const ending = content.endings.find(e => e.id === s.ending)
    const url = new URL(location.origin + location.pathname)
    url.searchParams.set('seed', String(s.seed))
    try {
      const how = await shareResult({
        lang: this.lang, net: net(s), seed: s.seed, endingTitle: ending ? ending.title[this.lang] : '',
        stats: { health: Math.round(s.stats.health), morale: Math.round(s.stats.morale), education: Math.round(s.stats.education) },
        debt: totalDebt(s), url: url.toString(),
      })
      if (how === 'saved') this.toast(`${t('shareSaved', this.lang)} · ${t('linkCopied', this.lang)}`)
    } catch (err) {
      console.warn('Share failed', err)
    }
  }

  // ─── HUD ─────────────────────────────────────────────────────────────────
  private setMoney(value: number, animate: boolean): void {
    if (!animate) {
      this.shownMoney = this.moneyFrom = this.moneyTo = value
      this.moneyT = 1
      this.el.money.textContent = money(value, this.lang)
      return
    }
    if (value === this.moneyTo && this.moneyT >= 1) return
    const wrap = this.el.money.parentElement!
    wrap.classList.remove('down', 'up')
    void wrap.offsetWidth
    wrap.classList.add(value < this.shownMoney ? 'down' : 'up')
    this.moneyFrom = this.shownMoney
    this.moneyTo = value
    this.moneyT = 0
  }

  private renderHud(s: RunState): void {
    const L = this.lang
    const c = content.config
    this.el.day.innerHTML = `<b>${esc(t('dayOf', L, { d: s.day, n: c.month.days }))}</b><span>${esc(dateLine(c.month.year, c.month.month, s.day, L))}</span>`
    if (this.moneyT >= 1 && this.moneyTo !== s.money) this.setMoney(s.money, true)
    const bars = STATS.map(st => {
      const v = Math.round(s.stats[st])
      const level = v < 25 ? 'low' : v < 50 ? 'mid' : 'ok'
      return `<div class="stat stat-${st} ${level}" title="${esc(t(st, L))}">${icon(st, 22, t(st, L))}
        <div class="bar"><i style="inline-size:${Math.max(2, v)}%"></i></div><span class="val">${num(v, L)}</span></div>`
    }).join('')
    const debt = totalDebt(s)
    this.el.stats.innerHTML = `${bars}<div class="stat debt ${debt > 0 ? 'owing' : ''}" title="${esc(t('debt', L))}">${icon('debt', 22, t('debt', L))}<span class="val">${money(debt, L)}</span></div>`
  }

  /** The 3D scene id the card on show moves the view to (situations.json `icons`), or null for the apartment. */
  private sceneIdFor(screen: string, s: RunState | null): string | null {
    if (!s || screen !== 'card' || !s.current) return null
    const card = cardById(content, s.current)
    const scened = card?.kind === 'borrow' && s.pending ? cardById(content, s.pending.card) : card
    const icons: Record<string, string> = situationTable.icons
    return (scened && icons[scened.icon]) ?? null
  }

  private syncScene(): void {
    const s = this.run
    const screen = this.screen
    // Ambience follows the same rule as the view (home on every other screen), even when WebGL is unavailable.
    this.audio.ambience.setScene(this.sceneIdFor(screen, s))
    const sc = this.scene
    if (!sc) return
    if (!s || screen === 'title' || screen === 'multi' || screen === 'join' || screen === 'wait') {
      sc.setMood('morning')
      sc.focus(null)
      sc.setDay(1, content.config.start.meter, false)
      sc.setSituation(null, null)
      return
    }
    sc.setDay(s.day, s.meter, s.meter < 30)
    const dark = s.meter <= 0 || s.tags.includes('dark')
    if (screen === 'evening' || screen === 'end') sc.setMood(dark ? 'dark' : 'evening')
    else if (screen === 'morning') sc.setMood('morning')
    else sc.setMood('day')
    const card = s.current && (screen === 'card' || screen === 'note') ? cardById(content, s.current) : null
    sc.focus(card?.who ?? null)
    // Only the card screen moves the view; the note after a choice and every other screen are back home.
    // A borrow card keeps the scene of the card that needed the money, so the view does not bounce home and back.
    const scened = card?.kind === 'borrow' && s.pending ? cardById(content, s.pending.card) : card
    sc.setSituation(screen === 'card' && scened ? scened.icon : null, scened?.who ?? null, screen === 'card' && scened ? scened.id : null)
  }

  /** Tells the scene where the room is visible: the largest band of the viewport not under the sheet or HUD. */
  private reportFreeRect(): void {
    if (!this.scene) return
    const W = window.innerWidth
    const H = window.innerHeight
    const sheet = this.el.sheet.getBoundingClientRect()
    const top = this.el.hud.hidden ? 0 : this.el.hud.getBoundingClientRect().bottom
    const hud = this.el.hud.hidden ? sheet : this.el.hud.getBoundingClientRect()
    const left = Math.min(sheet.left, hud.left)
    const right = Math.max(sheet.right, hud.right)
    const cands = [
      { x: 0, y: top, w: W, h: Math.max(0, sheet.top - top) },
      { x: 0, y: 0, w: Math.max(0, left), h: H },
      { x: right, y: 0, w: Math.max(0, W - right), h: H },
    ]
    const best = cands.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a))
    this.freeRect = best.w * best.h < W * H * 0.08 ? { x: 0, y: top, w: W, h: H - top } : best
    this.scene.setFreeRect(this.freeRect)
  }

  private applyLang(): void {
    const L = this.lang
    document.documentElement.lang = L
    document.documentElement.dir = L === 'ar' ? 'rtl' : 'ltr'
    document.title = `${t('title', L)} · ${t('title', L === 'ar' ? 'en' : 'ar')}`
    this.el.lang.textContent = t('language', L)
    this.el.lang.setAttribute('aria-label', t('language', L))
    this.el.mute.innerHTML = icon(this.save.muted ? 'mute' : 'sound', 26, t('sound', L))
    this.el.mute.setAttribute('aria-pressed', String(this.save.muted))
    this.el.money.textContent = money(this.shownMoney, L)
    this.updateChip()
  }

  private toast(text: string): void {
    const el = this.el.toast
    el.textContent = text
    el.hidden = false
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => { el.hidden = true }, 2600)
  }

  // ─── family voice (story 004) ──────────────────────────────────────────────
  /** Text as plain string (placeholders filled), for fallbacks and AI context. */
  private plain(text: Text, vars: Record<string, number>): string {
    const s = this.run
    const raw = text[this.lang].replace(/\{p:(\w+)\}/g, (_m, key: string) => (s ? num(price(content, s, key), this.lang) : key))
    return fill(raw, this.lang, vars)
  }

  private baseCtx(s: RunState): LineContext {
    return {
      day: s.day, money: Math.round(s.money), debt: Math.round(totalDebt(s)),
      stats: { health: Math.round(s.stats.health), morale: Math.round(s.stats.morale), education: Math.round(s.stats.education) },
      ...(lastStyle(s) ? { style: lastStyle(s)! } : {}),
    }
  }

  /** The line to show now: the cached one, or `fallback` while a live line is requested in the background. */
  private lineSlot(kind: LineKind, key: string, ctx: LineContext, fallback: string): Line {
    const have = this.lines.get(key)
    if (have) return have
    if (!this.asked.has(key)) {
      this.asked.add(key)
      const lang = this.lang
      const gen = this.runGen
      void getLine(kind, ctx, lang, fallback).then(line => {
        if (this.runGen !== gen) return
        this.lines.set(key, line)
        if (line.source === 'ai') this.paintLine(key, line)
      })
    }
    return { text: fallback, source: 'script' }
  }

  private aiTag(line: Line): string {
    return `<span class="ai-tag" ${line.source === 'ai' ? '' : 'hidden'}>${esc(t('aiTag', this.lang))}</span>`
  }

  /** Swaps a late live line into whatever is on screen for `key` (a fade; no layout change to the buttons). */
  private paintLine(key: string, line: Line): void {
    for (const el of this.el.sheet.querySelectorAll<HTMLElement>('[data-line]')) {
      if (el.dataset.line !== key) continue
      const txt = el.querySelector<HTMLElement>('.line-text')
      if (txt) txt.textContent = line.text
      el.querySelector<HTMLElement>('.ai-tag')?.removeAttribute('hidden')
      el.classList.remove('line-in')
      void el.offsetWidth
      el.classList.add('line-in')
    }
  }

  private bubble(key: string, who: string, line: Line, cls: string): string {
    const L = this.lang
    return `<div class="family-line ${cls}" data-line="${key}"><b class="fl-who">${esc((WHO[who] ?? WHO.family)[L])}</b><p class="line-text">${esc(line.text)}</p>${this.aiTag(line)}</div>`
  }

  private reactionHtml(s: RunState): string {
    const r = this.reaction
    if (!r) return ''
    const L = this.lang
    const ctx: LineContext = { ...this.baseCtx(s), day: r.day, speaker: r.speaker, choiceTitle: this.plain(r.title, r.vars), choiceLabel: this.plain(r.label, r.vars), hard: true }
    const key = `reaction:${s.seed}:${r.day}:${L}`
    return this.bubble(key, r.speaker, this.lineSlot('reaction', key, ctx, fallbackReaction(ctx, L)), 'fl-reaction')
  }

  private eveningLineHtml(s: RunState): string {
    const L = this.lang
    const speaker = eveningSpeaker(s.day)
    const ctx: LineContext = { ...this.baseCtx(s), speaker, events: s.ledger.filter(l => !l.note).slice(0, 6).map(l => this.plain(l.label, {})) }
    const key = `evening:${s.seed}:${s.day}:${L}`
    return this.bubble(key, speaker, this.lineSlot('evening', key, ctx, fallbackEvening(ctx, L)), 'fl-evening')
  }

  private momentHtml(s: RunState): string {
    if (!s.moment) return ''
    const L = this.lang
    const ctx: LineContext = { ...this.baseCtx(s), events: s.ledger.filter(l => !l.note).slice(0, 6).map(l => this.plain(l.label, {})) }
    const key = `moment:${s.seed}:${s.day}:${L}`
    const line = this.lineSlot('moment', key, ctx, this.plain(s.moment, {}))
    return `<blockquote class="moment" data-line="${key}"><span class="line-text">${esc(line.text)}</span>${this.aiTag(line)}</blockquote>`
  }

  private letterHtml(s: RunState): string {
    const L = this.lang
    const zeroed = STATS.filter(st => s.zeroCount[st] > 0)
    const ctx: LineContext = { ...this.baseCtx(s), money: Math.round(net(s)), ending: s.ending ?? undefined, events: zeroed.map(st => t(st, L) + (L === 'ar' ? ' وصلت للصفر' : ' hit zero')) }
    const key = `letter:${s.seed}:${L}`
    const line = this.lineSlot('letter', key, ctx, fallbackLetter(ctx, L, zeroed))
    return `<div class="family-letter" data-line="${key}"><p class="letter-title">${esc(t('letterTitle', L))}</p><p class="line-text">${esc(line.text)}</p>${this.aiTag(line)}</div>`
  }

  // ─── text helpers ────────────────────────────────────────────────────────
  private tx(text: Text | null | undefined, vars: Record<string, number> = {}): string {
    if (!text) return ''
    const s = this.run
    const raw = text[this.lang].replace(/\{p:(\w+)\}/g, (_m, key: string) => (s ? num(price(content, s, key), this.lang) : key))
    return esc(fill(raw, this.lang, vars))
  }

  private costChip(o: CardView['options'][number], v: CardView): string {
    const L = this.lang
    if (v.kind === 'borrow') return o.income > 0 ? `<span class="chip gain">${money(o.income, L, true)}</span>` : ''
    if (o.id === '__skip' || o.id === '__end') return ''
    if (o.cost > 0) return `<span class="chip cost">${money(-o.cost, L, true)}</span>`
    if (o.income > 0) return `<span class="chip gain">${money(o.income, L, true)}</span>`
    const plan = cardById(content, v.id).options.find(x => x.id === o.id)?.effects?.plan
    if (plan) return `<span class="chip daily">${esc(t('daily', L))}</span>`
    return `<span class="chip free">${esc(t('free', L))}</span>`
  }

  private arrows(arrows: Partial<Record<StatKey, number>>, hidden: boolean): string {
    const L = this.lang
    const parts = STATS.filter(st => arrows[st]).map(st => {
      const v = arrows[st]!
      const mark = (v > 0 ? '▲' : '▼').repeat(Math.abs(v) >= 6 ? 2 : 1)
      return `<span class="arrow ${v > 0 ? 'up' : 'down'}" title="${esc(t(st, L))}">${icon(st, 16)}${mark}</span>`
    })
    if (hidden) parts.push(`<span class="hid" title="${esc(t('hidden', L))}" aria-label="${esc(t('hidden', L))}">${L === 'ar' ? '؟' : '?'}</span>`)
    return parts.join('')
  }

  private deltaChips(deltas: Record<StatKey, number>, spent: number, gained: number, debtDelta = 0): string {
    const L = this.lang
    const out: string[] = []
    const cash = gained - spent
    if (cash !== 0) out.push(`<span class="chip ${cash < 0 ? 'cost' : 'gain'}">${money(cash, L, true)}</span>`)
    for (const st of STATS) {
      const v = Math.round(deltas[st])
      if (v === 0) continue
      out.push(`<span class="delta ${v > 0 ? 'up' : 'down'}">${icon(st, 16)}${v > 0 ? '+' : '−'}${num(Math.abs(v), L)}</span>`)
    }
    if (debtDelta) out.push(`<span class="delta ${debtDelta > 0 ? 'down' : 'up'}">${icon('debt', 16)}${money(debtDelta, L, true)}</span>`)
    return out.length ? `<div class="deltas">${out.join('')}</div>` : ''
  }

  // ─── screens ─────────────────────────────────────────────────────────────
  private loadHtml(): string {
    if (this.loadFailed) {
      return `<p class="load-line warn">${esc(t('loadFailed', this.lang))} <button class="link-btn" data-act="retry-load">${esc(t('retry', this.lang))}</button></p>`
    }
    if (!this.loadText) return ''
    const on = Math.round(this.loadFrac * 15)
    const ticks = Array.from({ length: 15 }, (_, i) => `<i${i < on ? ' class="on"' : ''}></i>`).join('')
    return `<p class="load-line">${esc(this.loadText)}</p><div class="load-ticks" aria-hidden="true">${ticks}</div>`
  }

  private titleHtml(): string {
    const L = this.lang
    const s = this.run
    const inProgress = s && s.phase !== 'ended'
    const seedOffer = this.urlSeed !== null && (!inProgress || s!.seed !== this.urlSeed)
    const buttons: string[] = []
    if (inProgress) buttons.push(`<button class="btn primary" data-act="continue" data-primary>${esc(t('continue', L))} <small>${esc(t('dayOf', L, { d: s!.day, n: content.config.month.days }))}</small></button>`)
    if (seedOffer) buttons.push(`<button class="btn ${inProgress ? '' : 'primary'}" data-act="seed" data-seed="${this.urlSeed}" ${inProgress ? '' : 'data-primary'}>${esc(t('playSeed', L))} <small dir="ltr">#${this.urlSeed}</small></button>`)
    buttons.push(`<button class="btn ${inProgress || seedOffer ? 'ghost' : 'primary'}" data-act="new" ${inProgress || seedOffer ? '' : 'data-primary'}>${esc(t('singlePlayer', L))} <small>${esc(t('newMonth', L))}</small></button>`)
    buttons.push(`<button class="btn ${inProgress || seedOffer ? 'ghost' : ''}" data-act="multi">${esc(t('multiplayer', L))} <small class="pill">${esc(t('upToPlayers', L, { n: num(8, L) }))}</small></button>`)
    const best = this.save.best !== null ? `<p class="best">${L === 'ar' ? 'أحسن شهر ليك' : 'Your best month'}: <b>${money(this.save.best, L, true)}</b></p>` : ''
    return `
      <div class="title-top">
        <button class="icon-btn lang-btn" data-act="lang">${esc(t('language', L))}</button>
        <button class="icon-btn" data-act="mute">${icon(this.save.muted ? 'mute' : 'sound', 26, t('sound', L))}</button>
      </div>
      <div class="title-art" aria-hidden="true"><span class="cal-badge"><i></i><b>${L === 'ar' ? '٣٠' : '30'}</b></span></div>
      <h1 class="logo">${esc(t('title', L))}</h1>
      <p class="tagline">${esc(t('tagline', L))}</p>
      <p class="intro">${esc(t('intro', L, { salary: CONFIG.run.salary }))}</p>
      <p class="how">${esc(t('how', L))}</p>
      <div class="actions">${buttons.join('')}</div>
      ${best}
      <div class="load-slot">${this.loadHtml()}</div>
      <p class="credits">${esc(t('credits', L))} <button class="link-btn" data-act="credits">${esc(t('creditsTitle', L))}</button></p>`
  }

  /** Multiplayer choice from the title: join a room by its code, or host one on this device. */
  private multiHtml(): string {
    const L = this.lang
    return `
      <div class="title-top"><button class="icon-btn lang-btn" data-act="lang">${esc(t('language', L))}</button></div>
      <h2 class="sheet-title">${esc(t('multiplayer', L))}</h2>
      <p class="how">${esc(t('multiHint', L))}</p>
      <form class="join-form" data-form="code" novalidate>
        <label class="field-label" for="room-code">${esc(t('roomCodeLabel', L))}</label>
        <input id="room-code" class="field" name="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" dir="ltr" required pattern="[A-Za-z]{4}" placeholder="KQRT">
        <button class="btn primary wide" type="submit" data-primary>${esc(t('joinBtn', L))}</button>
      </form>
      <p class="room-error" role="alert" hidden>${esc(t('roomCodeBad', L))}</p>
      <div class="actions">
        <button class="btn" data-act="open-room">${esc(t('hostHere', L))}</button>
        <button class="link-btn" data-act="host">${esc(t('bigScreen', L))}</button>
        <button class="link-btn" data-act="quit">${esc(t('back', L))}</button>
      </div>`
  }

  /** Where the credits screen returns to: the menu, or the screen under it (the title). */
  private creditsFrom: 'menu' | 'screen' = 'menu'

  private menuHtml(): string {
    const L = this.lang
    return `
      <h2 class="sheet-title">${esc(t('menu', L))}</h2>
      <div class="actions">
        <button class="btn primary" data-act="close-menu" data-primary>${esc(t('back', L))}</button>
        <button class="btn" data-act="lang">${esc(t('language', L))}</button>
        <button class="btn" data-act="mute">${icon(this.save.muted ? 'mute' : 'sound', 22)} ${esc(t('sound', L))}</button>
        <button class="btn ghost" data-act="credits">${esc(t('creditsTitle', L))}</button>
        ${this.room ? '' : `<button class="btn ghost" data-act="restart">${esc(t('restart', L))}</button>
        <button class="btn ghost" data-act="new">${esc(t('again', L))}</button>
        <button class="btn ghost" data-act="quit">${esc(t('quit', L))}</button>`}
      </div>
      ${this.run ? `<p class="seed-line">${esc(t('monthNo', L, { seed: String(this.run.seed) }))}</p>` : ''}`
  }

  /** Credits: every CC BY recording by title, author and licence (their licences require it), then the CC0 thanks. */
  private creditsHtml(): string {
    const L = this.lang
    const lic = credits.licenceUrls as Record<string, string>
    const rows = credits.attributed.map(c =>
      `<li dir="ltr"><a href="${esc(c.url)}" target="_blank" rel="noopener">“${esc(c.title)}”</a> by ${esc(c.author)}, <a href="${esc(lic[c.licence] ?? '#')}" target="_blank" rel="noopener">${esc(c.licence)}</a></li>`).join('')
    return `
      <h2 class="sheet-title">${esc(t('creditsTitle', L))}</h2>
      <ul class="credits-list">${rows}</ul>
      ${credits.thanks[L].map(line => `<p class="credits-note" dir="auto">${esc(line)}</p>`).join('')}
      <div class="actions">
        <button class="btn primary" data-act="credits-back" data-primary>${esc(t('back', L))}</button>
      </div>`
  }

  private morningHtml(s: RunState): string {
    const L = this.lang
    const c = content.config
    let ticker = ''
    if (s.ticker) {
      const shocks = s.queue.map(id => cardById(content, id)).filter(cd => cd.kind !== 'decision').map(cd => this.plain(cd.title, {}))
      for (const e of content.events) if (e.ticker && s.guaranteed[e.id] === s.day + 1) shocks.push(this.plain(e.title, {}))
      const line = this.lineSlot('ticker', `ticker:${s.seed}:${s.day}:${L}`, { ...this.baseCtx(s), shocks }, this.plain(s.ticker, {}))
      ticker = `<div class="ticker" data-line="ticker:${s.seed}:${s.day}:${L}"><span class="tag">${esc(t('breaking', L))}</span><div class="ticker-body"><span class="ticker-text line-text">${esc(line.text)}</span>${this.aiTag(line)}</div></div>`
    }
    return `
      <div class="morning-head">${icon('sun', 40)}<div>
        <p class="eyebrow">${esc(t('morning', L))}</p>
        <h2 class="big-day">${esc(t('dayOf', L, { d: s.day, n: c.month.days }))}</h2>
        <p class="date">${esc(dateLine(c.month.year, c.month.month, s.day, L))}</p>
      </div></div>
      <div class="wallet"><span>${esc(t('wallet', L))}</span><b>${money(s.money, L)}</b></div>
      ${ticker}
      <button class="btn primary wide" data-act="start-day" data-primary>${esc(t('letsGo', L))}</button>`
  }

  private cardHtml(s: RunState): string {
    const v = currentView(content, s)
    if (!v) return ''
    const L = this.lang
    const kind = KIND_LABEL[v.kind]
    const who = WHO[v.who] ?? WHO.family
    const opts = v.options.map((o, i) => `
      <button class="opt" data-opt="${esc(o.id)}" ${o.affordable ? '' : 'disabled'}>
        <span class="opt-key" aria-hidden="true">${num(i + 1, L)}</span>
        <span class="opt-main"><span class="opt-label">${this.tx(o.label, v.vars)}</span>
        <span class="opt-meta">${this.costChip(o, v)}${this.arrows(o.arrows, o.hidden)}${o.needsBorrow && v.kind !== 'borrow' ? `<span class="chip warn">${esc(t('needsBorrow', L))}</span>` : ''}</span></span>
      </button>`).join('')
    return `${this.reactionHtml(s)}
      <div class="card card-${v.kind}">
        <div class="card-head">
          <div class="card-icon">${icon(v.icon, 42)}</div>
          <div class="card-head-text">
            <div class="card-tags"><span class="cal-chip" title="${esc(t('dayOf', L, { d: s.day, n: content.config.month.days }))}"><i></i><b>${num(s.day, L)}</b></span>${kind ? `<span class="kind">${esc(kind[L])}</span>` : ''}<span class="who">${esc(who[L])}</span>${v.aiGenerated ? `<span class="card-ai-tag">${esc(t('aiTag', L))}</span>` : ''}</div>
            <h2 class="card-title">${this.tx(v.title, v.vars)}</h2>
          </div>
        </div>
        <p class="card-text">${this.tx(v.text, v.vars)}</p>
        <div class="opts">${opts}</div>
      </div>`
  }

  private noteHtml(): string {
    const n = this.note
    if (!n) return ''
    const L = this.lang
    const ended = this.run?.phase === 'ended'
    return `${this.run ? this.reactionHtml(this.run) : ''}
      <div class="card card-note">
        <p class="eyebrow">${this.tx(n.title)}</p>
        ${n.choice ? `<p class="chosen">${this.tx(n.choice)}</p>` : ''}
        ${n.note ? `<p class="note-text">${this.tx(n.note)}</p>` : ''}
        ${this.deltaChips(n.deltas, n.spent, n.gained)}
        <button class="btn primary wide" data-act="after-note" data-primary>${esc(ended ? t('endEarly', L) : t('next', L))}</button>
      </div>`
  }

  private ledgerLine(l: LedgerLine): string {
    const L = this.lang
    const tag = l.note === 'notebook' ? t('onTab', L) : l.note === 'short' ? t('noMoney', L) : l.note === 'deduction' ? t('deducted', L) : ''
    const amount = l.note === 'short' ? '—' : money(l.amount, L, true)
    const cls = l.note ? `note-${l.note}` : l.amount < 0 ? 'out' : 'in'
    return `<li class="${cls}"><span class="l-label">${this.tx(l.label)}${tag ? ` <em>${esc(tag)}</em>` : ''}</span><span class="l-amt">${amount}</span></li>`
  }

  private eveningHtml(s: RunState): string {
    const L = this.lang
    const c = content.config
    const lines = s.ledger
    const deltas = { health: s.stats.health - s.dayStart.stats.health, morale: s.stats.morale - s.dayStart.stats.morale, education: s.stats.education - s.dayStart.stats.education }
    const income = lines.filter(l => l.amount > 0).reduce((n, l) => n + l.amount, 0)
    const spent = lines.filter(l => l.amount < 0 && !l.note).reduce((n, l) => n - l.amount, 0)
    const last = s.day >= c.month.days || s.endReason !== null
    const list = lines.length ? `<ul class="ledger">${lines.map(l => this.ledgerLine(l)).join('')}</ul>` : `<p class="quiet">${esc(t('nothingToday', L))}</p>`
    return `
      <div class="evening-head">${icon('moon', 36)}<div>
        <p class="eyebrow">${esc(t('evening', L))}</p>
        <h2 class="sheet-title">${esc(t('dayOf', L, { d: s.day, n: c.month.days }))}</h2>
      </div>
      <div class="totals"><span class="in">${esc(t('todayIn', L))} ${money(income, L)}</span><span class="out">${esc(t('todayOut', L))} ${money(spent, L)}</span></div></div>
      ${list}
      ${this.deltaChips(deltas, 0, 0, totalDebt(s) - s.dayStart.debt)}
      ${this.momentHtml(s)}
      ${this.reactionHtml(s)}
      ${this.eveningLineHtml(s)}
      <button class="btn primary wide" data-act="sleep" data-primary>${esc(last ? t('toPayday', L) : t('sleep', L))}</button>`
  }

  /** Ending-screen score block: the total, then one row per part so the sum is visible (story 001). */
  private scoreHtml(s: RunState): string {
    const L = this.lang
    const sc = scoreRun(content, s)
    const weights = content.config.score.stats
    const pts = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n), L)}`
    const rows = sc.parts.map(p => {
      const label = p.key === 'money' ? t('monthNet', L)
        : p.key === 'zero' ? t('scoreZero', L, { stat: t(p.stat, L), n: p.hits })
        : t('scoreStat', L, { stat: t(p.key, L), v: p.value, w: weights[p.key] })
      return `<li class="${p.amount < 0 ? 'pen' : ''}"><span>${esc(label)}</span><b>${pts(p.amount)}</b></li>`
    }).join('')
    const notes = [sc.tier === 'rent' ? t('scoreRent', L) : '', sc.ranked ? '' : t('scoreUnranked', L)].filter(Boolean)
    return `
        <div class="score score-${sc.tier}">
          <div class="score-head"><span>${esc(t('score', L))}</span><b>${pts(sc.total)}</b></div>
          ${notes.map(x => `<p class="score-note">${esc(x)}</p>`).join('')}
          <ul class="breakdown score-parts">${rows}<li class="total"><span>${esc(t('scoreTotal', L))}</span><b>${pts(sc.total)}</b></li></ul>
        </div>`
  }

  /** The room's standings on the phone's end screen, so a room with no big screen still sees who won. */
  private roomBoardHtml(): string {
    const L = this.lang
    const st = this.room?.client.state
    if (!st) return ''
    const me = loadSession(this.room!.code)?.playerId
    const final = st.phase === 'finished'
    let rank = 0
    const rows = st.standings.map(id => st.players.find(p => p.id === id)).filter(p => !!p).map(p => {
      if (p.ranked) rank++
      const status = p.ended ? t('hostDone', L) : p.day > 0 ? t('hostDay', L, { d: p.day }) : t('hostNotYet', L)
      const cls = ['board-row', p.id === me ? 'me' : '', p.ranked ? '' : 'unranked', p.ranked && p.tier === 'rent' ? 'rent' : '', final && rank === 1 && p.ranked && p.tier !== 'rent' ? 'first' : ''].filter(Boolean).join(' ')
      return `<li class="${cls}"><span class="rank">${p.ranked ? esc(num(rank, L)) : '·'}</span><span class="board-who"><b>${esc(p.name)}${p.id === me ? ` (${esc(t('you', L))})` : ''}</b><small>${esc(status)}${p.tier === 'rent' ? ` · ${esc(t('hostRent', L))}` : ''}</small></span><span class="pts">${p.total < 0 ? '−' : ''}${esc(num(Math.abs(p.total), L))}</span></li>`
    }).join('')
    return `<h3 class="board-title">${esc(t(final ? 'roomBoardFinal' : 'roomBoard', L))}</h3><ol class="board">${rows}</ol>${final ? '' : `<p class="board-note">${esc(t('roomBoardWait', L))}</p>`}`
  }

  private endHtml(s: RunState): string {
    const L = this.lang
    const ending = content.endings.find(e => e.id === s.ending) ?? content.endings[content.endings.length - 1]
    const result = net(s)
    const debt = totalDebt(s)
    const facts = pickFacts(s.seed, 4).map(f => `<li><p>${esc(f.text[L])}</p><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(t('source', L))}: ${esc(f.source)}</a></li>`).join('')
    const statRows = STATS.map(st => {
      const v = Math.round(s.stats[st])
      return `<div class="stat stat-${st} ${v < 25 ? 'low' : v < 50 ? 'mid' : 'ok'}">${icon(st, 22)}<span class="lbl">${esc(t(st, L))}</span><div class="bar"><i style="inline-size:${Math.max(2, v)}%"></i></div><span class="val">${num(v, L)}</span></div>`
    }).join('')
    const extra: string[] = []
    if (s.deductions > 0) extra.push(`<li><span>${esc(t('deducted', L))}</span><b>${money(-s.deductions, L, true)}</b></li>`)
    if (s.counters.assetSold) extra.push(`<li><span>${L === 'ar' ? 'دبلة حنان' : "Hanan's ring"}</span><b>${money(-s.counters.assetSold, L, true)}</b></li>`)
    return `
      <div class="end end-${ending.tone}">
        <p class="eyebrow">${esc(s.endReason === 'rent' ? t('endEarly', L) : t('payday', L))}</p>
        <h2 class="end-title">${esc(ending.title[L])}</h2>
        <p class="end-text">${esc(ending.text[L])}</p>
        ${this.letterHtml(s)}
        ${lastStyle(s) ? `<p class="end-read">${esc(t(this.room ? 'readRoom' : 'readYou', L, { style: t(`style_${lastStyle(s)}` as UiKey, L) }))}</p>` : ''}
        <div class="net"><span>${esc(t('monthNet', L))}</span><b class="${result < 0 ? 'neg' : 'pos'}">${money(result, L, true)}</b></div>
        <ul class="breakdown">
          <li><span>${esc(t('cash', L))}</span><b>${money(s.money + s.savings, L)}</b></li>
          <li><span>${esc(t('owed', L))}</span><b>${money(-debt, L, true)}</b></li>
          ${extra.join('')}
        </ul>
        <div class="end-stats">${statRows}</div>
        ${this.scoreHtml(s)}
        ${this.room?.joined ? `<div class="room-board">${this.roomBoardHtml()}</div>` : ''}
        <div class="actions">
          <button class="btn primary" data-act="share" data-primary>${icon('share', 22)} ${esc(t('share', L))}</button>
          ${this.room ? '' : `<button class="btn" data-act="restart">${esc(t('replay', L))}</button>
          <button class="btn ghost" data-act="new">${esc(t('again', L))}</button>`}
        </div>
        <h3 class="facts-title">${esc(t('facts', L))}</h3>
        <ul class="facts">${facts}</ul>
        <p class="seed-line">${esc(t('monthNo', L, { seed: String(s.seed) }))}${s.unranked ? ` · ${esc(t('tuned', L))}` : ''}</p>
        ${this.room ? '' : `<button class="link-btn" data-act="quit">${esc(t('quit', L))}</button>`}
      </div>`
  }
}

/** The style the month used in the latest adapted week, or null when adaptation never applied. */
function lastStyle(s: RunState): string | null {
  const weeks = Object.keys(s.styleByWeek).map(Number)
  return weeks.length ? s.styleByWeek[Math.max(...weeks)] : null
}

function randomSeed(): number {
  return 1 + Math.floor(Math.random() * 99998)
}

function pickFacts(seed: number, n: number) {
  const list = [...content.facts]
  let a = seed >>> 0
  const rnd = () => {
    a = (a + 0x6d2b79f5) | 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list.slice(0, n)
}

export { defaultSave }
export type { Sfx }
