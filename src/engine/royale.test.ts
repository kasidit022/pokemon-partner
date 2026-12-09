import { describe, expect, it } from 'vitest'
import { newGame, newMon } from './engine'
import { ROYALE } from './tuning'
import { applyRoyale, baseStats, heroStats, rival, royaleReward } from './royale'

describe('battle royale', () => {
  it('makes the partner stronger than a rival of the same kind and level, and training adds to it', () => {
    const m = newMon(25, { lv: 20 })
    const b = baseStats(25, 20)
    const h = heroStats(m)
    expect(h.hp).toBeGreaterThan(b.hp)
    expect(h.dmg).toBeGreaterThan(b.dmg)
    const strong = heroStats({ ...m, str: 5000, sta: 5000, rar: 'SSR' })
    expect(strong.hp).toBeGreaterThan(h.hp)
    expect(strong.dmg).toBeGreaterThan(h.dmg)
  })
  it('draws rivals near the partner level', () => {
    for (let i = 0; i < 50; i++) {
      const r = rival(30)
      expect(r.lv).toBeGreaterThanOrEqual(Math.round(30 * ROYALE.rivalLv[0]))
      expect(r.lv).toBeLessThanOrEqual(Math.round(30 * ROYALE.rivalLv[1]))
    }
  })
  it('pays more for a better place, more kills and the long mode, with no daily cap', () => {
    const win = royaleReward('normal', 1, 12, 300, { coins: 30, candy: 1 })
    const mid = royaleReward('normal', 8, 3, 200, { coins: 0, candy: 0 })
    const long = royaleReward('long', 1, 12, 300, { coins: 30, candy: 1 })
    expect(win.coins).toBeGreaterThan(mid.coins)
    expect(win.candy).toBe(Math.floor(12 / ROYALE.killsPerCandy) + 5 + 1)
    expect(win.packs).toBe(3 + 2)
    expect(long.candy).toBeGreaterThan(win.candy)
    expect(long.packs).toBe(6 + 2)
    const g = newGame('x', 1)
    const before = g.trainer.coins
    for (let i = 0; i < 20; i++) applyRoyale(g.trainer, win)
    expect(g.trainer.coins).toBe(before + 20 * win.coins)
    expect(g.trainer.inv['rare-candy']).toBe(20 * win.candy)
    expect(g.trainer.stats!.royaleWins).toBe(20)
  })
  it('pays nothing but found coins for leaving at once', () => {
    const r = royaleReward('normal', 30, 0, 3, { coins: 0, candy: 0 })
    expect(r.exp).toBe(0)
    expect(r.str).toBe(0)
  })
})
