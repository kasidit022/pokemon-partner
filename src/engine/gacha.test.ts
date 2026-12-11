import { describe, expect, it } from 'vitest'
import { newGame, newMon, displayName, sp } from './engine'
import { GACHA, PACKS } from './tuning'
import { addPacks, buyPacks, cardMon, dailyPacks, nextPack, pityLeft, onPacks, openMany, packSpecies, packsNow, rollRar, syncPacks, takePack } from './gacha'
import { fighterOf } from './battle'
import { playerStats } from './boss'

const DAY = 864e5
const NOON = new Date(2026, 11, 9, 12).getTime()

describe('card packs', () => {
  it('come five a day and stack with no limit', () => {
    const t = newGame('x', 1, NOON).trainer
    expect(packsNow(t, NOON)).toBe(GACHA.perDay)
    expect(syncPacks(t, NOON)).toBe(GACHA.perDay)
    expect(syncPacks(t, NOON + 3600e3)).toBe(GACHA.perDay)
    expect(packsNow(t, NOON + DAY)).toBe(2 * GACHA.perDay)
    expect(syncPacks(t, NOON + 5 * DAY)).toBe(6 * GACHA.perDay)
    t.gacha!.packs = 2
    expect(syncPacks(t, NOON + 6 * DAY)).toBe(2 + GACHA.perDay)
  })
  it('are sold in the shop, stack past any limit, and open many at once', () => {
    const g = newGame('x', 1, NOON)
    const t = g.trainer
    t.coins = GACHA.price10 * 5 + GACHA.price
    for (let i = 0; i < 5; i++) expect(buyPacks(t, 10, NOON)).toBe(true)
    expect(buyPacks(t, 1, NOON)).toBe(true)
    expect(buyPacks(t, 1, NOON)).toBe(false)
    expect(t.coins).toBe(0)
    expect(syncPacks(t, NOON)).toBe(GACHA.perDay + 51)
    const got = openMany(g, 30, true, NOON)
    expect(got.length).toBe(30)
    expect(t.gacha!.packs).toBe(GACHA.perDay + 21)
    for (const p of got) expect(p.kept).toBe(p.rar !== 'R')
    expect(t.coins).toBe(got.reduce((a, p) => a + p.coins, 0))
  })
  it('hold an ordinary species, fixed once seen, and give an SR at the latest on the fifth', () => {
    const g = newGame('x', 1, NOON)
    const a = nextPack(g.trainer, NOON)!
    expect(nextPack(g.trainer, NOON)).toBe(a)
    for (let i = 0; i < 50; i++) expect(sp(packSpecies()).legend).toBe(false)
    expect(rollRar(0, () => 0.99)).toBe('R')
    expect(rollRar(GACHA.pity - 1, () => 0.99)).toBe('SR')
    expect(rollRar(0, () => 0)).toBe('LEG')
    expect(rollRar(0, () => GACHA.leg + 0.001)).toBe('UR')
    expect(rollRar(0, () => GACHA.leg + GACHA.ur + 0.001)).toBe('SSR')
    expect(rollRar(0, () => GACHA.leg + GACHA.ur + GACHA.ssr + 0.01)).toBe('SR')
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

describe('UR and legendary cards', () => {
  it('are guaranteed: SSR, UR and a legendary at the latest on their pack', () => {
    expect(rollRar({ ssr: GACHA.pitySSR - 1 }, () => 0.99)).toBe('SSR')
    expect(rollRar({ ur: GACHA.pityUR - 1 }, () => 0.99)).toBe('UR')
    expect(rollRar({ leg: GACHA.pityLEG - 1, ur: GACHA.pityUR - 1 }, () => 0.99)).toBe('LEG')
    // a lucky roll is never pulled down by a guarantee
    expect(rollRar({ sr: GACHA.pity - 1 }, () => 0)).toBe('LEG')
    const g = newGame('x', 1, NOON)
    g.trainer.coins = 1e9
    for (let i = 0; i < 25; i++) buyPacks(g.trainer, 10, NOON)
    const got = openMany(g, GACHA.pityLEG, true, NOON, () => 0.99)
    expect(got.filter((p) => p.rar === 'LEG').length).toBe(1)
    expect(got.filter((p) => p.rar === 'UR').length).toBe(1)
    expect(got.filter((p) => p.rar === 'SSR').length).toBeGreaterThanOrEqual(Math.floor(GACHA.pityLEG / GACHA.pitySSR) - 2)
    expect(got[GACHA.pityLEG - 1].rar).toBe('LEG')
    expect(sp(got[GACHA.pityLEG - 1].sp).legend).toBe(true)
    expect(pityLeft(g.trainer).leg).toBe(GACHA.pityLEG)
  })
  it('come at level 100 with full stats, always shiny, and the rarest are the strongest', () => {
    const ur = cardMon(6, 'UR', false, NOON)
    const leg = cardMon(150, 'LEG', false, NOON)
    for (const m of [ur, leg]) {
      expect([m.lv, m.shiny]).toEqual([100, true])
      expect(m.str).toBe(m.sta)
      expect(m.str).toBeGreaterThan(20000)
    }
    expect(displayName(leg)).toBe('Mewtwo 🔱')
    expect(GACHA.bonus.LEG).toBeGreaterThan(GACHA.bonus.UR)
    expect(GACHA.bonus.UR).toBeGreaterThan(GACHA.bonus.SSR)
    expect(fighterOf(leg).pow).toBeGreaterThan(fighterOf(cardMon(150, 'SSR', false, NOON)).pow * 2)
  })
})

describe('free packs', () => {
  it('stack on top of the others and the first training of a day gives some, once', () => {
    const t = newGame('x', 1, NOON).trainer
    const heard: [number, string][] = []
    onPacks((n, why) => heard.push([n, why]))
    expect(addPacks(t, 3, 'a', NOON)).toBe(3)
    expect(addPacks(t, 0, 'b', NOON)).toBe(0)
    expect(packsNow(t, NOON)).toBe(GACHA.perDay + 3)
    expect(dailyPacks(t, NOON)).toBe(PACKS.daily)
    expect(dailyPacks(t, NOON + 3600e3)).toBe(0)
    expect(dailyPacks(t, NOON + DAY)).toBe(PACKS.daily)
    expect(heard.length).toBe(3)
    expect(t.stats!.packsEarned).toBe(3 + 2 * PACKS.daily)
    onPacks(() => {})
  })
})
