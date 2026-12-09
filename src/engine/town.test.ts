import { describe, expect, it } from 'vitest'
import { addMon, newGame, newMon } from './engine'
import { TOWN } from './tuning'
import * as W from './town'
import type { Game } from './types'

const H = 36e5
const NOON = new Date(2026, 11, 9, 12).getTime()

/** A game with Bulbasaur active, and Charmander, Squirtle, Geodude, Rattata and Pidgey at home. */
function game(): Game {
  const g = newGame('x', 1, NOON)
  for (const id of [4, 7, 74, 19, 16]) addMon(g, newMon(id, { lv: 10 }, NOON))
  W.ensureTown(g.trainer, NOON)
  return g
}
const mon = (g: Game, sp: number) => g.mons.find((m) => m.sp === sp)!
const rich = (g: Game) => Object.assign(g.trainer.town!.stock, { wood: 999, stone: 999, brick: 999 })

describe('town: clearing', () => {
  it('opens the quarry after three forest plots, needs better tools for later plots, and pays wood or stone', () => {
    const g = game()
    const town = g.trainer.town!
    expect(W.clearError(town, 'quarry', 0)).toBe('locked')
    expect(W.clearError(town, 'forest', TOWN.plots - 1)).toBe('tool')
    for (const i of [0, 1, 2]) expect(W.clearPlot(g, 'forest', i, NOON, () => 0.99)!.res).toBe('wood')
    expect(W.clearError(town, 'forest', 0)).toBe('done')
    expect(W.clearError(town, 'quarry', 0)).toBe(null)
    expect(town.stock.wood).toBe(3 * TOWN.plotYield + 3 * TOWN.plotYieldPer)
    expect(W.plotHp('quarry', 4)).toBeGreaterThan(W.plotHp('forest', 4))
  })
  it('hits harder with a better tool, a fitting type and the sweet spot', () => {
    const g = game()
    const b = mon(g, 1)
    const base = W.tapDamage(mon(g, 4), 'forest', 1, false)
    expect(W.tapDamage(b, 'forest', 1, false)).toBeGreaterThan(W.tapDamage(b, 'quarry', 1, false))
    expect(W.tapDamage(mon(g, 4), 'forest', 2, false)).toBeCloseTo(base * TOWN.tool[1])
    expect(W.tapDamage(mon(g, 4), 'forest', 1, true)).toBeCloseTo(base * TOWN.sweet)
  })
  it('hides something under some plots', () => {
    const g = game()
    const r = W.clearPlot(g, 'forest', 0, NOON, () => 0)!
    expect(r.find).not.toBeNull()
  })
})

