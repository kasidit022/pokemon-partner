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

import { waveOf, TIERS, RUNNERS, roleOf, buffOf } from './defense'
import { sp } from './engine'

describe('base defense waves', () => {
  it('start with Rattata, keep one species a swarm, send runners and bosses on their waves', () => {
    expect(waveOf(1).species).toEqual([19])
    expect(new Set(waveOf(1).foes.map((f) => f.sp)).size).toBe(1)
    expect(waveOf(3).kind).toBe('swarm')
    const fast = waveOf(DEFENSE.swarmEvery)
    expect(fast.kind).toBe('fast')
    expect(RUNNERS.flat()).toContain(fast.species[0])
    expect(fast.foes.every((f) => f.fast)).toBe(true)
    const boss = waveOf(DEFENSE.bossEvery)
    expect(boss.foes.filter((f) => f.boss).length).toBe(1)
    expect(sp(waveOf(20).foes.find((f) => f.boss)!.sp).legend).toBe(true)
    expect(waveOf(DEFENSE.mixFrom).kind).toBe('mixed')
    for (const id of [...TIERS.flat(), ...RUNNERS.flat()]) expect(sp(id)).toBeTruthy()
  })
  it('give water and ice frost, electric paralysis, psychic and ghost confusion, fairies a buff', () => {
    expect([roleOf(7), roleOf(124), roleOf(25), roleOf(63), roleOf(92), roleOf(35), roleOf(4)]).toEqual(['frost', 'frost', 'par', 'confuse', 'confuse', 'buff', 'splash'])
    expect(buffOf(5, 1)).toBeGreaterThan(buffOf(1, 0))
  })
})

import { GRID, SPAWN, EXIT, START_ROCKS, flow, routeOf, nextCell, cellXY, cellAt, noBuild } from './defense'

describe('base defense maze', () => {
  it('walks the starting rocks as a winding road from the way in to the base', () => {
    const d = flow(new Set(START_ROCKS))
    expect(d[SPAWN]).toBeLessThan(Infinity)
    const r = routeOf(d)
    expect(r[0]).toBe(SPAWN)
    expect(r[r.length - 1]).toBe(EXIT)
    expect(r.length).toBeGreaterThan(35)
    expect(r.some((k) => START_ROCKS.includes(k))).toBe(false)
    const open = routeOf(flow(new Set()))
    expect(open.length).toBeLessThan(r.length)
  })
  it('goes round what is put in its way, and finds no way when shut', () => {
    const d = flow(new Set())
    const k = nextCell(d, SPAWN)
    const d2 = flow(new Set([k]))
    expect(nextCell(d2, SPAWN)).not.toBe(k)
    const wall = new Set(Array.from({ length: GRID.cols }, (_, c) => 5 * GRID.cols + c))
    expect(flow(wall)[SPAWN]).toBe(Infinity)
    expect(cellAt(...cellXY(EXIT))).toBe(EXIT)
    expect([noBuild(SPAWN), noBuild(EXIT), noBuild(cellAt(200, 200))]).toEqual([true, true, false])
  })
})
