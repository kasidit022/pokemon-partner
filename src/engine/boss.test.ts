import { describe, expect, it } from 'vitest'
import { DEX, gainParty, newGame, newMon, sp, useCandy } from './engine'
import { BOSS, CAMP, RATE, WORK, levelCoins } from './tuning'
import { campError, campFee, campGains, collectCamp, inCamp, sendToCamp, workItems } from './camp'
import { ARCEUS, applyBoss, arceusReward, bossReward, bossStats, pickBoss, playerStats, rootOf, typeMult } from './boss'

const NOON = new Date(2026, 11, 8, 12).getTime()

describe('type match-ups', () => {
  it('is strong, even or weak', () => {
    expect(typeMult('fire', ['grass'])).toBe(BOSS.strong)
    expect(typeMult('fire', ['water'])).toBe(BOSS.weak)
    expect(typeMult('fire', ['normal'])).toBe(1)
    expect(typeMult('fire', ['grass', 'bug'])).toBe(BOSS.strong) // twice strong is still strong
    expect(typeMult('electric', ['ground'])).toBe(BOSS.weak) // no effect counts as weak
    expect(typeMult('water', ['fire', 'water'])).toBe(1)
  })
})

describe('boss fights', () => {
  it('picks fully grown bosses and keeps legendaries for later ranks', () => {
    let i = 0
    const rnd = () => (i++ % 97) / 97
    for (let k = 0; k < 97; k++) {
      const s = sp(pickBoss(0, rnd))
      expect(s.legend).toBe(false)
      expect(s.evos.some((e) => e.to <= DEX.length)).toBe(false)
    }
  })

  it('finds the first stage of a line', () => {
    expect(rootOf(6)).toBe(4)
    expect(rootOf(25)).toBe(172)
    expect(rootOf(143)).toBe(143)
  })

  it('gets harder with rank, and training makes the partner stronger', () => {
    expect(bossStats(5).hp).toBeGreaterThan(bossStats(0).hp)
    expect(bossStats(99)).toEqual(bossStats(BOSS.maxRank))
    expect(bossStats(0, 143).hp).toBeGreaterThan(bossStats(0, 63).hp) // a bulky boss has more HP than a frail one
    // the species' own attack and speed count: same training, different kind
    const strong = playerStats(newMon(150, { lv: 5 }, NOON), 143)
    const meek = playerStats(newMon(129, { lv: 5 }, NOON), 143)
    expect(strong.power).toBeGreaterThan(meek.power * 2)
    expect(strong.fireEvery).toBeLessThan(meek.fireEvery)
    expect(playerStats(newMon(143, {}, NOON), 150).bulky).toBe(true)
    const weak = newMon(4, {}, NOON) // fire
    const fit = newMon(4, { str: 1000, sta: 1000, mind: 1000 }, NOON)
    const a = playerStats(weak, 3) // against grass and poison
    const b = playerStats(fit, 3)
    expect(a).toMatchObject({ type: 'fire', mult: BOSS.strong, resist: true, hearts: BOSS.hearts + 1, special: 'blast' })
    expect(b.dmg).toBeGreaterThan(a.dmg)
    expect(b.hearts).toBeGreaterThan(a.hearts)
    expect(b.charge).toBeGreaterThan(a.charge)
    expect(playerStats(weak, 9).mult).toBe(BOSS.weak)
  })

  it('pays a win, raises the rank, and stops paying coins after the daily wins', () => {
    const g = newGame('t', 25, NOON)
    const r = bossReward(g.trainer, true, 1, 6, NOON, () => 0)
    expect(r).toMatchObject({ win: true, exp: BOSS.winExp, coins: BOSS.winCoins, capped: false, encounter: 4 })
    applyBoss(g.trainer, r, true, NOON)
    expect(g.trainer.boss).toMatchObject({ n: 1, wins: 1, rank: 1 })
    expect(g.trainer.coins).toBe(300 + BOSS.winCoins)
    expect(bossReward(g.trainer, true, 1, 6, NOON, () => 0.99)).toMatchObject({ exp: BOSS.winExp + BOSS.winExpPerRank, encounter: null })
    g.trainer.boss.n = BOSS.paidWinsPerDay
    expect(bossReward(g.trainer, true, 1, 6, NOON)).toMatchObject({ coins: 0, capped: true })
    expect(bossReward(g.trainer, true, 1, 6, NOON + 864e5).capped).toBe(false)
    expect(bossReward(g.trainer, true, 1, 150, NOON, () => 0).encounter).toBeNull() // legendaries cannot be caught this way
  })

  it('a loss pays a little for the damage done and keeps the rank', () => {
    const g = newGame('t', 25, NOON)
    const r = bossReward(g.trainer, false, 0.5, 6, NOON)
    expect(r).toMatchObject({ win: false, exp: BOSS.loseExp / 2, coins: 0, encounter: null })
    applyBoss(g.trainer, r, false, NOON)
    expect(g.trainer.boss).toMatchObject({ n: 0, wins: 0, rank: 0 })
  })
})

