import { describe, expect, it } from 'vitest'
import { newGame, newMon, displayName, sp } from './engine'
import { GACHA } from './tuning'
import { nextPack, packSpecies, packsNow, rollRar, syncPacks, takePack } from './gacha'
import { fighterOf } from './battle'
import { playerStats } from './boss'

const DAY = 864e5
const NOON = new Date(2026, 11, 9, 12).getTime()

describe('card packs', () => {
  it('come five a day and stack up to ten', () => {
    const t = newGame('x', 1, NOON).trainer
    expect(packsNow(t, NOON)).toBe(GACHA.perDay)
    expect(syncPacks(t, NOON)).toBe(GACHA.perDay)
    expect(syncPacks(t, NOON + 3600e3)).toBe(GACHA.perDay)
    expect(packsNow(t, NOON + DAY)).toBe(GACHA.max)
    expect(syncPacks(t, NOON + 5 * DAY)).toBe(GACHA.max)
    t.gacha!.packs = 2
    expect(syncPacks(t, NOON + 6 * DAY)).toBe(2 + GACHA.perDay)
  })
  it('hold an ordinary species, fixed once seen, and give an SR at the latest on the fifth', () => {
    const g = newGame('x', 1, NOON)
    const a = nextPack(g.trainer, NOON)!
    expect(nextPack(g.trainer, NOON)).toBe(a)
    for (let i = 0; i < 50; i++) expect(sp(packSpecies()).legend).toBe(false)
    expect(rollRar(0, () => 0.99)).toBe('R')
    expect(rollRar(GACHA.pity - 1, () => 0.99)).toBe('SR')
    expect(rollRar(0, () => 0)).toBe('SSR')
    expect(rollRar(0, () => GACHA.ssr + 0.01)).toBe('SR')
  })
  it('are kept or swapped for coins, and run out', () => {
    const g = newGame('x', 1, NOON)
    g.trainer.gacha = { d: '2026-12-09', packs: 2, pity: 0, next: { sp: 4, rar: 'SSR', shiny: false } }
    const m = takePack(g, true, NOON)!
    expect([m.sp, m.rar, displayName(m), g.trainer.gacha.packs]).toEqual([4, 'SSR', 'Charmander 👑', 1])
    g.trainer.gacha.next = { sp: 7, rar: 'R', shiny: false }
    expect(takePack(g, false, NOON)).toBeNull()
    expect([g.trainer.coins, g.mons.length, g.trainer.gacha.pity]).toEqual([300 + GACHA.sell.R, 2, 1])
    expect(nextPack(g.trainer, NOON)).toBeNull()
    expect(takePack(g, true, NOON)).toBeNull()
  })
  it('make SR and SSR partners of the same species stronger', () => {
    const r = newMon(4)
    const ssr = newMon(4, { rar: 'SSR' })
    expect(playerStats(ssr, 3).dmg).toBeCloseTo(playerStats(r, 3).dmg * GACHA.bonus.SSR)
    expect(fighterOf(ssr).pow).toBeCloseTo(fighterOf(r).pow * GACHA.bonus.SSR)
    expect(fighterOf(ssr).max).toBeGreaterThan(fighterOf(r).max)
    expect(ssr.sp).toBe(r.sp)
  })
})
