// Tower defense: the party guards a path against endless waves. Pure rules (numbers, waves, rewards), no React;
// the match itself runs in screens/Defense.
import type { Mon, Trainer } from './types'
import * as T from './tuning'
import { DEX, DEX_MAX, depth, pick, sp } from './engine'
import { heroStats } from './royale'
import { syncPacks } from './gacha'

export type Role = 'splash' | 'frost' | 'par' | 'poison' | 'confuse' | 'snipe' | 'heavy' | 'rapid' | 'buff'
/** What a tower does, by its first type: damage dealers, status towers (frost, paralysis, confusion) and buffers (fairy). */
export const ROLE_OF: Record<string, Role> = {
  fire: 'splash',
  water: 'frost',
  ice: 'frost',
  electric: 'par',
  grass: 'poison',
  poison: 'poison',
  bug: 'poison',
  psychic: 'confuse',
  ghost: 'confuse',
  dark: 'snipe',
  fighting: 'heavy',
  rock: 'heavy',
  ground: 'heavy',
  steel: 'heavy',
  normal: 'rapid',
  flying: 'rapid',
  dragon: 'rapid',
  fairy: 'buff',
}
export const isStatus = (r: Role) => r === 'frost' || r === 'par' || r === 'confuse'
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
/** How much more damage a buff tower gives the towers near it, at its upgrade level and evolutions. */
export const buffOf = (lv: number, evos: number) => T.DEFENSE.buff[0] + (lv - 1) * T.DEFENSE.buff[1] + evos * T.DEFENSE.buff[2]
/** Gold to take a tower from level `lv` to the next. */
export const upCost = (lv: number) => Math.round(T.DEFENSE.upBase * T.DEFENSE.upGrow ** (lv - 1))
/** Gold spent on a tower so far (for selling it back). */
export const spent = (lv: number) => Array.from({ length: lv - 1 }, (_, i) => upCost(i + 1)).reduce((a, b) => a + b, 0)
/** Gold to open one more pad, when `open` are open already. */
export const slotCost = (open: number) => T.DEFENSE.slots[open] ?? Infinity

