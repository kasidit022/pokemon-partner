import { describe, expect, it } from 'vitest'
import { newGame, newMon, setHeld, gain } from './engine'
import { GYM, HELD, levelCoins } from './tuning'
import { GYMS, MOVES, aiMove, applyGym, badges, fighter, fighterOf, gymLevel, gymReward, gymTeam, myTeam, resolve } from './battle'
import { playerStats } from './boss'
import { ITEMS } from './items'

describe('rock-paper-scissors battle', () => {
  const pair = () => [fighter(25, 20), fighter(4, 20)] as const
  it('attack beats charge, charge beats guard, guard beats attack', () => {
    let [a, b] = pair()
    expect(resolve(a, b, 'atk', 'chg')).toMatchObject({ win: 'a', toA: 0 })
    expect(b.hp).toBeLessThan(b.max)
    ;[a, b] = pair()
    expect(resolve(a, b, 'chg', 'grd').win).toBe('a')
    expect([a.gauge, b.hp < b.max]).toEqual([GYM.charge, true])
    ;[a, b] = pair()
    expect(resolve(a, b, 'atk', 'grd')).toMatchObject({ win: 'b', toB: 0 })
    expect(a.hp).toBeLessThan(a.max)
  })
  it('turns a full gauge into a special that even a guard only halves', () => {
    const [a, b] = pair()
    const plain = resolve(fighter(25, 20), fighter(4, 20), 'atk', 'chg').toB
    a.gauge = 100
    const r = resolve(a, b, 'atk', 'grd')
    expect([r.specA, a.gauge, r.toA]).toEqual([true, 0, 0])
    expect(r.toB).toBeGreaterThan(plain)
  })
  it('always ends, whatever is played', () => {
    let i = 0
    const rnd = () => ((i++ * 7919) % 1000) / 1000
    const [a, b] = pair()
    let n = 0
    while (a.hp > 0 && b.hp > 0 && n++ < 500) resolve(a, b, MOVES[Math.floor(rnd() * 3)], aiMove(b, a, [1, 1, 1], rnd))
    expect(n).toBeLessThan(500)
  })
  it('makes level, training and held items count', () => {
    expect(fighter(25, 50).pow).toBeGreaterThan(fighter(25, 10).pow * 2)
    expect(fighter(25, 20, { held: 'power-band' }).pow).toBeCloseTo(fighter(25, 20).pow * HELD.power)
    expect(fighter(25, 20, { held: 'heart-charm' }).max).toBeGreaterThan(fighter(25, 20).max)
    expect(fighter(25, 20, { sta: 1000 }).max).toBeGreaterThan(fighter(25, 20).max)
  })
})

describe('gyms', () => {
  it('are eight teams of three that exist, each stronger than the last, with a gift that is an item', () => {
    expect(GYMS).toHaveLength(8)
    for (let i = 0; i < GYMS.length; i++) {
      const team = gymTeam(i)
      expect(team).toHaveLength(3)
      for (const f of team) expect(f.max).toBeGreaterThan(0)
      expect(ITEMS.some((x) => x.id === GYMS[i].gift)).toBe(true)
      if (i) expect(gymLevel(i, 0)).toBeGreaterThan(gymLevel(i - 1, 0))
    }
  })
  it('give the badge and the gift once, then a smaller rematch fee once a day', () => {
    const t = newGame('x', 1).trainer
    const now = new Date(2026, 11, 8, 12).getTime()
    const first = gymReward(t, 0, true, now)
    expect(first).toMatchObject({ first: true, coins: GYM.coins, gift: GYMS[0].gift })
    applyGym(t, 0, first, now)
    expect([badges(t), t.inv[GYMS[0].gift], t.coins]).toEqual([1, 1, 300 + GYM.coins])
    const again = gymReward(t, 0, true, now)
    expect(again).toMatchObject({ first: false, gift: null, coins: GYM.coins * GYM.rematch })
    applyGym(t, 0, again, now)
    expect(gymReward(t, 0, true, now).coins).toBe(0)
    expect(gymReward(t, 0, false, now)).toMatchObject({ coins: 0, gift: null })
    expect(badges(t)).toBe(1)
  })
  it('send the active partner first and leave out those that are away', () => {
    const g = newGame('x', 1)
    const b = newMon(4)
    const c = newMon(7)
    c.camp = { start: 0, hours: 1 }
    g.mons.push(b, c)
    expect(myTeam(g.mons, b.id).map((m) => m.id)).toEqual([b.id, g.mons[0].id])
    expect(fighterOf(b).lv).toBe(b.lv)
  })
})

describe('held items', () => {
  it('go on and come off through the bag, one per partner', () => {
    const g = newGame('x', 1)
    const m = g.mons[0]
    expect(setHeld(g, m, 'power-band')).toBe(false)
    g.trainer.inv['power-band'] = 1
    g.trainer.inv['lucky-egg'] = 1
    expect(setHeld(g, m, 'power-band')).toBe(true)
    expect([m.held, g.trainer.inv['power-band']]).toEqual(['power-band', 0])
    expect(setHeld(g, m, 'lucky-egg')).toBe(true)
    expect([m.held, g.trainer.inv['power-band'], g.trainer.inv['lucky-egg']]).toEqual(['lucky-egg', 1, 0])
    setHeld(g, m, '')
    expect([m.held, g.trainer.inv['lucky-egg']]).toEqual([undefined, 1])
  })
  it('do what they say', () => {
    const a = newMon(25)
    const b = newMon(25, { held: 'power-band' })
    expect(playerStats(b, 3).dmg).toBeCloseTo(playerStats(a, 3).dmg * HELD.power)
    expect(playerStats(newMon(25, { held: 'heart-charm' }), 3).hearts).toBe(playerStats(a, 3).hearts + 1)
    expect(playerStats(newMon(25, { held: 'quick-claw' }), 3).fireEvery).toBeLessThan(playerStats(a, 3).fireEvery)
    expect(levelCoins(10, 'amulet-coin')).toBeCloseTo(levelCoins(10) * HELD.coin)
    const e = newMon(25, { held: 'lucky-egg' })
    gain(e, { exp: 10 })
    expect(e.exp).toBe(10 * HELD.egg)
  })
})
