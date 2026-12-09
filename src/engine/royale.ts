// Battle royale: how strong a fighter is and what a match pays. Pure rules, no React; the match itself runs in screens/Royale.
import type { Mon, Trainer } from './types'
import * as T from './tuning'
import { DEX, depth, pick, sp } from './engine'
import { syncPacks } from './gacha'

export type RoyaleMode = 'normal' | 'long'
export type FStats = { hp: number; dmg: number; fireEvery: number; speed: number; range: number }

/** A species' base fighting numbers at a level. */
export function baseStats(spId: number, lv: number): FStats {
  const R = T.ROYALE
  const s = sp(spId).stats
  const bulk = (s.hp + s.def + s.spd) / 3
  return {
    hp: Math.round(R.hp + bulk * R.hpPerBulk + lv * R.hpPerLv),
    dmg: R.dmg + Math.max(s.atk, s.spa) * R.dmgPerAtk + lv * R.dmgPerLv,
    fireEvery: R.fireEvery / (0.8 + s.spe * R.spePer),
    speed: R.speed + s.spe * R.speedPerSpe,
    range: R.range,
  }
}

/** The partner's numbers: its species and level, plus training, held item and card rarity. */
export function heroStats(m: Mon): FStats {
  const R = T.ROYALE
  const b = baseStats(m.sp, m.lv)
  const rar = T.rarBonus(m.rar)
  return {
    ...b,
    hp: Math.round(b.hp * R.heroHp * (1 + (T.statLevel(m.sta) - 1) * R.perStaLv) * (m.held === 'heart-charm' ? T.HELD.heartHp : 1) * rar),
    dmg: b.dmg * R.heroDmg * (1 + (T.statLevel(m.str) - 1) * R.perStrLv) * (m.held === 'power-band' ? T.HELD.power : 1) * rar,
    fireEvery: b.fireEvery / (m.held === 'quick-claw' ? T.HELD.claw : 1),
  }
}

/** A rival: any non-legendary species, later stages a little rarer, at a level near the partner's. */
export function rival(lv: number, rnd = Math.random) {
  const R = T.ROYALE
  const id = pick(DEX.filter((s) => !s.legend && !s.baby).map((s) => [s.id, [1, 0.8, 0.6][depth(s.id)] ?? 0.6] as const), rnd)
  const l = Math.max(2, Math.round(lv * (R.rivalLv[0] + rnd() * (R.rivalLv[1] - R.rivalLv[0]))))
  return { sp: id, lv: l }
}

export type RoyaleReward = { place: number; of: number; kills: number; sec: number; exp: number; coins: number; candy: number; packs: number; str: number; sta: number; bond: number }

/**
 * What a match pays: EXP for kills and time alive, coins for kills and the place, rare candy for kills and a good place,
 * card packs for the top 3. `found` is what was picked up inside: coins and candies. No daily cap.
 */
export function royaleReward(mode: RoyaleMode, place: number, kills: number, sec: number, found: { coins: number; candy: number }, lv = 0, held?: string): RoyaleReward {
  const R = T.ROYALE
  const M = R.modes[mode]
  const [, c, k, p] = R.placing.find(([best]) => place <= best)!
  const played = sec >= 10
  return {
    place,
    of: M.rivals + 1,
    kills,
    sec,
    exp: played ? Math.round(R.expBase + kills * R.expKill + Math.min(sec, R.expMaxSec) * R.expPerSec) : 0,
    coins: Math.round((kills * R.coinsKill + c * M.place) * T.levelCoins(lv, held)) + found.coins,
    candy: Math.floor(kills / R.killsPerCandy) + k * M.place + found.candy,
    packs: p * M.place + Math.floor(kills / T.PACKS.royaleKills),
    str: played ? R.str : 0,
    sta: played ? R.sta : 0,
    bond: played ? R.bond : 0,
  }
}

export function applyRoyale(t: Trainer, r: RoyaleReward) {
  t.coins += r.coins
  if (r.candy) t.inv['rare-candy'] = (t.inv['rare-candy'] ?? 0) + r.candy
  if (r.packs) {
    syncPacks(t)
    t.gacha!.packs += r.packs
  }
  const s = (t.stats ??= {})
  s.royale = (s.royale ?? 0) + 1
  s.royaleKills = (s.royaleKills ?? 0) + r.kills
  if (r.place === 1) s.royaleWins = (s.royaleWins ?? 0) + 1
  s.royaleBest = Math.min(s.royaleBest ?? Infinity, r.place)
  s.royaleMostKills = Math.max(s.royaleMostKills ?? 0, r.kills)
}
