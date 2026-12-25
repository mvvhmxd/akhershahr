// In-memory live rooms for "End of the Month". Pure logic, no HTTP: server/index.mjs wires it up.
// Protocol: server/PROTOCOL.md. Trust-based demo: the server validates shape and ranges, not the sim.
import { randomBytes, randomInt, randomUUID } from 'node:crypto'

/** Every tunable lives here. ROOM_TTL (seconds) overrides ttlMs. */
export const CONFIG = {
  maxPlayers: 8,
  maxRooms: 500,
  nameMax: 16,
  ttlMs: (Number(process.env.ROOM_TTL) > 0 ? Number(process.env.ROOM_TTL) : 2 * 60 * 60) * 1000,
  connectedWindowMs: 20_000,
  // How long a player who has not ended may be away before a room stops waiting for them to finish by itself.
  awayGraceMs: 180_000,
  maxWeek: 5,
  sweepMs: 5_000,
  keepAliveMs: 15_000,
  bodyMaxBytes: 4096,
  rateLimit: { max: 60, windowMs: 10_000 },
  // Same range as the game's randomSeed() in src/ui/app.ts (1..99998, inside normalizeSeed's 1..999999).
  seedMax: 99_998,
  // No I, L, O, 0, 1: easy to misread on a projector.
  codeAlphabet: 'ABCDEFGHJKMNPQRSTUVWXYZ',
  codeLength: 4,
  maxDay: 99,
  totalAbs: 10_000_000,
}

/** A request the caller got wrong. `status` is the HTTP status, `error` a stable machine code. */
export class RoomError extends Error {
  constructor(status, error) { super(error); this.status = status; this.error = error }
}

/**
 * Best first: every 'finished' above every 'rent', then higher total.
 * Mirrors compareScores in src/sim/score.ts (that file is TypeScript with sim imports, so the server keeps its own copy of the tiny rule).
 */
export function compareScores(a, b) {
  if (a.tier !== b.tier) return a.tier === 'finished' ? -1 : 1
  return b.total - a.total
}

/**
 * Room tier, best first: 0 = played the whole month, 1 = still playing or stopped early
 * (end-of-month costs never hit them, so they rank below anyone who finished),
 * 2 = rent unpaid. Decided with the user 2026-12-02.
 */
function roomTier(p) {
  if (p.tier === 'rent') return 2
  return p.ended ? 0 : 1
}

/** Player ids best first: ranked players by room tier, then total (ties: lower floor first), then unranked players by floor. */
export function standings(players) {
  const byFloor = (a, b) => a.floor - b.floor
  const ranked = players.filter(p => p.ranked)
    .sort((a, b) => roomTier(a) - roomTier(b) || compareScores(a, b) || byFloor(a, b))
  const unranked = players.filter(p => !p.ranked).sort(byFloor)
  return [...ranked, ...unranked].map(p => p.id)
}

/** Strips control/format characters, collapses spaces, trims, cuts to `max` code points. */
export function cleanName(raw, max = CONFIG.nameMax) {
  const s = typeof raw === 'string' ? raw.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim() : ''
  return [...s].slice(0, max).join('')
}

/** Length of the player-profile feature vector (`features` in src/sim/profile.ts). */
const FEATURE_COUNT = 9
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

/**
 * Creates the room store. `onChange(room)` is called whenever a room's public state changed
 * (the HTTP layer pushes it to SSE streams). `now` is injectable for tests.
 */
