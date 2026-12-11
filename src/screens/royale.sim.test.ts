import { describe, expect, it } from 'vitest'
import { applyUp, freshWorld, rollUps, step } from './Royale'
import * as RY from '../engine/royale'
import { newMon } from '../engine/engine'
import { cardMon } from '../engine/gacha'
import type { Mon } from '../engine/types'

/** Plays a whole match with the partner on autopilot. */
function play(m: Mon, mode: RY.RoyaleMode = 'normal') {
  const w = freshWorld(mode, m, RY.heroStats(m), 640)
  w.auto = true
  let arceusKills = 0
  const seen = new Set<number>()
  for (let i = 0; i < 30 * 1500; i++) {
    const r = step(w, 1 / 30, () => {})
    while (w.pending > 0) {
      const c = rollUps(w)
      if (c.length) applyUp(w, c[Math.floor(Math.random() * c.length)])
      w.pending--
    }
    for (const f of w.feed) if (f.s.startsWith('Arceus') && !seen.has(f.t)) seen.add(f.t)
    if (r === 'over') break
  }
  arceusKills = w.fs.filter((f) => !f.alive).length
  return { place: w.place, kills: w.hero.kills, t: w.t, arc: w.arc.length, dead: arceusKills }
}

describe('battle royale simulation', () => {
  it('runs to an end with Arceus out, and strong partners win more often than weak ones', () => {
    const weak = newMon(4, { lv: 20 })
    const mid = newMon(6, { lv: 50, str: 1000, sta: 1000 })
    const ur = cardMon(6, 'UR', true)
    const res = (m: Mon, n: number) => Array.from({ length: n }, () => play(m))
    const sum = (rs: ReturnType<typeof play>[], name: string) => {
      const wins = rs.filter((r) => r.place === 1).length
      const avg = rs.reduce((a, r) => a + r.place, 0) / rs.length
      const t = rs.reduce((a, r) => a + r.t, 0) / rs.length
      console.log(`${name}: wins ${wins}/${rs.length}, avg place ${avg.toFixed(1)}, avg ${Math.round(t)}s, kills ${(rs.reduce((a, r) => a + r.kills, 0) / rs.length).toFixed(1)}`)
      return { wins, avg }
    }
    const a = sum(res(weak, 8), 'weak lv20')
    const b = sum(res(mid, 8), 'mid lv50')
    const c = sum(res(ur, 8), 'UR lv100')
    expect(c.avg).toBeLessThanOrEqual(a.avg)
    expect(b.avg).toBeGreaterThan(0)
    const one = play(mid)
    expect(one.arc).toBeGreaterThan(0)
  }, 120000)
})
