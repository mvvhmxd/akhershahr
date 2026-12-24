// When a live room finishes by itself, and what a player who was away may still do. Time is injected.
import { describe, expect, it } from 'vitest'
import { CONFIG, createRooms } from '../server/rooms.mjs'

const GRACE = CONFIG.awayGraceMs
const prog = (playerId, day, total, extra = {}) => ({ playerId, day, total, tier: 'finished', ranked: true, net: total, stats: { health: 50, morale: 50, education: 50 }, ended: false, features: Array(9).fill(1), ...extra })
const end = (playerId, total) => prog(playerId, 30, total, { ended: true })
const error = fn => { try { fn() } catch (e) { return e.error } return null }

/** A running room. Players named in `online` hold an open stream. */
function running(names, online = names) {
  let t = 1_000_000
  const sent = []
  const rooms = createRooms({ now: () => t, onChange: room => sent.push(rooms.stateOf(room)) })
  const { code, hostToken } = rooms.create()
  const ids = Object.fromEntries(names.map(n => [n, rooms.join(code, { name: n }).playerId]))
  for (const n of online) rooms.stream(code, ids[n], +1)
  rooms.start(code, hostToken)
  return {
    rooms, code, hostToken, ids, sent,
    wait: ms => { t += ms },
    state: () => rooms.stateOf(rooms.get(code)),
    report: body => rooms.progress(code, body),
    week: (name, week) => rooms.week(code, { playerId: ids[name], week }),
    leave: name => rooms.stream(code, ids[name], -1),
    back: name => rooms.stream(code, ids[name], +1),
    // The server's sweep, with its "has open streams" test.
    sweep: () => rooms.sweep(room => [...room.players.values()].some(p => p.streams > 0)),
  }
}

describe('a room finishing by itself', () => {
  it('is held open by a player away for 30 s, who comes back and is scored normally', () => {
    const r = running(['a', 'b'])
    r.leave('b')
    r.wait(30_000)
    r.report(end(r.ids.a, 100))
    r.sweep()
    expect(r.state().players[1].connected).toBe(false) // the flag keeps its 20 s meaning
    expect(r.state().phase).toBe('running')
    r.back('b')
    r.report(end(r.ids.b, 200))
    expect(r.state().phase).toBe('finished')
    expect(r.state().standings).toEqual([r.ids.b, r.ids.a])
  })

  it('finishes through the sweep when the grace runs out, and broadcasts it once', () => {
    const r = running(['a', 'b'])
    r.leave('b')
    r.report(end(r.ids.a, 100))
    r.wait(GRACE - 1)
    r.sweep()
    expect(r.state().phase).toBe('running')
    const before = r.sent.length
    r.wait(1)
    r.sweep()
    expect(r.state().phase).toBe('finished')
    expect(r.sent.length).toBe(before + 1)
    expect(r.sent.at(-1).phase).toBe('finished')
    r.sweep()
    expect(r.sent.length).toBe(before + 1)
  })

  it('accepts a late score, reorders the standings and stays finished', () => {
    const r = running(['a', 'b'])
    r.report(prog(r.ids.b, 5, 50))
    r.leave('b')
    r.report(end(r.ids.a, 100))
    r.wait(GRACE)
    r.sweep()
    expect(r.state().standings).toEqual([r.ids.a, r.ids.b])
    r.back('b')
    const before = r.sent.length
    r.report(prog(r.ids.b, 20, 400))
    expect(error(() => r.report(prog(r.ids.b, 19, 400)))).toBe('day_went_back')
    expect(error(() => r.report({ ...prog(r.ids.b, 21, 400), total: 'many' }))).toBe('bad_progress')
    r.report(end(r.ids.b, 900))
    expect(r.sent.length).toBeGreaterThan(before)
    expect(r.sent.at(-1).standings).toEqual([r.ids.b, r.ids.a])
    expect(r.sent.at(-1).phase).toBe('finished')
    expect(error(() => r.report(end(r.ids.b, 999)))).toBe('already_ended')
    expect(error(() => r.report(end(r.ids.a, 999)))).toBe('already_ended')
  })

  it('still answers week readings to the late player, frozen ones unchanged', () => {
    const r = running(['a', 'b'])
    r.report(prog(r.ids.a, 7, 10, { features: Array(9).fill(2) }))
    const week2 = r.week('a', 2)
    r.leave('b')
    r.report({ ...end(r.ids.a, 100), features: Array(9).fill(8) })
    r.wait(GRACE)
    r.sweep()
    expect(r.week('b', 2)).toEqual(week2)
    expect(r.week('b', 3).features).toEqual(Array(9).fill(8))
    expect(r.week('b', 3).features).toEqual(Array(9).fill(8))
    expect(error(() => r.week('a', 2))).toBe('not_running') // ended: nothing left to play
    r.report(end(r.ids.b, 1))
    expect(error(() => r.week('b', 4))).toBe('not_running')
  })

  it('does not wait past the grace for someone who joined in the lobby and vanished', () => {
    const r = running(['a', 'ghost'], ['a'])
    r.wait(60_000)
    r.report(end(r.ids.a, 100))
    expect(r.state().phase).toBe('running')
    r.wait(GRACE - 60_000)
    r.sweep()
    expect(r.state().phase).toBe('finished')
  })

  it('finishes when everyone is gone, if at least one player ended', () => {
    const r = running(['a', 'b'])
    r.report(end(r.ids.a, 100))
    r.leave('a')
    r.wait(10_000)
    r.leave('b')
    r.wait(GRACE - 1)
    r.sweep()
    expect(r.state().phase).toBe('running')
    r.wait(1)
    r.sweep()
    expect(r.state().phase).toBe('finished')
  })

  it('never finishes a room where nobody has ended', () => {
    const r = running(['a', 'b'])
    r.leave('a')
    r.leave('b')
    r.wait(GRACE * 3)
    r.sweep()
    expect(r.state().phase).toBe('running')
  })

  it('never waits on an open stream, however quiet', () => {
    const r = running(['a', 'b'])
    r.report(end(r.ids.a, 100))
    r.wait(GRACE * 3)
    r.sweep()
    expect(r.state().phase).toBe('running')
  })
})

describe('a finish by the host', () => {
  it('stays final', () => {
    const r = running(['a', 'b'])
    r.report(prog(r.ids.b, 3, 30))
    r.rooms.finish(r.code, r.hostToken)
    expect(error(() => r.report(end(r.ids.b, 500)))).toBe('not_running')
    expect(error(() => r.week('b', 2))).toBe('not_running')
    r.wait(GRACE)
    r.sweep()
    expect(error(() => r.report(end(r.ids.b, 500)))).toBe('not_running')
    expect(r.state().players[1].total).toBe(30)
  })

  it('adds nothing to the public state', () => {
    const r = running(['a'])
    r.rooms.finish(r.code, r.hostToken)
    expect(Object.keys(r.state()).sort()).toEqual(['code', 'phase', 'players', 'seed', 'standings'])
    expect(JSON.stringify(r.sent)).not.toContain(r.hostToken)
  })
})
