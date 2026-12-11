// Tower defense: the party guards a path against endless waves. Pure rules (numbers, waves, rewards), no React;
// the match itself runs in screens/Defense.
import type { Mon, Trainer } from './types'
import * as T from './tuning'
import { DEX, DEX_MAX, depth, pick, sp } from './engine'
import { heroStats } from './royale'
import { syncPacks } from './gacha'

export type Role = 'splash' | 'slow' | 'chain' | 'poison' | 'snipe' | 'heavy' | 'rapid'
/** What a tower does, by its first type. */
export const ROLE_OF: Record<string, Role> = {
  fire: 'splash',
  water: 'slow',
  ice: 'slow',
  electric: 'chain',
  grass: 'poison',
  poison: 'poison',
  bug: 'poison',
  psychic: 'snipe',
  ghost: 'snipe',
  dark: 'snipe',
  fighting: 'heavy',
  rock: 'heavy',
  ground: 'heavy',
  steel: 'heavy',
  normal: 'rapid',
  flying: 'rapid',
  dragon: 'rapid',
  fairy: 'rapid',
}
export const roleOf = (spId: number): Role => ROLE_OF[sp(spId).types[0]] ?? 'rapid'

/** The species a tower shows at upgrade level `lv`: it evolves at each level in DEFENSE.evoAt while it has a next stage.
 * A split line (Eevee and the like) always takes the same branch for the same partner. Returns the species and how many times it evolved. */
export function formAt(m: Mon, lv: number) {
  let id = m.sp
  let n = 0
  const seed = [...m.id].reduce((a, ch) => a + ch.charCodeAt(0), 0)
  for (const at of T.DEFENSE.evoAt) {
    if (lv < at) break
    const next = sp(id).evos.map((e) => e.to).filter((to) => to <= DEX_MAX)
    if (!next.length) break
    id = next[seed % next.length]
    n++
  }
  return { sp: id, evos: n }
}
/** The next upgrade level that makes the tower evolve, if any. */
export function nextEvo(m: Mon, lv: number) {
  const now = formAt(m, lv)
  const at = T.DEFENSE.evoAt.find((a) => a > lv)
  if (!at || at > T.DEFENSE.maxLv) return null
  const then = formAt(m, at)
  return then.sp !== now.sp ? { at, sp: then.sp } : null
}

export type TStats = { dmg: number; every: number; range: number; role: Role; type: string; sp: number; evos: number }
/** A partner's tower numbers at upgrade level `lv` (1 = just placed), as the form it has evolved into by then. */
export function towerStats(m: Mon, lv = 1): TStats {
  const D = T.DEFENSE
  const f = formAt(m, lv)
  const h = heroStats(f.sp === m.sp ? m : { ...m, sp: f.sp })
  const role = roleOf(f.sp)
  const [rd, re, rr] = D.roles[role]
  return {
    sp: f.sp,
    evos: f.evos,
    dmg: h.dmg * D.dmg * rd * D.upDmg ** (lv - 1) * D.evoBoost ** f.evos,
    every: h.fireEvery * re * D.upRate ** (lv - 1),
    range: D.range * rr * (1 + D.upRange * (lv - 1)),
    role,
    type: sp(f.sp).types[0],
  }
}
/** Gold to take a tower from level `lv` to the next. */
export const upCost = (lv: number) => Math.round(T.DEFENSE.upBase * T.DEFENSE.upGrow ** (lv - 1))
/** Gold spent on a tower so far (for selling it back). */
export const spent = (lv: number) => Array.from({ length: lv - 1 }, (_, i) => upCost(i + 1)).reduce((a, b) => a + b, 0)
/** Gold to open one more pad, when `open` are open already. */
export const slotCost = (open: number) => T.DEFENSE.slots[open] ?? Infinity

