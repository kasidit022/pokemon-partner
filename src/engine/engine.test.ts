import { describe, expect, it } from 'vitest'
import { DEX, canTrain, catchChance, eggSpecies, eligibleEvos, evolve, gain, newGame, newMon, rollEncounters, tickMon, tierName, trained } from './engine'
import { expToNext, DECAY } from './tuning'
import * as E2 from './engine'

const NOON = new Date(2026, 0, 10, 12).getTime()
const MIDNIGHT = new Date(2026, 0, 10, 0, 30).getTime()

describe('dex', () => {
  it('has 386 species with names and types', () => {
    expect(DEX).toHaveLength(386)
    expect(DEX[24].en).toBe('Pikachu')
    expect(DEX.every((s) => s.types.length > 0)).toBe(true)
  })
})

describe('decay', () => {
  it('drops hunger and mood over time while awake', () => {
    const m = newMon(25, { last: NOON - 2 * 36e5, hunger: 80, mood: 70 })
    tickMon(m, NOON)
    expect(m.hunger).toBeCloseTo(72)
    expect(m.mood).toBeCloseTo(64)
  })
  it('restores energy while asleep and halves in the PC', () => {
    const a = newMon(25, { last: NOON - 36e4, energy: 10, sleeping: true }) // six minutes
    tickMon(a, NOON)
    expect(a.energy).toBeCloseTo(10 + DECAY.asleep.energy / 10)
    const b = newMon(25, { last: NOON - 2 * 36e5, hunger: 80, loc: 'pc' })
    tickMon(b, NOON)
    expect(b.hunger).toBeCloseTo(76)
  })
  it('caps offline time at 72h', () => {
    const m = newMon(25, { last: NOON - 1000 * 36e5, bond: 500 })
    tickMon(m, NOON)
    expect(m.hunger).toBe(0)
    expect(m.bond).toBeGreaterThan(400)
  })
})

describe('levels', () => {
  it('levels up across several levels', () => {
    const m = newMon(1)
    m.lv = 1
    const ups = gain(m, { exp: expToNext(1) + expToNext(2) + 1 })
    expect(ups).toBe(2)
    expect(m.lv).toBe(3)
    expect(m.exp).toBe(1)
  })
  it('names bond tiers', () => {
    expect(tierName(0)).toBe('แปลกหน้า')
    expect(tierName(360)).toBe('สนิทกัน')
    expect(tierName(1500)).toBe('คู่หูชั่วชีวิต')
  })
  it('refuses training when tired or hungry', () => {
    expect(canTrain(newMon(1, { energy: 5 }))).toBe('tired')
    expect(canTrain(newMon(1, { hunger: 5 }))).toBe('hungry')
    expect(canTrain(newMon(1, { sleeping: true }))).toBe('sleep')
    expect(canTrain(newMon(1))).toBe(null)
  })
  it('counts streaks across days', () => {
    const g = newGame('A', 1)
    trained(g.trainer, NOON - 864e5)
    trained(g.trainer, NOON)
    trained(g.trainer, NOON + 1000)
    expect(g.trainer.streak.n).toBe(2)
  })
})

describe('evolution', () => {
  it('level evolution', () => {
    const m = newMon(1, { lv: 16 })
    expect(eligibleEvos(m, {}).map((e) => e.to)).toEqual([2])
  })
  it('eevee: stones in bag and day/night friendship', () => {
    const m = newMon(133, { bond: 400 })
    expect(eligibleEvos(m, { 'fire-stone': 1 }, NOON).map((e) => e.to).sort()).toEqual([136, 196])
    expect(eligibleEvos(m, {}, MIDNIGHT).map((e) => e.to)).toEqual([197])
  })
  it('trade evolution consumes link cable and held item', () => {
    const g = newGame('A', 95)
    const m = g.mons[0]
    g.trainer.inv = { 'link-cable': 1, 'metal-coat': 1 }
    const evs = eligibleEvos(m, g.trainer.inv)
    expect(evs.map((e) => e.to)).toEqual([208])
    evolve(g, m, evs[0])
    expect(m.sp).toBe(208)
    expect(g.trainer.inv['link-cable']).toBe(0)
    expect(g.trainer.inv['metal-coat']).toBe(0)
  })
  it('tyrogue follows trained stats', () => {
    const m = newMon(236, { lv: 20, str: 200, sta: 50 })
    expect(eligibleEvos(m, {}).map((e) => e.to)).toEqual([106])
    m.str = 100; m.sta = 100
    expect(eligibleEvos(m, {}).map((e) => e.to)).toEqual([237])
  })
})

