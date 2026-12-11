import { describe, expect, it } from 'vitest'
import { newMon } from './engine'
import { formAt, nextEvo, towerStats } from './defense'
import { DEFENSE } from './tuning'

describe('base defense towers', () => {
  it('evolve in the match at the upgrade levels while they have a next stage', () => {
    const m = newMon(4)
    expect(formAt(m, 1).sp).toBe(4)
    expect(formAt(m, DEFENSE.evoAt[0]).sp).toBe(5)
    expect(formAt(m, DEFENSE.evoAt[1]).sp).toBe(6)
    expect(formAt(m, DEFENSE.maxLv)).toEqual({ sp: 6, evos: 2 })
    expect(nextEvo(m, 1)).toEqual({ at: DEFENSE.evoAt[0], sp: 5 })
    expect(nextEvo(m, DEFENSE.evoAt[1])).toBeNull()
    // a grown one stays as it is, a two-stage line stops after one
    expect(formAt(newMon(6), DEFENSE.maxLv).evos).toBe(0)
    expect(formAt(newMon(25), DEFENSE.maxLv)).toEqual({ sp: 26, evos: 1 })
    // the partner itself does not change
    expect(m.sp).toBe(4)
  })
  it('get much stronger when they evolve, and a split line always takes the same branch', () => {
    const m = newMon(4)
    const lv = DEFENSE.evoAt[0]
    expect(towerStats(m, lv).dmg).toBeGreaterThan(towerStats(m, lv - 1).dmg * DEFENSE.upDmg * DEFENSE.evoBoost)
    const eevee = newMon(133)
    expect(formAt(eevee, 15).sp).toBe(formAt(eevee, 15).sp)
    expect(formAt(eevee, 15).sp).not.toBe(133)
  })
})