describe('town: work', () => {
  it('lets only the right type take an element job, anyone a universal one, and never the active partner', () => {
    const g = game()
    for (const i of [0, 1, 2]) W.clearPlot(g, 'forest', i, NOON, () => 0.99)
    expect(W.workError(g, mon(g, 4), 'log')).toBe('type')
    expect(W.workError(g, mon(g, 4), 'twigs')).toBe(null)
    expect(W.workError(g, mon(g, 1), 'log')).toBe('active')
    expect(W.workError(g, mon(g, 74), 'quarry')).toBe('full')
  })
  it('fills the places automatically, element jobs first, within the houses', () => {
    const g = game()
    rich(g)
    for (const i of [0, 1, 2]) W.clearPlot(g, 'forest', i, NOON, () => 0.99)
    W.clearPlot(g, 'quarry', 0, NOON, () => 0.99)
    W.place(g.trainer.town!, 'kiln', 0, 0)
    W.place(g.trainer.town!, 'nursery', 1, 0)
    expect(W.autoAssign(g)).toBe(TOWN.baseWorkers)
    expect(mon(g, 74).job).toBe('quarry')
    expect(mon(g, 4).job).toBe('kiln')
    expect(mon(g, 7).job).toBe('water')
    W.place(g.trainer.town!, 'house-wood', 2, 0)
    expect(W.autoAssign(g)).toBe(5)
  })
  it('makes stock over real time, only up to the cap, and the kiln turns stone into bricks', () => {
    const g = game()
    const town = g.trainer.town!
    for (const i of [0, 1, 2]) W.clearPlot(g, 'forest', i, NOON, () => 0.99)
    W.clearPlot(g, 'quarry', 0, NOON, () => 0.99)
    town.stock.stone = 300
    W.place(town, 'kiln', 0, 0)
    W.assign(g, mon(g, 74), 'quarry')
    W.assign(g, mon(g, 4), 'kiln')
    const stone0 = town.stock.stone
    W.tickTown(g, NOON + 2 * H, () => 0.99)
    const quarry = W.rate(g, mon(g, 74), 'quarry')
    expect(town.buf.quarry).toBeCloseTo(quarry * 2)
    expect(town.buf.kiln).toBeCloseTo(W.rate(g, mon(g, 4), 'kiln') * 2)
    expect(town.stock.stone).toBeCloseTo(stone0 - town.buf.kiln * TOWN.kilnStone)
    W.collect(town)
    town.stock.stone = TOWN.kilnKeep + 10
    W.tickTown(g, NOON + 3 * H, () => 0.99)
    expect(town.stock.stone).toBeCloseTo(TOWN.kilnKeep)
    W.tickTown(g, NOON + 100 * H, () => 0.99)
    expect(town.buf.quarry).toBeCloseTo(quarry * TOWN.capHours)
    const got = W.collect(town)
    expect(got.stone).toBe(Math.floor(quarry * TOWN.capHours))
  })
  it('gives haulers and waterers a boost, and the normal type a bonus at universal jobs', () => {
    const g = game()
    rich(g)
    for (const i of [0, 1, 2]) W.clearPlot(g, 'forest', i, NOON, () => 0.99)
    const ratt = mon(g, 19)
    const char = mon(g, 4)
    expect(W.rate(g, ratt, 'twigs')).toBeCloseTo(W.rate(g, char, 'twigs') * TOWN.normalBonus)
    const before = W.rate(g, char, 'twigs')
    W.place(g.trainer.town!, 'warehouse', 0, 0)
    W.assign(g, mon(g, 16), 'haul')
    expect(W.rate(g, char, 'twigs')).toBeCloseTo(before * (1 + TOWN.haul))
  })
  it('drops jobs that no longer fit: the partner made active, or a building taken down', () => {
    const g = game()
    rich(g)
    const town = g.trainer.town!
    W.place(town, 'kiln', 0, 0)
    W.assign(g, mon(g, 4), 'kiln')
    W.remove(town, W.at(town, 0, 0))
    W.tickTown(g, NOON + H)
    expect(mon(g, 4).job).toBeUndefined()
    expect(town.stock).toEqual({ wood: 999, stone: 999, brick: 999 })
  })
})

describe('town: building and moving in', () => {
  it('builds only what is affordable on a free tile, and ranks the town by score', () => {
    const g = game()
    const town = g.trainer.town!
    expect(W.place(town, 'house-wood', 0, 0)).toBe(false)
    rich(g)
    expect(W.place(town, 'house-wood', 0, 0)).toBe(true)
    expect(W.place(town, 'chair', 0, 0)).toBe(false)
    expect(W.place(town, 'chair', TOWN.grid.w, 0)).toBe(false)
    expect(W.move(town, 0, 3, 3)).toBe(true)
    expect(W.workerCap(town)).toBe(TOWN.baseWorkers + 2)
    for (let i = 0; i < 6; i++) W.place(town, 'statue', i, 5)
    expect(W.rank(town).i).toBeGreaterThan(0)
  })
  it('draws pokemon of the habitat types, who join when taken in', () => {
    const g = game()
    rich(g)
    const town = g.trainer.town!
    W.tickTown(g, NOON + 10 * H, () => 0)
    expect(town.visitors.length).toBe(0)
    W.place(town, 'pond', 0, 0)
    W.tickTown(g, NOON + 20 * H, () => 0)
    expect(town.visitors.length).toBe(TOWN.movePending)
    const n = g.mons.length
    const m = W.answerVisitor(g, 0, true)!
    expect(m.sp).toBeGreaterThan(0)
    expect(g.mons.length).toBe(n + 1)
    expect(W.answerVisitor(g, 0, false)).toBeNull()
    expect(town.visitors.length).toBe(TOWN.movePending - 2)
  })
})
