import { describe, expect, it } from 'vitest'
import { content } from '../src/content'
import { BOTS, playRun } from '../src/sim/bots'
import { choose, createRun, currentView, endDay, isWorkday, net, nextDay, price, startCards } from '../src/sim/engine'
import { validateContent } from '../src/sim/validate'

describe('content tables', () => {
  it('has no broken references', () => {
    expect(validateContent(content)).toEqual([])
  })
  it('meets the content minimums', () => {
    const decisions = content.decisions.filter(d => d.kind === 'decision' && /^D\d+$/.test(d.id))
    const events = content.events.filter(e => /^S\d+$/.test(e.id))
    expect(decisions.length).toBeGreaterThanOrEqual(40)
    expect(events.length).toBeGreaterThanOrEqual(15)
    expect(content.endings.length).toBeGreaterThanOrEqual(6)
    expect(content.facts.length).toBeGreaterThanOrEqual(3)
  })
  it('uses November 2026 with 22 workdays', () => {
    const days = Array.from({ length: 30 }, (_, i) => i + 1)
    expect(days.filter(d => isWorkday(content, d)).length).toBe(22)
  })
})

describe('simulation', () => {
  it('replays the same month from the same seed and choices', () => {
    const a = playRun(content, 4821, 'typical')
    const b = playRun(content, 4821, 'typical')
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    const c = playRun(content, 4822, 'typical')
    expect(JSON.stringify(c.log)).not.toBe(JSON.stringify(a.log))
  })

  it('pays the salary on day 1 and shows guaranteed shocks', () => {
    for (const seed of [1, 2, 3, 77, 500]) {
      const s = playRun(content, seed, 'careful')
      expect(s.history[0].day).toBe(1)
      expect(s.seen.S01).toBeGreaterThanOrEqual(1)
      expect(s.seen.S02).toBeGreaterThanOrEqual(1)
      expect(s.seen.S03).toBeGreaterThanOrEqual(1)
      expect(s.endReason === 'month' ? s.day : 30).toBe(30)
      expect(s.ending).toBeTruthy()
    }
  })

  it('survives a JSON save round trip mid-month', () => {
    const s = createRun(content, 99)
    startCards(content, s)
    while (s.current) {
      const view = currentView(content, s)!
      choose(content, s, view.options.find(o => o.affordable)!.id)
    }
    endDay(content, s)
    const copy = JSON.parse(JSON.stringify(s))
    nextDay(content, s)
    nextDay(content, copy)
    expect(JSON.stringify(copy)).toBe(JSON.stringify(s))
  })

  it('raises transport prices on the fuel shock and food two days later', () => {
    const s = playRun(content, 12, 'careful')
    expect(s.mult.transport).toBeGreaterThan(1.16)
    expect(s.mult.food).toBeGreaterThan(1.05)
    const fresh = createRun(content, 12)
    expect(price(content, fresh, 'microbusLong')).toBe(12)
  })

  it('never lets a stat go out of range and always picks an ending', () => {
    for (const bot of BOTS) {
      for (let seed = 1; seed <= 60; seed += 1) {
        const s = playRun(content, seed, bot)
        for (const v of Object.values(s.stats)) {
          expect(v).toBeGreaterThanOrEqual(0)
          expect(v).toBeLessThanOrEqual(100)
        }
        expect(s.money).toBeGreaterThanOrEqual(0)
        expect(content.endings.some(e => e.id === s.ending)).toBe(true)
        expect(Number.isFinite(net(s))).toBe(true)
      }
    }
  })
})
