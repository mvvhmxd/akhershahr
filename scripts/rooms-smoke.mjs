// Integration check for the live-room server (story 002). Run by hand: `node scripts/rooms-smoke.mjs`.
// Starts the server on a free port, plays a scripted room over HTTP + SSE, asserts, exits non-zero on failure.
// Output is also saved to production/qa/evidence/story-002-live-rooms/rooms-smoke.txt.
import { mkdirSync, writeFileSync } from 'node:fs'
import { CONFIG } from '../server/rooms.mjs'
import { startServer } from '../server/index.mjs'

const lines = []
const say = s => { lines.push(s); console.log(s) }
let failures = 0
const check = (ok, what) => { say(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
const eq = (a, b, what) => check(JSON.stringify(a) === JSON.stringify(b), `${what}${JSON.stringify(a) === JSON.stringify(b) ? '' : `  (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`}`)
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(cond, ms = 3000) {
  const t = Date.now()
  while (Date.now() - t < ms) { if (cond()) return true; await sleep(20) }
  return false
}

const { port, close } = await startServer({ port: 0, config: { ...CONFIG, rateLimit: { max: 100_000, windowMs: 10_000 } } })
const base = `http://127.0.0.1:${port}`
const post = async (path, body) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  return { status: r.status, body: await r.json() }
}
/** Opens an SSE stream and records every state event. */
async function sse(path) {
  const ac = new AbortController()
  const res = await fetch(base + path, { signal: ac.signal })
  const log = []
  void (async () => {
    const dec = new TextDecoder()
    let buf = ''
    try {
      for await (const chunk of res.body) {
        buf += dec.decode(chunk, { stream: true })
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const m = /^data: (.*)$/m.exec(buf.slice(0, i))
          buf = buf.slice(i + 2)
          if (m) log.push(JSON.parse(m[1]))
        }
      }
    } catch { /* aborted */ }
  })()
  return { status: res.status, log, last: () => log.at(-1), close: () => ac.abort() }
}
const prog = (day, total, extra = {}) => ({ day, total, tier: 'finished', ranked: true, net: total * 2, stats: { health: 60, morale: 55, education: 50 }, ended: false, features: Array(9).fill(0.3), ...extra })

try {
  // ── room A: the scripted month ────────────────────────────────────────────
  const room = (await post('/api/rooms')).body
  check(/^[A-HJ-KM-NP-Z]{4}$/.test(room.code), `room code is 4 unambiguous capitals (${room.code})`)
  check(Number.isInteger(room.seed) && room.seed >= 1 && room.seed <= 99998, `server seed in game range (${room.seed})`)
  const R = `/api/rooms/${room.code}`
  const host = await sse(`${R}/events`)
  await until(() => host.last())
  eq(host.last()?.phase, 'lobby', 'host stream (no player) opens in lobby')
  check(host.last() && !('hostToken' in host.last()) && !JSON.stringify(host.last()).includes(room.hostToken), 'host token never appears in broadcast state')

  const names = ['Amal', 'Omar', 'أحمد', 'Omar', '  Sara\u0000‮  ', 'Nour']
  const joined = []
  for (const name of names) {
    const j = await post(`${R}/join`, { name })
    check(j.status === 200, `join "${name.replace(/[^\p{L}\p{N} ]/gu, '?')}" -> 200`)
    joined.push(j.body)
  }
  eq(joined.map(j => j.floor), [1, 2, 3, 4, 5, 6], 'floors 1..6 from the bottom in join order')
  eq(joined.every(j => j.seed === room.seed), true, 'every player gets the room seed')
  await until(() => host.last().players.length === 6)
  const st0 = host.last()
  eq(st0.players.map(p => p.name), ['Amal', 'Omar', 'أحمد', 'Omar 2', 'Sara', 'Nour'], 'names: Arabic kept, duplicate uniquified, control chars stripped')

  const [amal, omar, ahmed, omar2, sara, nour] = joined
  eq((await post(`${R}/start`, { hostToken: 'nope' })).status, 403, 'start with a bad hostToken is rejected')
  eq((await post(`${R}/start`, {})).status, 403, 'start with no hostToken is rejected')
  eq(host.last().phase, 'lobby', 'still in lobby after rejected start')

  // phone stream for Omar 2, killed and reconnected later
  let phone = await sse(`${R}/events?playerId=${omar2.playerId}`)
  await until(() => phone.last())
  eq(phone.last()?.players.find(p => p.id === omar2.playerId)?.connected, true, 'phone stream marks the player connected')

  const started = await post(`${R}/start`, { hostToken: room.hostToken })
  eq(started.body.phase, 'running', 'host start -> running')
  check(await until(() => host.last().phase === 'running'), 'running broadcast reaches the host stream')
  eq((await post(`${R}/join`, { name: 'Late' })).status, 409, 'new player joining after start is rejected')
  eq((await post(`${R}/start`, { hostToken: room.hostToken })).status, 409, 'second start is rejected')

  // days 1..3
  const byDay = { [amal.playerId]: [100, 300, 500], [omar.playerId]: [400, 900, 1100], [ahmed.playerId]: [50, -200, -900], [omar2.playerId]: [300, 700, 1000], [sara.playerId]: [500, 1500, 1900], [nour.playerId]: [20, 60, 100] }
  for (let d = 1; d <= 3; d++) {
    for (const j of joined) {
      const rent = j.playerId === ahmed.playerId && d === 3
      const r = await post(`${R}/progress`, { playerId: j.playerId, ...prog(d, byDay[j.playerId][d - 1], { tier: rent ? 'rent' : 'finished', ranked: j.playerId !== sara.playerId }) })
      if (r.status !== 200) check(false, `progress day ${d} accepted (${JSON.stringify(r.body)})`)
    }
  }
  check(await until(() => host.last().players.every(p => p.day === 3)), 'host stream sees every player on day 3')
  eq((await post(`${R}/progress`, { playerId: nour.playerId, ...prog(2, 5) })).status, 409, 'progress going back a day is rejected')
  eq((await post(`${R}/progress`, { playerId: nour.playerId, ...prog(4, 5), total: 'many' })).status, 400, 'malformed progress is rejected')
  eq((await post(`${R}/progress`, { playerId: nour.playerId, ...prog(4, 5), stats: { health: 500, morale: 1, education: 1 } })).status, 400, 'out-of-range stats are rejected')
  eq((await post(`${R}/progress`, { playerId: 'ghost', ...prog(4, 5) })).status, 404, 'unknown player is rejected')
  eq((await post(`${R}/progress`, { padding: 'x'.repeat(5000) })).status, 413, 'body over 4 KB is rejected (413)')

  // ── story 003: the room's style reading is frozen on first call and identical for every player ──
  const w = (await post('/api/rooms')).body
  const W = `/api/rooms/${w.code}`
  const wa = (await post(`${W}/join`, { name: 'Wa' })).body
  const wb = (await post(`${W}/join`, { name: 'Wb' })).body
  await post(`${W}/start`, { hostToken: w.hostToken })
  const rep = (p, day, features) => post(`${W}/progress`, { playerId: p.playerId, ...prog(day, 5), features })
  eq((await rep(wa, 1, Array(9).fill(1))).status, 200, 'progress with 9 features is accepted')
  eq((await rep(wb, 1, Array(9).fill(3))).status, 200, 'second player reports different features')
  eq((await rep(wa, 2, [1, 2, 3])).status, 400, 'features of the wrong length are rejected')
  eq((await rep(wa, 2, [...Array(8).fill(1), null])).status, 400, 'a non-finite feature (null) is rejected')
  eq((await rep(wa, 2, undefined)).status, 400, 'missing features are rejected')
  const f1 = await post(`${W}/week`, { playerId: wa.playerId, week: 2 })
  eq([f1.status, f1.body.week, f1.body.features], [200, 2, Array(9).fill(2)], 'first week call freezes the mean of the latest vectors')
  await rep(wa, 2, Array(9).fill(9))
  const f2 = await post(`${W}/week`, { playerId: wb.playerId, week: 2 })
  eq(f2.body.features, f1.body.features, 'a later call by another player returns the same frozen vector')
  eq((await post(`${W}/week`, { playerId: wa.playerId, week: 3 })).body.features, Array(9).fill(6), 'the next week freezes a fresh mean')
  eq([(await post(`${W}/week`, { playerId: wa.playerId, week: 1 })).status, (await post(`${W}/week`, { playerId: wa.playerId, week: 6 })).status], [400, 400], 'weeks outside 2..5 are rejected')
  eq((await post(`${W}/week`, { playerId: 'ghost', week: 2 })).status, 404, 'week for an unknown player is rejected')

  // /week ignores players whose vector is all zeros (no choices yet)
  const z = (await post('/api/rooms')).body
  const Z = `/api/rooms/${z.code}`
  const za = (await post(`${Z}/join`, { name: 'Za' })).body
  const zb = (await post(`${Z}/join`, { name: 'Zb' })).body
  eq((await post(`${Z}/week`, { playerId: za.playerId, week: 2 })).status, 409, '/week before the room runs is rejected (409)')
  await post(`${Z}/start`, { hostToken: z.hostToken })
  await post(`${Z}/progress`, { playerId: za.playerId, ...prog(1, 5), features: Array(9).fill(0) })
  await post(`${Z}/progress`, { playerId: zb.playerId, ...prog(1, 5), features: Array(9).fill(4) })
  eq((await post(`${Z}/week`, { playerId: za.playerId, week: 2 })).body.features, Array(9).fill(4), 'an all-zero vector is ignored in the frozen mean')
  const z2 = (await post('/api/rooms')).body
  const zc = (await post(`/api/rooms/${z2.code}/join`, { name: 'Zc' })).body
  await post(`/api/rooms/${z2.code}/start`, { hostToken: z2.hostToken })
  await post(`/api/rooms/${z2.code}/progress`, { playerId: zc.playerId, ...prog(1, 5), features: Array(9).fill(0) })
  eq((await post(`/api/rooms/${z2.code}/week`, { playerId: zc.playerId, week: 2 })).body.features, null, 'only all-zero vectors freeze null')

  // kill and reconnect a phone: same floor, same progress
  phone.close()
  await sleep(150)
  const rejoin = await post(`${R}/join`, { name: 'Somebody Else', playerId: omar2.playerId })
  eq([rejoin.status, rejoin.body.floor, rejoin.body.playerId], [200, omar2.floor, omar2.playerId], 'rejoin with the same playerId returns the same floor')
  eq(rejoin.body.state.players.find(p => p.id === omar2.playerId).day, 3, 'rejoin keeps last progress (day 3)')
  eq(rejoin.body.state.players.find(p => p.id === omar2.playerId).name, 'Omar 2', 'rejoin keeps the original name')
  phone = await sse(`${R}/events?playerId=${omar2.playerId}`)
  check(await until(() => phone.last()), 'reconnected phone stream delivers current state')
  eq((await fetch(`${base}${R}/events?playerId=ghost`)).status, 404, 'SSE for an unknown player is 404')

  // end: Sara (unranked) tops the raw totals but must be listed last and flagged
  const finals = [[amal, 900, 'finished'], [omar, 1500, 'finished'], [ahmed, 300, 'rent'], [omar2, 1200, 'finished'], [sara, 2000, 'finished'], [nour, 100, 'finished']]
  for (const [j, total, tier] of finals.slice(0, 5)) {
    const r = await post(`${R}/progress`, { playerId: j.playerId, ...prog(30, total, { tier, ranked: j !== sara, ended: true }) })
    if (r.status !== 200) check(false, `final progress accepted (${JSON.stringify(r.body)})`)
  }
  await sleep(100)
  eq(host.last().phase, 'running', 'room stays running while one connected player has not ended')
  const fin = await post(`${R}/finish`, { hostToken: room.hostToken })
  eq(fin.body.phase, 'finished', 'host /finish -> finished')
  check(await until(() => host.last().phase === 'finished'), 'finished broadcast reaches the host stream')
  const s = host.last()
  const nameOf = id => s.players.find(p => p.id === id).name
  eq(s.standings.map(nameOf), ['Omar', 'Omar 2', 'Amal', 'Nour', 'أحمد', 'Sara'], 'standings: finished by total, then rent, then unranked last')
  eq(s.players.find(p => p.id === sara.playerId).ranked, false, 'unranked player is flagged ranked:false')
  eq(s.players.find(p => p.id === ahmed.playerId).tier, 'rent', 'rent-tier player is flagged')
  eq((await post(`${R}/progress`, { playerId: nour.playerId, ...prog(30, 100, { ended: true }) })).status, 409, 'progress after finish is rejected')
  const phoneState = phone.last()
  eq(phoneState.standings, s.standings, 'phone stream and host stream agree')
  eq((await post(`${R}/join`, { playerId: omar2.playerId })).body.state.phase, 'finished', 'rejoin after finish still works and shows finished')
  host.close(); phone.close()

  // ── room B: capacity ──────────────────────────────────────────────────────
  const B = (await post('/api/rooms')).body
  const RB = `/api/rooms/${B.code}`
  eq((await post(`${RB}/join`, { name: 'x'.repeat(40) })).body.state.players[0].name.length, 16, 'long names cut to 16')
  for (let i = 2; i <= 8; i++) await post(`${RB}/join`, { name: `P${i}` })
  eq((await post(`${RB}/join`, { name: 'P9' })).status, 409, '9th join is rejected (room_full)')
  eq((await post(`${RB}/join`, { name: 'P9' })).body.error, 'room_full', '... with error room_full')

  // ── room C: auto-finish when every connected player has ended ─────────────
  const C = (await post('/api/rooms')).body
  const RC = `/api/rooms/${C.code}`
  const c1 = (await post(`${RC}/join`, { name: 'One' })).body
  const c2 = (await post(`${RC}/join`, { name: 'Two' })).body
  eq((await post(`${RC}/start`, { hostToken: C.hostToken })).status, 200, 'room C started')
  await post(`${RC}/progress`, { playerId: c1.playerId, ...prog(30, 10, { ended: true }) })
  eq((await (await fetch(base + RC)).json()).phase, 'running', 'room C running with one of two ended')
  await post(`${RC}/progress`, { playerId: c2.playerId, ...prog(30, 20, { ended: true }) })
  eq((await (await fetch(base + RC)).json()).phase, 'finished', 'room C finishes by itself when all have ended')
  eq((await post('/api/rooms/ZZZZ/join', { name: 'x' })).status, 404, 'unknown room is 404')
  const health = await (await fetch(`${base}/healthz`)).json()
  eq(health.ok, true, '/healthz is ok')
  check((await fetch(`${base}/..%2f..%2fpackage.json`)).status !== 200, 'path traversal does not serve package.json')

  // ── rate limit ────────────────────────────────────────────────────────────
  const limited = await startServer({ port: 0, config: { ...CONFIG, rateLimit: { max: 5, windowMs: 10_000 } } })
  const codes = []
  for (let i = 0; i < 7; i++) codes.push((await fetch(`http://127.0.0.1:${limited.port}/api/rooms`, { method: 'POST' })).status)
  eq(codes, [201, 201, 201, 201, 201, 429, 429], 'rate limit answers 429 after the allowance')
  await limited.close()
} catch (err) {
  failures++
  say(`FAIL  unexpected error: ${err?.stack ?? err}`)
}

await close()
say(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED')
mkdirSync(new URL('../production/qa/evidence/story-002-live-rooms/', import.meta.url), { recursive: true })
writeFileSync(new URL('../production/qa/evidence/story-002-live-rooms/rooms-smoke.txt', import.meta.url), lines.join('\n') + '\n')
process.exit(failures ? 1 : 0)
