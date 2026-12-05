// Phone-side client for the live-room server (story 002). Protocol: server/PROTOCOL.md.
// fetch + EventSource only. The server relays state; the deterministic sim runs on the phone from the room seed.

/** One player as the server broadcasts it. */
export type RoomPlayer = {
  id: string; name: string; floor: number; joinedAt: number
  day: number; total: number; tier: 'finished' | 'rent'; ranked: boolean; net: number
  stats: { health: number; morale: number; education: number }
  ended: boolean; connected: boolean
  /** Style the phone used for its latest adapted week (null before week 2). */
  weekStyle: string | null
}

/** The whole room, pushed over SSE. `standings` holds player ids, best first (unranked players last). */
export type RoomState = {
  code: string; phase: 'lobby' | 'running' | 'finished'; seed: number
  players: RoomPlayer[]; standings: string[]
}

/** What a phone reports after each day and at the end of the month. */
export type RoomProgress = Pick<RoomPlayer, 'day' | 'total' | 'tier' | 'ranked' | 'net' | 'stats' | 'ended' | 'weekStyle'> & {
  /** The 9-number style-profile vector (`features` in src/sim/profile.ts). */
  features: number[]
}

/** What `join` resolves to. */
export type JoinResult = { playerId: string; floor: number; seed: number; state: RoomState }

/** A failed request: `error` is the server's machine code (room_not_found, room_full, already_started, ...) or 'network'. */
export class RoomRequestError extends Error {
  constructor(readonly status: number, readonly error: string) { super(error) }
}

const SESSION_KEY = 'akhershahr.room.v1'
const HOST_KEY = 'akhershahr.roomhost.v1'

/** Opens a new room from a phone. Resolves to the room code and the host token that starts it. */
export async function createRoom(): Promise<{ code: string; hostToken: string }> {
  let res: Response
  try { res = await fetch('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }) } catch { throw new RoomRequestError(0, 'network') }
  const data = await res.json().catch(() => ({})) as { code?: string; hostToken?: string; error?: string }
  if (!res.ok || !data.code || !data.hostToken) throw new RoomRequestError(res.status, data.error ?? 'server_error')
  return { code: data.code, hostToken: data.hostToken }
}

/** Remembers that this phone opened room `code` (the token lets it start the month). */
export function saveHostToken(code: string, hostToken: string): void {
  try { localStorage.setItem(HOST_KEY, JSON.stringify({ code, hostToken })) } catch { /* private mode */ }
}

/** The host token if this phone opened room `code`, else null. */
export function loadHostToken(code: string): string | null {
  try {
    const s = JSON.parse(localStorage.getItem(HOST_KEY) ?? 'null') as { code?: string; hostToken?: string } | null
    return s?.code === code && typeof s.hostToken === 'string' ? s.hostToken : null
  } catch { return null }
}

/** The room code in the address (`?room=ABCD`), uppercased, or null. */
export function roomCodeFromUrl(search: string = location.search): string | null {
  const raw = new URLSearchParams(search).get('room')
  return raw && /^[A-Za-z]{4}$/.test(raw.trim()) ? raw.trim().toUpperCase() : null
}

/** What survives a reload so the phone can rejoin. */
export type RoomSession = { code: string; playerId: string; name: string }

/** Reads the saved session if it is for this room code. */
export function loadSession(code: string): RoomSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Partial<RoomSession> | null
    return s && s.code === code && typeof s.playerId === 'string' ? { code, playerId: s.playerId, name: String(s.name ?? '') } : null
  } catch { return null }
}

/** Saves the session (best effort). */
export function saveSession(s: RoomSession): void {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)) } catch { /* private mode */ }
}

/** One phone's connection to one room. */
export class RoomClient {
  playerId = ''
  floor = 0
  seed = 0
  state: RoomState | null = null
  /** Called with every state the server pushes. */
  onState?: (s: RoomState) => void
  /** Called when the event stream drops (false) or comes back (true). */
  onLink?: (up: boolean) => void
  private es: EventSource | null = null
  private unsent: RoomProgress | null = null
  private sending = false

  constructor(readonly code: string) {}

  /** Joins the room, or rejoins when `playerId` is known to the server. Opens the event stream on success. */
  async join(name: string, playerId?: string): Promise<JoinResult> {
    const r = await this.post<JoinResult>('join', { name, playerId })
    this.playerId = r.playerId
    this.floor = r.floor
    this.seed = r.seed
    this.state = r.state
    this.open()
    return r
  }

  /** Reports progress. Failures are kept and retried on the next report or when the stream reconnects. */
  report(p: RoomProgress): void {
    this.unsent = p
    void this.flush()
  }

  /**
   * The room's frozen feature vector for a week (2..5): the first call freezes it on the server, later calls return the same.
   * Keeps asking about once a second (network errors, rate limits, server errors, even 400s, which are logged) until the room
   * answers. Resolves with `gone` when the room no longer exists (404) or is not running (409), and with `aborted` when
   * `keepGoing()` turns false (the phone left that month or room).
   */
  async weekFeatures(week: number, keepGoing: () => boolean = () => true): Promise<{ features: number[] | null; gone: boolean; aborted: boolean }> {
    while (keepGoing()) {
      try {
        const r = await this.post<{ features: number[] | null }>('week', { playerId: this.playerId, week })
        return { features: r.features, gone: false, aborted: false }
      } catch (err) {
        if (err instanceof RoomRequestError) {
          if (err.status === 404 || err.status === 409) return { features: null, gone: true, aborted: false }
          if (err.status === 400) console.error('Room week request rejected:', err.error)
        }
        await new Promise(r => setTimeout(r, 1000))
      }
    }
    return { features: null, gone: false, aborted: true }
  }

  /** Closes the stream. */
  /** Host only: lobby -> running. */
  async start(hostToken: string): Promise<void> {
    await this.post('start', { hostToken })
  }

  close(): void {
    this.es?.close()
    this.es = null
  }

  private open(): void {
    this.close()
    const es = new EventSource(`/api/rooms/${this.code}/events?playerId=${encodeURIComponent(this.playerId)}`)
    es.addEventListener('state', e => {
      this.state = JSON.parse((e as MessageEvent<string>).data) as RoomState
      const me = this.state.players.find(p => p.id === this.playerId)
      if (me) this.floor = me.floor
      this.onState?.(this.state)
    })
    es.onopen = () => { this.onLink?.(true); void this.flush() }
    es.onerror = () => {
      this.onLink?.(false) // EventSource retries by itself unless the server answered with an error
      if (es.readyState === EventSource.CLOSED) setTimeout(() => { if (this.es === es && this.code) this.open() }, 3000)
    }
    this.es = es
  }

  private async flush(): Promise<void> {
    if (this.sending || !this.unsent) return
    this.sending = true
    try {
      while (this.unsent) {
        const p = this.unsent
        this.unsent = null
        try {
          await this.post('progress', { playerId: this.playerId, ...p })
        } catch (err) {
          // Offline, rate-limited or server error: keep the newest report for the retry. Any other rejection is final.
          if (!(err instanceof RoomRequestError) || err.error === 'network' || err.status === 429 || err.status >= 500) this.unsent ??= p
          break
        }
      }
    } finally { this.sending = false }
  }

  private async post<T>(action: string, body: unknown): Promise<T> {
    let res: Response
    try {
      res = await fetch(`/api/rooms/${this.code}/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    } catch { throw new RoomRequestError(0, 'network') }
    const data = await res.json().catch(() => ({})) as T & { error?: string }
    if (!res.ok) throw new RoomRequestError(res.status, data.error ?? 'server_error')
    return data
  }
}