describe('EXP share', () => {
  it('gives the whole party the full EXP, and nothing else', () => {
    const g = newGame('t', 25, NOON)
    const [a] = g.mons
    const b = newMon(4, {}, NOON)
    const boxed = newMon(7, { loc: 'pc' }, NOON)
    g.mons.push(b, boxed)
    const r = gainParty(g, a, { exp: 10, bond: 5, str: 3 }, NOON)
    expect(a.exp + r.ups * 1000).toBeGreaterThan(0)
    expect([b.exp, b.bond, b.str]).toEqual([10 * RATE.exp, 0, 0])
    expect(a.bond).toBe(5 * RATE.bond)
    expect(boxed.exp).toBe(0)
    g.trainer.share = false
    gainParty(g, a, { exp: 10 }, NOON)
    expect(b.exp).toBe(10 * RATE.exp)
  })

  it('reports party members that levelled up', () => {
    const g = newGame('t', 25, NOON)
    const b = newMon(4, {}, NOON)
    g.mons.push(b)
    const r = gainParty(g, g.mons[0], { exp: 500 }, NOON)
    expect(r.ups).toBeGreaterThan(0)
    expect(r.others).toEqual([b])
    expect(b.lv).toBeGreaterThan(5)
  })
})

describe('boxing camp', () => {
  it('takes a partner that is not the active one, for free, and pays by the time spent', () => {
    const g = newGame('t', 25, NOON)
    const b = newMon(4, {}, NOON)
    g.mons.push(b)
    expect(campError(g, g.mons[0], 1)).toBe('active')
    g.trainer.coins = 0
    expect(campError(g, b, 1)).toBeNull()
    g.trainer.coins = 300
    expect(sendToCamp(g, b, 4, NOON)).toBe(true)
    expect(g.trainer.coins).toBe(300 - campFee(4))
    expect(campError(g, b, 1)).toBe('busy')
    expect(campGains(b, NOON + 2 * 36e5)).toMatchObject({ hours: 2, done: false, exp: 2 * CAMP.expPerHour, str: 2 * CAMP.strPerHour })
    expect(campGains(b, NOON + 9 * 36e5)).toMatchObject({ hours: 4, done: true, left: 0 })
    const r = collectCamp(b, NOON + 9 * 36e5)
    expect(r.exp).toBe(4 * CAMP.expPerHour)
    expect(b.camp).toBeNull()
    expect(b.str).toBe(4 * CAMP.strPerHour)
    expect(b.lv).toBeGreaterThan(5)
  })

  it('has a limited number of places', () => {
    const g = newGame('t', 25, NOON)
    const extra = Array.from({ length: CAMP.slots + 1 }, () => newMon(4, {}, NOON))
    g.mons.push(...extra)
    g.trainer.coins = 9999
    for (let i = 0; i < CAMP.slots; i++) expect(sendToCamp(g, extra[i], 1, NOON)).toBe(true)
    expect(campError(g, extra[CAMP.slots], 1)).toBe('full')
  })
})

