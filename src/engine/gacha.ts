// Card packs: free ones every day (they stack with no limit), each holding one partner of rarity R, SR, SSR, UR or LEG.
// R to SSR: an ordinary species, the higher ones with better stats. UR: a fully grown species at full level and stats, always shiny.
// LEG: a legendary, the same. Every rarity from SR up has a guarantee. Pure rules, no React.
import type { Game, Rar, Trainer } from './types'
import * as T from './tuning'
import { DEX, DEX_MAX, addMon, depth, newMon, pick, rollShiny, stat, today } from './engine'

const dayNo = (d: string) => Math.round(new Date(d + 'T00:00:00').getTime() / 864e5)

/** Adds the packs of the days gone by since the last look, up to the limit. Returns how many there are. */
export function syncPacks(t: Trainer, now = Date.now()) {
  const d = today(now)
  if (!t.gacha) t.gacha = { d, packs: T.GACHA.perDay, pity: 0 }
  else if (t.gacha.d !== d) {
    const days = Math.max(0, dayNo(d) - dayNo(t.gacha.d))
    t.gacha.packs = Math.min(T.GACHA.max, t.gacha.packs + days * T.GACHA.perDay)
    t.gacha.d = d
  }
  return t.gacha.packs
}
/** The packs there would be after a sync, without touching the save. */
export function packsNow(t: Trainer, now = Date.now()) {
  if (!t.gacha) return T.GACHA.perDay
  return Math.min(T.GACHA.max, t.gacha.packs + Math.max(0, dayNo(today(now)) - dayNo(t.gacha.d)) * T.GACHA.perDay)
}

export type Pity = { sr: number; ssr: number; ur: number; leg: number }
const RANK: Record<Rar, number> = { R: 0, SR: 1, SSR: 2, UR: 3, LEG: 4 }
export const rarAtLeast = (r: Rar, min: Rar) => RANK[r] >= RANK[min]

/** The rarity of a pack, given the packs gone by without each rarity (a number alone is the SR count, for old callers). */
export function rollRar(pity: number | Partial<Pity>, rnd = Math.random): Rar {
  const K = T.GACHA
  const p = typeof pity === 'number' ? { sr: pity } : pity
  const r = rnd()
  let got: Rar = r < K.leg ? 'LEG' : r < K.leg + K.ur ? 'UR' : r < K.leg + K.ur + K.ssr ? 'SSR' : r < K.leg + K.ur + K.ssr + K.sr ? 'SR' : 'R'
  // the last pack of a run without luck is at least what it guarantees
  const floor: Rar = (p.leg ?? 0) >= K.pityLEG - 1 ? 'LEG' : (p.ur ?? 0) >= K.pityUR - 1 ? 'UR' : (p.ssr ?? 0) >= K.pitySSR - 1 ? 'SSR' : (p.sr ?? 0) >= K.pity - 1 ? 'SR' : 'R'
  if (RANK[floor] > RANK[got]) got = floor
  return got
}

/** The guarantee counters of a save. */
export const pityOf = (g: NonNullable<Trainer['gacha']>): Pity => ({ sr: g.pity, ssr: g.pt?.ssr ?? 0, ur: g.pt?.ur ?? 0, leg: g.pt?.leg ?? 0 })
/** Packs left until each guarantee at the latest (1 = the next pack). */
export function pityLeft(t: Trainer) {
  const p = t.gacha ? pityOf(t.gacha) : { sr: 0, ssr: 0, ur: 0, leg: 0 }
  const K = T.GACHA
  return { sr: K.pity - p.sr, ssr: K.pitySSR - p.ssr, ur: K.pityUR - p.ur, leg: K.pityLEG - p.leg }
}
function countPity(g: NonNullable<Trainer['gacha']>, rar: Rar) {
  const p = (g.pt ??= { ssr: 0, ur: 0, leg: 0 })
  g.pity = rarAtLeast(rar, 'SR') ? 0 : g.pity + 1
  p.ssr = rarAtLeast(rar, 'SSR') ? 0 : p.ssr + 1
  p.ur = rarAtLeast(rar, 'UR') ? 0 : p.ur + 1
  p.leg = rar === 'LEG' ? 0 : p.leg + 1
}