export type Foe = { sp: number; boss: boolean; fast: boolean }
/** Who comes in wave `wave`: more of them each wave, later stages later on, a fast swarm every few waves and a boss every ten. */
export function waveList(wave: number, rnd = Math.random): Foe[] {
  const D = T.DEFENSE
  const [n0, per, cap] = D.count
  const boss = wave % D.bossEvery === 0
  const fast = !boss && wave % D.swarmEvery === 0
  let n = Math.min(cap, Math.floor(n0 + wave * per))
  if (fast) n = Math.round(n * 1.5)
  if (boss) n = Math.round(n * 0.5)
  // first stages early on, then more and more grown ones
  const w2 = Math.min(1, wave / 25)
  const pool = DEX.filter((s) => !s.legend && !s.baby).map((s) => [s.id, [1 - w2 * 0.7, 0.3 + w2 * 0.6, 0.1 + w2 * 0.9][depth(s.id)] ?? 0.5] as const)
  const out: Foe[] = Array.from({ length: n }, () => ({ sp: pick(pool, rnd), boss: false, fast }))
  if (boss) {
    const bp = wave >= 20 ? DEX.filter((s) => s.legend) : DEX.filter((s) => !s.legend && !s.baby && depth(s.id) >= 1)
    out.push({ sp: pick(bp.map((s) => [s.id, 1] as const), rnd), boss: true, fast: false })
  }
  return out
}
/** An enemy's HP, speed and the gold it drops. */
export function foeStats(f: Foe, wave: number) {
  const D = T.DEFENSE
  const s = sp(f.sp).stats
  const bulk = (s.hp + s.def + s.spd) / 3
  const hp = D.hp * (0.6 + bulk / 120) * D.hpGrow ** (wave - 1) * (f.boss ? D.bossHp : 1) * (f.fast ? 0.6 : 1)
  const speed = D.speed * (0.8 + s.spe / 250) * (f.boss ? 0.6 : 1) * (f.fast ? 1.45 : 1)
  const gold = Math.round((D.killGold[0] + wave * D.killGold[1]) * (f.boss ? 15 : 1))
  return { hp: Math.round(hp), speed, gold }
}
/** In-match gold for clearing a wave. */
export const waveGold = (wave: number) => Math.round(T.DEFENSE.waveGold[0] + wave * T.DEFENSE.waveGold[1])

export type WaveReward = { coins: number; candy: number; packs: number }
/** What clearing wave `wave` pays for real, right away: coins, and candies and packs on milestone waves. No daily cap. */
export function waveReward(wave: number, lv = 0, held?: string): WaveReward {
  const D = T.DEFENSE
  return {
    coins: Math.round((D.coins[0] + wave * D.coins[1]) * T.levelCoins(lv, held)),
    candy: wave % D.candyEvery === 0 ? 1 + Math.floor(wave / 20) : 0,
    packs: wave % D.packEvery === 0 ? 1 + Math.floor(wave / 30) : 0,
  }
}
/** Pays a cleared wave; `key` names the game in the statistics (def: base defense, evo: evo TD). */
export function applyWave(t: Trainer, wave: number, r: WaveReward, key = 'def') {
  t.coins += r.coins
  if (r.candy) t.inv['rare-candy'] = (t.inv['rare-candy'] ?? 0) + r.candy
  if (r.packs) {
    syncPacks(t)
    t.gacha!.packs += r.packs
  }
  const s = (t.stats ??= {})
  s[key + 'Waves'] = (s[key + 'Waves'] ?? 0) + 1
  s[key + 'Best'] = Math.max(s[key + 'Best'] ?? 0, wave)
}
/** What a finished run gives the partner: EXP for the waves cleared, a little training and bond. */
export function endReward(waves: number) {
  const D = T.DEFENSE
  const played = waves >= 1
  return { exp: Math.min(D.expMax, waves * D.expPerWave), str: played ? D.str : 0, sta: played ? D.sta : 0, bond: played ? D.bond : 0 }
}