describe('rare candy', () => {
  it('drops from a beaten boss by chance, always from a legendary one, never from a lost fight', () => {
    const g = newGame('x', 1)
    const t = g.trainer
    expect(bossReward(t, true, 1, 3, Date.now(), () => 0).candy).toBe(1)
    expect(bossReward(t, true, 1, 3, Date.now(), () => 0.99).candy).toBe(0)
    expect(bossReward(t, true, 1, 150, Date.now(), () => 0.99).candy).toBe(1)
    expect(bossReward(t, false, 0.9, 3, Date.now(), () => 0).candy).toBe(0)
    applyBoss(t, bossReward(t, true, 1, 3, Date.now(), () => 0), true)
    expect(t.inv['rare-candy']).toBe(1)
  })
  it('gives one level and keeps the EXP', () => {
    const g = newGame('x', 1)
    const m = g.mons[0]
    m.exp = 7
    expect(useCandy(g, m)).toBe(false)
    g.trainer.inv['rare-candy'] = 2
    expect(useCandy(g, m)).toBe(true)
    expect([m.lv, m.exp, g.trainer.inv['rare-candy']]).toEqual([6, 7, 1])
    m.lv = 100
    expect(useCandy(g, m)).toBe(false)
    expect(g.trainer.inv['rare-candy']).toBe(1)
  })
})

describe('work', () => {
  it('pays coins, EXP and items, and has its own places next to the camp', () => {
    const g = newGame('t', 25, NOON)
    const b = newMon(4, {}, NOON)
    const c = newMon(7, {}, NOON)
    g.mons.push(b, c)
    expect(sendToCamp(g, b, 4, NOON, 'work')).toBe(true)
    expect(sendToCamp(g, c, 1, NOON)).toBe(true)
    expect([inCamp(g, 'work').length, inCamp(g, 'camp').length, inCamp(g).length]).toEqual([1, 1, 2])
    expect(campGains(b, NOON + 2 * 36e5)).toMatchObject({ kind: 'work', coins: Math.round(2 * WORK.coinsPerHour * levelCoins(b.lv)), exp: 2 * WORK.expPerHour, str: 0 })
    const r = collectCamp(b, NOON + 5 * 36e5, g, () => 0)
    expect(g.trainer.coins).toBe(300 + Math.round(4 * WORK.coinsPerHour * levelCoins(5)))
    expect(r.items).toHaveLength(4)
    expect(g.trainer.inv[r.items[0]]).toBeGreaterThanOrEqual(4)
    expect(b.camp).toBeNull()
  })
  it('finds items by the full hour only, and never the word "stone"', () => {
    expect(workItems(0.9, () => 0)).toEqual([])
    expect(workItems(8, () => 0.99)).toEqual([])
    const seq = [0, 0.999, 0]
    expect(workItems(1, () => seq.shift()!)).toEqual([WORK.stones[0]])
  })
})

describe('boss levels, level bonuses and Arceus', () => {
  it('pays a lower level less, and only a win at the top opens the next', () => {
    const t = newGame('x', 1).trainer
    t.boss.rank = 5
    const low = bossReward(t, true, 1, 3, NOON, () => 0.99, { rank: 1 })
    const top = bossReward(t, true, 1, 3, NOON, () => 0.99)
    expect([low.rank, top.rank]).toEqual([1, 5])
    expect(low.coins).toBeLessThan(top.coins)
    applyBoss(t, low, true, NOON)
    expect(t.boss.rank).toBe(5)
    applyBoss(t, top, true, NOON)
    expect(t.boss.rank).toBe(6)
  })
  it('gives a high-level partner more coins and more damage', () => {
    const t = newGame('x', 1).trainer
    expect(bossReward(t, true, 1, 3, NOON, () => 0.99, { lv: 50 }).coins).toBe(Math.round(BOSS.winCoins * levelCoins(50)))
    const a = newMon(4, {}, NOON)
    const b = newMon(4, {}, NOON)
    b.lv = 60
    expect(playerStats(b, 3).dmg).toBeGreaterThan(playerStats(a, 3).dmg * 1.5)
  })
  it('Arceus is never beaten: it pays by the seconds survived', () => {
    const t = newGame('x', 1).trainer
    expect(playerStats(newMon(4, {}, NOON), ARCEUS).mult).toBe(1)
    const short = arceusReward(t, 5)
    const long = arceusReward(t, BOSS.arceus.candySec + 1)
    expect([short.win, short.candy, long.win, long.candy]).toEqual([false, 0, false, 1])
    expect(long.exp).toBeGreaterThan(short.exp)
    applyBoss(t, long, false, NOON)
    expect([t.boss.arc, t.boss.wins, t.inv['rare-candy']]).toEqual([BOSS.arceus.candySec + 1, 0, 1])
  })
})
