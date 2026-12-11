import { describe, expect, it } from 'vitest'
import { newGame, newMon, setHeld, gain } from './engine'
import { GYM, HELD, levelCoins } from './tuning'
import { GYMS, MOVES, aiMove, applyGym, badges, fighter, fighterOf, floorLevel, floorSpecies, floorTeam, gymOf, gymReward, isBoss, myTeam, resolve, topFloor, type Fighter } from './battle'
import { playerStats } from './boss'
import { ITEMS } from './items'

describe('rock-paper-scissors battle', () => {
  const pair = () => [fighter(25, 20), fighter(4, 20)] as const
  it('rock beats scissors, scissors beat paper, paper beats rock; a draw chips both', () => {
    let [a, b] = pair()
    expect(resolve(a, b, 'rock', 'scissors')).toMatchObject({ win: 'a', toA: 0 })
    expect(b.hp).toBeLessThan(b.max)
    ;[a, b] = pair()
    expect(resolve(a, b, 'scissors', 'paper').win).toBe('a')
    ;[a, b] = pair()
    expect(resolve(a, b, 'rock', 'paper')).toMatchObject({ win: 'b', toB: 0 })
    ;[a, b] = pair()
    const d = resolve(a, b, 'paper', 'paper')
    expect(d.win).toBe('draw')
    expect(d.toA > 0 && d.toB > 0).toBe(true)
  })
  it('fires the ultimate on the third win and empties the gauge', () => {
    const [a, b] = pair()
    const one = resolve(a, b, 'rock', 'scissors')
    resolve(a, b, 'rock', 'scissors')
    expect(a.gauge).toBeGreaterThan(60)
    const r = resolve(a, b, 'rock', 'scissors')
    expect([r.specA, a.gauge]).toEqual([true, 0])
    expect(r.toB).toBeGreaterThan(one.toB * 2)
  })
  it('lets the computer read the last hand', () => {
    expect(aiMove([1, 1, 1], 1, 'rock')).toBe('paper')
    expect(aiMove([1, 0, 0], 0, 'rock')).toBe('rock')
  })
  it('always ends, whatever is played', () => {
    let i = 0
    const rnd = () => ((i++ * 7919) % 1000) / 1000
    const [a, b] = pair()
    let n = 0
    while (a.hp > 0 && b.hp > 0 && n++ < 500) resolve(a, b, MOVES[Math.floor(rnd() * 3)], aiMove([1, 1, 1], 0, undefined, rnd))
    expect(n).toBeLessThan(500)
  })
  it('makes level, training and held items count', () => {
    expect(fighter(25, 50).pow).toBeGreaterThan(fighter(25, 10).pow * 2)
    expect(fighter(25, 20, { held: 'power-band' }).pow).toBeCloseTo(fighter(25, 20).pow * HELD.power)
    expect(fighter(25, 20, { held: 'heart-charm' }).max).toBeGreaterThan(fighter(25, 20).max)
    expect(fighter(25, 20, { sta: 1000 }).max).toBeGreaterThan(fighter(25, 20).max)
  })
})

describe('the gym tower', () => {
  it('has a hundred floors in ten gyms, a leader every tenth, stronger as it climbs', () => {
    expect(GYMS).toHaveLength(10)
    for (let f = 1; f <= 100; f++) {
      const team = floorTeam(f)
      expect(team.length).toBeGreaterThan(0)
      for (const x of team) expect(x.max).toBeGreaterThan(0)
      if (isBoss(f)) expect(floorSpecies(f)).toEqual(GYMS[gymOf(f)].team)
      else for (const id of floorSpecies(f)) expect(id).toBeGreaterThan(0)
      if (f > 1) expect(floorLevel(f)).toBeGreaterThanOrEqual(floorLevel(f - 1) - 5)
    }
    expect([isBoss(10), isBoss(11), gymOf(10), gymOf(11), gymOf(100)]).toEqual([true, false, 0, 1, 9])
    expect(floorLevel(100, 2)).toBe(100)
    for (const y of GYMS) expect(ITEMS.some((x) => x.id === y.gift)).toBe(true)
  })
  it('pays a first clear in full and a leader its badge and gift, a cleared floor a share', () => {
    const t = newGame('x', 1).trainer
    const r1 = gymReward(t, 1, true)
    expect(r1).toMatchObject({ first: true, coins: GYM.coins + GYM.coinsPerFloor, gift: null })
    applyGym(t, 1, r1)
    expect([topFloor(t), t.coins]).toEqual([1, 300 + r1.coins])
    expect(gymReward(t, 1, true)).toMatchObject({ first: false, coins: Math.round(r1.coins * GYM.rematch) })
    expect(gymReward(t, 2, false)).toMatchObject({ coins: 0, first: false })
    t.gym!.floor = 9
    const boss = gymReward(t, 10, true)
    expect(boss.gift).toBe(GYMS[0].gift)
    applyGym(t, 10, boss)
    expect([badges(t), t.inv[GYMS[0].gift]]).toEqual([1, 1])
  })
  it('is winnable at an even level with plain luck, and harder far below it (sim)', () => {
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const fight = (mine: Fighter[], foes: Fighter[], read: number) => {
      let i = 0
      let j = 0
      let last: (typeof MOVES)[number] | undefined
      let n = 0
      while (i < mine.length && j < foes.length && n++ < 999) {
        const mv = MOVES[Math.floor(rnd() * 3)]
        resolve(mine[i], foes[j], mv, aiMove([1, 1, 1], read, last, rnd))
        last = mv
        if (foes[j].hp <= 0) j++
        if (j < foes.length && mine[i].hp <= 0) i++
      }
      return j >= foes.length
    }
    const rate = (f: number, lv: number) => {
      let w = 0
      for (let k = 0; k < 200; k++) w += +fight([25, 6, 9].map((id) => fighter(id, lv)), floorTeam(f), 0.2)
      return w / 200
    }
    const out = [9, 10, 50, 100].map((f) => `floor ${f}: even ${rate(f, floorLevel(f))} · 10 below ${rate(f, Math.max(1, floorLevel(f) - 10))}`)
    console.log(out.join('\n'))
    expect(rate(9, floorLevel(9))).toBeGreaterThan(0.6)
    expect(rate(50, floorLevel(50) - 10)).toBeLessThan(rate(50, floorLevel(50)))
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