/** Any species but legendaries and babies; first stages are the most common. */
export function packSpecies(rnd = Math.random) {
  return pick(DEX.filter((s) => !s.legend && !s.baby).map((s) => [s.id, [1, 0.45, 0.2][depth(s.id)] ?? 0.2] as const), rnd)
}
const grown = (s: (typeof DEX)[number]) => !s.evos.some((e) => e.to <= DEX_MAX)
/** The species of a pack of rarity `rar`: UR a fully grown ordinary one, LEG a legendary. */
export function speciesFor(rar: Rar, rnd = Math.random) {
  if (rar === 'LEG') return pick(DEX.filter((s) => s.legend).map((s) => [s.id, 1] as const), rnd)
  if (rar === 'UR') return pick(DEX.filter((s) => !s.legend && !s.baby && grown(s)).map((s) => [s.id, 1] as const), rnd)
  return packSpecies(rnd)
}
/** UR and LEG cards are special: always shiny, level 100, every training stat at the top. */
export const isSpecial = (rar?: Rar) => rar === 'UR' || rar === 'LEG'
export function cardMon(spId: number, rar: Rar, shiny: boolean, now = Date.now()) {
  if (!isSpecial(rar)) return newMon(spId, { shiny, ...(rar === 'R' ? {} : { rar: rar as Exclude<Rar, 'R'> }) }, now)
  const full = T.statFor(T.GACHA.maxStat)
  return newMon(spId, { shiny: true, rar: rar as Exclude<Rar, 'R'>, lv: 100, exp: 0, str: full, sta: full, mind: full }, now)
}

/** What is in the next pack. It is fixed (and saved) as soon as the pack is shown, so closing the screen changes nothing. */
export function nextPack(t: Trainer, now = Date.now(), rnd = Math.random) {
  if (syncPacks(t, now) <= 0) return null
  const g = t.gacha!
  if (!g.next) {
    const rar = rollRar(pityOf(g), rnd)
    g.next = { sp: speciesFor(rar, rnd), rar, shiny: isSpecial(rar) || rollShiny(rnd) }
  }
  return g.next
}

/** Opens the pack shown: the partner joins, or is swapped for coins. Returns it if it was kept. */
export function takePack(game: Game, keep: boolean, now = Date.now()) {
  const g = game.trainer.gacha
  const n = g?.next
  if (!g || !n || g.packs <= 0) return null
  g.packs--
  countPity(g, n.rar)
  g.next = undefined
  stat(game.trainer, 'packs')
  if (n.rar !== 'R') stat(game.trainer, 'pack' + n.rar)
  if (!keep) {
    game.trainer.coins += T.GACHA.sell[n.rar]
    return null
  }
  return addMon(game, cardMon(n.sp, n.rar, n.shiny, now))
}

/** Buys `n` packs in the shop (ten at once are cheaper). They stack with the free ones, with no limit. */
export function buyPacks(t: Trainer, n: 1 | 10, now = Date.now()) {
  const cost = n === 10 ? T.GACHA.price10 : T.GACHA.price
  if (t.coins < cost) return false
  syncPacks(t, now)
  t.coins -= cost
  t.gacha!.packs += n
  stat(t, 'packsBought', n)
  return true
}

export type Pulled = { sp: number; rar: Rar; shiny: boolean; kept: boolean; coins: number }

/** Opens up to `n` packs at once. With `sellR`, the R ones are swapped for coins and only SR and up are kept. */
export function openMany(game: Game, n: number, sellR: boolean, now = Date.now(), rnd = Math.random): Pulled[] {
  const out: Pulled[] = []
  for (let i = 0; i < n; i++) {
    const p = nextPack(game.trainer, now, rnd)
    if (!p) break
    const keep = !(sellR && p.rar === 'R')
    takePack(game, keep, now)
    out.push({ ...p, kept: keep, coins: keep ? 0 : T.GACHA.sell[p.rar] })
  }
  return out
}

let notify: (n: number, why: string) => void = () => {}
/** Sets who hears about packs given away (the app shows a toast). */
export function onPacks(f: (n: number, why: string) => void) {
  notify = f
}
/** Gives `n` free packs for `why`. They stack like the others, with no limit. */
export function addPacks(t: Trainer, n: number, why: string, now = Date.now()) {
  n = Math.max(0, Math.floor(n))
  if (!n) return 0
  syncPacks(t, now)
  t.gacha!.packs += n
  stat(t, 'packsEarned', n)
  notify(n, why)
  return n
}
/** The first training of the day gives a few packs. */
export function dailyPacks(t: Trainer, now = Date.now()) {
  syncPacks(t, now)
  const d = today(now)
  if (t.gacha!.bonus === d) return 0
  t.gacha!.bonus = d
  return addPacks(t, T.PACKS.daily, 'ซ้อมครั้งแรกของวัน', now)
}
