import { describe, expect, it } from 'vitest'
import { fresh, step, type Cfg } from './Boss'
import * as B from '../engine/boss'
import { newMon } from '../engine/engine'
import { BOSS } from '../engine/tuning'

const cfgFor = (bossId: number, lv: number): Cfg => {
  const m = newMon(25)
  m.lv = lv
  return { ...B.playerStats(m, bossId), ...B.bossStats(0, bossId), p1: 'fan', p2: 'rain', color: '#fff', bcolor: '#f00', arceus: bossId === B.ARCEUS }
}

/** Plays a fight with a partner that just stays under the boss and walks to what falls. */
function play(bossId: number, lv: number) {
  const c = cfgFor(bossId, lv)
  const w = fresh(500, c.hearts, c.hp)
  let res: 'play' | 'win' | 'lose' = 'play'
  let ups = 0
  for (let i = 0; i < 60 * 400 && res === 'play'; i++) {
    w.tx = w.drops[0]?.x ?? w.bx
    res = step(w, 1 / 60, c, () => {})
    ups = Math.max(ups, w.ups.multi + w.ups.spread + w.ups.rapid + w.ups.power)
  }
  return { res, w, c, ups }
}

describe('boss fight simulation', () => {
  it('runs to an end, with power-ups that stack', () => {
    const r = play(6, 60)
    expect(r.res).not.toBe('play')
    expect(r.w.bhp).toBeLessThan(r.c.hp)
    expect(r.ups).toBeGreaterThan(0)
    expect(Math.max(...Object.values(r.w.ups))).toBeLessThanOrEqual(BOSS.upMax)
  })
  it('is always lost against Arceus, which takes no damage', () => {
    const r = play(B.ARCEUS, 100)
    expect(r.res).toBe('lose')
    expect(r.w.bhp).toBe(r.c.hp)
    expect(r.w.t).toBeLessThanOrEqual(BOSS.arceus.endSec + 0.1)
  })
})