export type Foe = { sp: number; boss: boolean; fast: boolean }
// who comes, weakest first: swarms of one species, a tier at a time
export const TIERS: number[][] = [
  [19, 16, 10, 13, 263, 161, 265, 21, 261],
  [20, 23, 27, 56, 58, 66, 74, 228, 309],
  [24, 57, 67, 75, 229, 310, 262, 33, 203],
  [68, 76, 34, 112, 217, 306, 248, 232],
]
// runners for the fast waves: horses first, then faster and tougher ones
export const RUNNERS: number[][] = [
  [77, 84, 264],
  [78, 128, 85, 59, 101, 135],
]
export type WaveKind = 'swarm' | 'fast' | 'mixed' | 'boss'
export type Wave = { kind: WaveKind; foes: Foe[]; species: number[] }
const one = <X>(a: X[], rnd: () => number) => a[Math.floor(rnd() * a.length)]
/** Wave `wave`: Rattata to start, then a swarm of one species a wave, horses on the fast waves, mixed packs later, a boss every ten. */
export function waveOf(wave: number, rnd = Math.random): Wave {
  const D = T.DEFENSE
  const [n0, per, cap] = D.count
  const tier = Math.min(TIERS.length - 1, Math.floor((wave - 1) / D.tierEvery))
  const n = Math.min(cap, Math.floor(n0 + wave * per))
  if (wave % D.bossEvery === 0) {
    const bp = wave >= 20 ? DEX.filter((s) => s.legend) : DEX.filter((s) => !s.legend && !s.baby && depth(s.id) >= 1)
    const boss = pick(bp.map((s) => [s.id, 1] as const), rnd)
    const esc = one(TIERS[tier], rnd)
    return { kind: 'boss', species: [boss, esc], foes: [...Array.from({ length: Math.round(n * 0.4) }, () => ({ sp: esc, boss: false, fast: false })), { sp: boss, boss: true, fast: false }] }
  }
  if (wave % D.swarmEvery === 0) {
    const sp = one(RUNNERS[wave < 20 ? 0 : 1], rnd)
    return { kind: 'fast', species: [sp], foes: Array.from({ length: Math.round(n * 1.3) }, () => ({ sp, boss: false, fast: true })) }
  }
  if (wave >= D.mixFrom && wave % D.mixEvery === 0) {
    const pool = [...TIERS[tier], ...TIERS[Math.max(0, tier - 1)]]
    const kinds = Array.from({ length: 3 }, () => one(pool, rnd))
    // packs of four, one species after another
    return { kind: 'mixed', species: [...new Set(kinds)], foes: Array.from({ length: n }, (_, i) => ({ sp: kinds[Math.floor(i / 4) % kinds.length], boss: false, fast: false })) }
  }
  const sp = wave <= 2 ? 19 : one(TIERS[tier], rnd)
  return { kind: 'swarm', species: [sp], foes: Array.from({ length: n }, () => ({ sp, boss: false, fast: false })) }
}
/** Who comes in wave `wave` (the foes of waveOf). */
export const waveList = (wave: number, rnd = Math.random) => waveOf(wave, rnd).foes
/** An enemy's HP, speed and the gold it drops. */
export function foeStats(f: Foe, wave: number) {
  const D = T.DEFENSE
  const s = sp(f.sp).stats
  const bulk = (s.hp + s.def + s.spd) / 3
  const hp = D.hp * (0.6 + bulk / 120) * D.hpGrow ** (wave - 1) * (f.boss ? D.bossHp : 1) * (f.fast ? 0.7 : 1)
  const speed = D.speed * (0.8 + s.spe / 250) * (f.boss ? 0.6 : 1) * (f.fast ? 1.3 : 1)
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

/* ---------- the maze ---------- */
// The field is a grid of cells. Wild pokemon come in at SPAWN (top left) and walk the shortest way to EXIT (the base,
// bottom middle) around towers and rocks; the player builds the maze but may never shut the way.
export const GRID = { cols: 12, rows: 18, cell: 30 }
export const cellOf = (c: number, r: number) => r * GRID.cols + c
export const SPAWN = cellOf(0, 1)
export const EXIT = cellOf(6, GRID.rows - 1)
export const cellXY = (k: number): [number, number] => [(k % GRID.cols) * GRID.cell + GRID.cell / 2, Math.floor(k / GRID.cols) * GRID.cell + GRID.cell / 2]
export function cellAt(x: number, y: number) {
  const c = Math.floor(x / GRID.cell)
  const r = Math.floor(y / GRID.cell)
  return c < 0 || r < 0 || c >= GRID.cols || r >= GRID.rows ? -1 : cellOf(c, r)
}
/** Cells nothing can stand on: the way in and out, the top row under the score, the skill buttons. */
export function noBuild(k: number) {
  const c = k % GRID.cols
  const r = Math.floor(k / GRID.cols)
  return k === SPAWN || k === EXIT || r === 0 || underButtons(k)
}
/** The cells under the skill buttons: nobody walks or builds there. */
function underButtons(k: number) {
  const c = k % GRID.cols
  const r = Math.floor(k / GRID.cols)
  return c <= 1 && r >= 14 && r <= 16
}
/** The rocks a new run starts with: two walls that make the old winding road. */
export const START_ROCKS = [...Array.from({ length: 10 }, (_, c) => cellOf(c, 6)), ...Array.from({ length: 10 }, (_, c) => cellOf(c + 2, 12))]
/** Steps from each cell to the base (Infinity where it is cut off). */
export function flow(blocked: Set<number>) {
  const { cols, rows } = GRID
  const d: number[] = new Array(cols * rows).fill(Infinity)
  d[EXIT] = 0
  const q = [EXIT]
  for (let i = 0; i < q.length; i++) {
    const k = q[i]
    const c = k % cols
    const r = (k - c) / cols
    for (const [nc, nr] of [
      [c + 1, r],
      [c - 1, r],
      [c, r + 1],
      [c, r - 1],
    ]) {
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
      const nk = nr * cols + nc
      if (blocked.has(nk) || underButtons(nk) || d[nk] !== Infinity) continue
      d[nk] = d[k] + 1
      q.push(nk)
    }
  }
  return d
}
/** The next cell on the way to the base: the neighbour with the fewest steps left (straight on when it ties). */
export function nextCell(d: number[], k: number, from = k) {
  const { cols, rows } = GRID
  const c = k % cols
  const r = (k - c) / cols
  let best = k
  let bd = d[k]
  const ahead = k + (k - from)
  for (const [nc, nr] of [
    [c, r + 1],
    [c + 1, r],
    [c - 1, r],
    [c, r - 1],
  ]) {
    if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
    const nk = nr * cols + nc
    if (d[nk] < bd || (d[nk] === bd && nk === ahead && bd < d[k])) {
      best = nk
      bd = d[nk]
    }
  }
  return best
}
/** The cells from the way in to the base. */
export function routeOf(d: number[]) {
  const out = [SPAWN]
  let k = SPAWN
  let from = SPAWN
  while (k !== EXIT && d[k] !== Infinity && out.length < GRID.cols * GRID.rows) {
    const n = nextCell(d, k, from)
    if (n === k) break
    from = k
    k = n
    out.push(k)
  }
  return out
}
