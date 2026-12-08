// Card packs: free ones every day (they stack up to a limit), each holding one partner of rarity R, SR or SSR.
// The species is an ordinary one; SR and SSR are the same species with better stats. Pure rules, no React.
import type { Game, Rar, Trainer } from './types'
import * as T from './tuning'
import { DEX, addMon, depth, newMon, pick, rollShiny, stat, today } from './engine'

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

export function rollRar(pity: number, rnd = Math.random): Rar {
  const K = T.GACHA
  const r = rnd()
  if (r < K.ssr) return 'SSR'
  // the last pack of a run without luck is at least an SR
  return r < K.ssr + K.sr || pity >= K.pity - 1 ? 'SR' : 'R'
}

/** Any species but legendaries and babies; first stages are the most common. */
export function packSpecies(rnd = Math.random) {
  return pick(DEX.filter((s) => !s.legend && !s.baby).map((s) => [s.id, [1, 0.45, 0.2][depth(s.id)] ?? 0.2] as const), rnd)
}

/** What is in the next pack. It is fixed (and saved) as soon as the pack is shown, so closing the screen changes nothing. */
export function nextPack(t: Trainer, now = Date.now(), rnd = Math.random) {
  if (syncPacks(t, now) <= 0) return null
  const g = t.gacha!
  g.next ??= { sp: packSpecies(rnd), rar: rollRar(g.pity, rnd), shiny: rollShiny(rnd) }
  return g.next
}

/** Opens the pack shown: the partner joins, or is swapped for coins. Returns it if it was kept. */
export function takePack(game: Game, keep: boolean, now = Date.now()) {
  const g = game.trainer.gacha
  const n = g?.next
  if (!g || !n || g.packs <= 0) return null
  g.packs--
  g.pity = n.rar === 'R' ? g.pity + 1 : 0
  g.next = undefined
  stat(game.trainer, 'packs')
  if (n.rar !== 'R') stat(game.trainer, 'pack' + n.rar)
  if (!keep) {
    game.trainer.coins += T.GACHA.sell[n.rar]
    return null
  }
  return addMon(game, newMon(n.sp, { shiny: n.shiny, ...(n.rar === 'R' ? {} : { rar: n.rar }) }, now))
}