describe('wild', () => {
  it('rolls encounters per 10 minutes and never legendaries', () => {
    let s = 1
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const all = Array.from({ length: 200 }, () => rollEncounters(60, NOON, rnd)).flat()
    expect(all.length).toBeGreaterThan(500)
    expect(all.every((id) => !DEX[id - 1].legend)).toBe(true)
    expect(rollEncounters(9, NOON, rnd)).toHaveLength(0)
  })
  it('catch chance rises with bond and ball', () => {
    expect(catchChance(1, 1000, 1.5)).toBeGreaterThan(catchChance(1, 0, 1))
    expect(catchChance(144, 0)).toBeLessThan(0.3)
  })
  it('eggs are babies or basic forms', () => {
    for (let i = 0; i < 50; i++) {
      const s = DEX[eggSpecies() - 1]
      expect(s.legend).toBe(false)
      expect(s.baby || !s.from).toBe(true)
    }
  })
})

describe('bag', () => {
  it('lists which owned Pokemon can use an item and what is missing', () => {
    const g = E2.newGame('t', 25, NOON) // Pikachu
    g.mons.push(E2.newMon(93), E2.newMon(95)) // Haunter, Onix
    g.trainer.inv = { 'thunder-stone': 1, 'metal-coat': 1 }
    expect(E2.itemUsers(g, 'thunder-stone').map((u) => [u.mon.sp, u.evo.to, u.missing])).toEqual([[25, 26, null]])
    expect(E2.itemUsers(g, 'metal-coat').map((u) => [u.mon.sp, u.missing])).toEqual([[95, 'link-cable']])
    g.trainer.inv['link-cable'] = 1
    const cable = E2.itemUsers(g, 'link-cable')
    expect(cable.map((u) => u.mon.sp).sort()).toEqual([93, 95])
    expect(cable.every((u) => u.missing === null)).toBe(true)
    expect(E2.itemUsers(g, 'fire-stone')).toEqual([])
    expect(E2.itemSpecies('sun-stone').map((s) => s.en)).toEqual(['Gloom', 'Sunkern'])
  })
})
describe('black Pikachu', () => {
  it('is given once, after a boss win with the boss level it asks for open', async () => {
    const { giftBlackPika, newGame, sp, wildWeights, eggSpecies, DEX } = await import('./engine')
    const { BLACK_PIKA } = await import('./tuning')
    const g = newGame('x', 1)
    expect(giftBlackPika(g)).toBeNull()
    g.trainer.boss.rank = BLACK_PIKA.rank
    const m = giftBlackPika(g)!
    expect([m.sp, m.lv, m.fav, sp(m.sp).en]).toEqual([BLACK_PIKA.id, BLACK_PIKA.lv, true, 'Black Pikachu'])
    expect(giftBlackPika(g)).toBeNull()
    expect(g.mons).toHaveLength(2)
    expect(g.trainer.seen).not.toContain(BLACK_PIKA.id)
    expect(DEX.some((s) => s.id === BLACK_PIKA.id)).toBe(false)
    expect(wildWeights().some(([id]) => id === BLACK_PIKA.id)).toBe(false)
    expect(eggSpecies(() => 0.5)).not.toBe(BLACK_PIKA.id)
  })
})