export function createRooms({ config = CONFIG, onChange = () => {}, now = Date.now } = {}) {
  /** @type {Map<string, any>} */
  const rooms = new Map()

  const newCode = () => {
    for (let i = 0; i < 50; i++) {
      let c = ''
      for (let j = 0; j < config.codeLength; j++) c += config.codeAlphabet[randomInt(config.codeAlphabet.length)]
      if (!rooms.has(c)) return c
    }
    throw new RoomError(503, 'no_code')
  }
  const get = c => {
    const room = rooms.get(String(c).toUpperCase())
    if (!room) throw new RoomError(404, 'room_not_found')
    return room
  }
  const touch = room => { room.lastActivity = now() }
  const isConnected = p => p.streams > 0 || now() - p.lastSeen <= config.connectedWindowMs
  const checkHost = (room, token) => {
    if (typeof token !== 'string' || token !== room.hostToken) throw new RoomError(403, 'bad_host_token')
  }

  /** The public room state (never includes the host token). */
  function stateOf(room) {
    const players = [...room.players.values()].map(p => ({
      id: p.id, name: p.name, floor: p.floor, joinedAt: p.joinedAt, day: p.day, total: p.total, tier: p.tier,
      ranked: p.ranked, net: p.net, stats: p.stats, ended: p.ended, weekStyle: p.weekStyle, connected: isConnected(p),
    }))
    return { code: room.code, phase: room.phase, seed: room.seed, players, standings: standings(players) }
  }

  const isAway = p => !isConnected(p) && now() - p.lastSeen >= config.awayGraceMs

  /** A running room is over once someone has ended and everyone else has ended or been away for the grace. */
  const canFinish = room => {
    if (room.phase !== 'running') return false
    const players = [...room.players.values()]
    return players.some(p => p.ended) && players.every(p => p.ended || isAway(p))
  }

  function maybeFinish(room) {
    if (!canFinish(room)) return
    room.phase = 'finished'
    room.finishedBy = 'auto'
  }

  /** Whether `p` may still play: the room is running, or it finished by itself while `p` had not ended. */
  const isOpenFor = (room, p) => room.phase === 'running' || (room.finishedBy === 'auto' && !p.ended)

  const changed = room => {
    maybeFinish(room)
    room.sig = signature(room, isConnected)
    onChange(room)
  }

  return {
    rooms, stateOf, get,

    /** Opens a lobby with a server-picked seed. */
    create() {
      if (rooms.size >= config.maxRooms) throw new RoomError(503, 'too_many_rooms')
      const room = {
        code: newCode(), hostToken: randomBytes(16).toString('hex'), seed: 1 + randomInt(config.seedMax),
        phase: 'lobby', finishedBy: null, frozen: {}, players: new Map(), createdAt: now(), lastActivity: now(), sig: '',
      }
      rooms.set(room.code, room)
      return { code: room.code, hostToken: room.hostToken, seed: room.seed }
    },

    /** Joins (or rejoins with a known playerId). New players only while the room is in the lobby. */
    join(c, body) {
      const room = get(c)
      touch(room)
      let p = typeof body.playerId === 'string' ? room.players.get(body.playerId) : undefined
      if (p) p.lastSeen = now()
      else {
        if (room.phase !== 'lobby') throw new RoomError(409, 'already_started')
        if (room.players.size >= config.maxPlayers) throw new RoomError(409, 'room_full')
        const taken = new Set([...room.players.values()].map(x => x.name.toLowerCase()))
        const base = cleanName(body.name, config.nameMax) || 'Player'
        let name = base
        for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${[...base].slice(0, config.nameMax - String(n).length - 1).join('')} ${n}`
        const used = new Set([...room.players.values()].map(x => x.floor))
        let floor = 1
        while (used.has(floor)) floor++
        p = {
          id: randomUUID().replaceAll('-', '').slice(0, 16), name, floor, joinedAt: now(), lastSeen: now(), streams: 0,
          day: 0, total: 0, tier: 'finished', ranked: true, net: 0, stats: { health: 0, morale: 0, education: 0 }, ended: false, features: null, weekStyle: null,
        }
        room.players.set(p.id, p)
      }
      changed(room)
      return { playerId: p.id, floor: p.floor, seed: room.seed, state: stateOf(room) }
    },

    /** Host only: lobby -> running. Needs at least one player. */
    start(c, hostToken) {
      const room = get(c)
      checkHost(room, hostToken)
      if (room.phase !== 'lobby') throw new RoomError(409, 'not_in_lobby')
      if (room.players.size === 0) throw new RoomError(409, 'no_players')
      room.phase = 'running'
      touch(room)
      changed(room)
      return stateOf(room)
    },

    /** Host only: running -> finished, whether or not everyone has ended. */
    finish(c, hostToken) {
      const room = get(c)
      checkHost(room, hostToken)
      if (room.phase !== 'running') throw new RoomError(409, 'not_running')
      room.phase = 'finished'
      room.finishedBy = 'host'
      touch(room)
      changed(room)
      return stateOf(room)
    },

    /** Stores a player's latest self-reported progress after validating shape and ranges. */
    progress(c, b) {
      const room = get(c)
      const p = typeof b.playerId === 'string' ? room.players.get(b.playerId) : undefined
      if (!p) throw new RoomError(404, 'player_not_found')
      const st = b.stats
      const ok = isInt(b.day, 0, config.maxDay) && isInt(b.total, -config.totalAbs, config.totalAbs) &&
        (b.tier === 'finished' || b.tier === 'rent') && typeof b.ranked === 'boolean' && typeof b.ended === 'boolean' &&
        isNum(b.net, -1e9, 1e9) && st && typeof st === 'object' &&
        isNum(st.health, 0, 100) && isNum(st.morale, 0, 100) && isNum(st.education, 0, 100) &&
        Array.isArray(b.features) && b.features.length === FEATURE_COUNT && b.features.every(v => isNum(v, -1e9, 1e9)) &&
        (b.weekStyle == null || (typeof b.weekStyle === 'string' && /^[a-z]{1,16}$/.test(b.weekStyle)))
      if (!ok) throw new RoomError(400, 'bad_progress')
      if (room.phase !== 'running' && room.finishedBy !== 'auto') throw new RoomError(409, 'not_running')
      if (p.ended) throw new RoomError(409, 'already_ended')
      if (b.day < p.day) throw new RoomError(409, 'day_went_back')
      Object.assign(p, {
        day: b.day, total: b.total, tier: b.tier, ranked: b.ranked, net: Math.round(b.net), ended: b.ended, lastSeen: now(), features: [...b.features], weekStyle: b.weekStyle ?? null,
        stats: { health: Math.round(st.health), morale: Math.round(st.morale), education: Math.round(st.education) },
      })
      touch(room)
      changed(room)
      return { ok: true }
    },

    /**
     * The room's style reading for a week (2..5). The first call freezes the mean of every reporting player's latest
     * feature vector (null when nobody has reported); every later call returns the same frozen vector, so all phones
     * classify the same numbers. The server never classifies.
     */
    week(c, b) {
      const room = get(c)
      const p = typeof b.playerId === 'string' ? room.players.get(b.playerId) : undefined
      if (!p) throw new RoomError(404, 'player_not_found')
      if (!isInt(b.week, 2, config.maxWeek)) throw new RoomError(400, 'bad_week')
      if (!isOpenFor(room, p)) throw new RoomError(409, 'not_running')
      if (!(b.week in room.frozen)) {
        const rows = [...room.players.values()].map(p => p.features).filter(f => f && f.some(v => v !== 0))
        room.frozen[b.week] = rows.length ? Array.from({ length: FEATURE_COUNT }, (_, i) => rows.reduce((n, r) => n + r[i], 0) / rows.length) : null
      }
      touch(room)
      return { week: b.week, features: room.frozen[b.week] }
    },

    /** A phone's SSE stream opened (+1) or closed (-1). Unknown player ids throw; null playerId is a host/viewer. */
    stream(c, playerId, delta) {
      const room = get(c)
      if (playerId == null) return room
      const p = room.players.get(playerId)
      if (!p) throw new RoomError(404, 'player_not_found')
      p.streams = Math.max(0, p.streams + delta)
      p.lastSeen = now()
      touch(room)
      changed(room)
      return room
    },

    /**
     * Periodic housekeeping: expires rooms idle longer than ttlMs (a room with an open stream counts as active,
     * via `hasStreams`), re-broadcasts rooms whose `connected` flags changed by timeout and finishes rooms whose
     * away players have used up their grace. Returns expired codes.
     */
    sweep(hasStreams = () => false) {
      const gone = []
      for (const room of [...rooms.values()]) {
        if (hasStreams(room)) touch(room)
        if (now() - room.lastActivity > config.ttlMs) { rooms.delete(room.code); gone.push(room.code); continue }
        // A grace running out changes no `connected` flag, so it is checked for separately.
        if (signature(room, isConnected) !== room.sig || canFinish(room)) changed(room)
      }
      return gone
    },
  }
}

function signature(room, isConnected) {
  return room.phase + [...room.players.values()].map(p => (isConnected(p) ? 1 : 0)).join('')
}
