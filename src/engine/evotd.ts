// Evo TD: an open grid where towers make the maze. Pure rules (tower lines, costs, the walking field, waves); the match runs in screens/EvoTD.
import type { Mon } from './types'
import * as T from './tuning'
import { DEX, pick, sp } from './engine'

export type Eff = 'splash' | 'slow' | 'poison' | 'chain' | 'stun' | 'snipe' | 'curse' | 'melee' | 'dragon' | 'air' | 'wall'
/** A tower line: its three stages (Magikarp has two), what it does, and its first-stage numbers [damage, seconds between shots, range]. */
export type Line = { key: string; name: string; ids: number[]; eff: Eff; base: [number, number, number]; note: string }
export const LINES: Line[] = [
  { key: 'fire', name: 'ไฟ', ids: [4, 5, 6], eff: 'splash', base: [9, 1, 85], note: 'ระเบิดวงกว้าง' },
  { key: 'water', name: 'น้ำ', ids: [7, 8, 9], eff: 'slow', base: [6, 0.9, 85], note: 'ทำให้ช้า' },
  { key: 'grass', name: 'หญ้า', ids: [1, 2, 3], eff: 'poison', base: [5, 0.9, 85], note: 'พิษต่อเนื่อง' },
  { key: 'electric', name: 'ไฟฟ้า', ids: [172, 25, 26], eff: 'chain', base: [7, 0.9, 85], note: 'สายฟ้าโซ่' },
  { key: 'rock', name: 'หิน', ids: [74, 75, 76], eff: 'stun', base: [18, 1.8, 70], note: 'หนัก ทำให้มึน' },
  { key: 'psychic', name: 'พลังจิต', ids: [63, 64, 65], eff: 'snipe', base: [16, 1.7, 140], note: 'ยิงไกล คริติคอล' },
  { key: 'ghost', name: 'ผี', ids: [92, 93, 94], eff: 'curse', base: [5, 1, 90], note: 'คำสาป ศัตรูโดนแรงขึ้น' },
  { key: 'fighting', name: 'ต่อสู้', ids: [66, 67, 68], eff: 'melee', base: [8, 0.45, 55], note: 'ระยะใกล้ ต่อยรัว' },
  { key: 'dragon', name: 'มังกร', ids: [147, 148, 149], eff: 'dragon', base: [12, 1.1, 95], note: 'แรงรอบด้าน x2 ใส่บอส' },
  { key: 'flying', name: 'บิน', ids: [16, 17, 18], eff: 'air', base: [5, 0.5, 90], note: 'ยิงรัว x2 ใส่ตัวบิน' },
  { key: 'wall', name: 'กำแพง', ids: [129, 130], eff: 'wall', base: [0, 1, 0], note: 'ถูก ไว้ทำเขาวงกต (Gyarados แรงมาก)' },
]
export const lineOf = (key: string) => LINES.find((l) => l.key === key)!

/** Gold to buy (stage 0) or to evolve to `stage`. Magikarp is cheap, Gyarados is not. */
export function stageCost(l: Line, stage: number) {
  if (l.eff === 'wall') return stage === 0 ? 10 : 400
  return T.EVOTD.cost[stage]
}
export const starCost = (stars: number) => Math.round(T.EVOTD.starBase * T.EVOTD.starGrow ** stars)
/** Gold put into a tower so far. */
export function towerSpent(l: Line, stage: number, stars: number) {
  let g = 0
  for (let s = 0; s <= stage; s++) g += stageCost(l, s)
  for (let s = 0; s < stars; s++) g += starCost(s)
  return g
}
/** The best card rarity bonus among the pokemon of this line the player owns (a UR Charizard makes every fire tower stronger). */
export function lineBonus(l: Line, mons: Mon[]) {
  let b = 1
  for (const m of mons) if (l.ids.includes(m.sp)) b = Math.max(b, T.rarBonus(m.rar))
  return b
}

export type TwStats = { dmg: number; every: number; range: number; eff: Eff; type: string; id: number }
export function towerStats(l: Line, stage: number, stars: number, bonus = 1): TwStats {
  const K = T.EVOTD
  const id = l.ids[stage]
  const type = sp(id).types[0]
  if (l.eff === 'wall') {
    // Gyarados: a furious splash tower
    return stage === 0
      ? { dmg: 0, every: 1, range: 0, eff: 'wall', type, id }
      : { dmg: 70 * bonus * K.starDmg ** stars, every: 1.1, range: 100, eff: 'splash', type, id }
  }
  const [d, e, r] = l.base
  return {
    dmg: d * K.dmg * K.stageDmg[stage] * K.starDmg ** stars * bonus,
    every: e * K.stageRate[stage],
    range: r * K.stageRange[stage],
    eff: l.eff,
    type,
    id,
  }
}

/* ---------- the walking field ---------- */
export const SPAWN = { c: 5, r: 0 }
export const EXIT = { c: 6, r: T.EVOTD.rows - 1 }
/** Steps from every free cell to the exit (Infinity where blocked or cut off); `block` says which cells hold towers. */
export function flowField(block: (c: number, r: number) => boolean) {
  const { cols, rows } = T.EVOTD
  const d = new Array(cols * rows).fill(Infinity)
  const q: number[] = []
  const start = EXIT.r * cols + EXIT.c
  if (block(EXIT.c, EXIT.r)) return d
  d[start] = 0
  q.push(start)
  for (let i = 0; i < q.length; i++) {
    const k = q[i]
    const c = k % cols
    const r = (k - c) / cols
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nc = c + dc
      const nr = r + dr
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || block(nc, nr)) continue
      const nk = nr * cols + nc
      if (d[nk] !== Infinity) continue
      d[nk] = d[k] + 1
      q.push(nk)
    }
  }
  return d
}

export type EFoe = { sp: number; boss: boolean; fly: boolean }
/** One species a wave, like the classic maps: flyers every few waves, a boss on every tenth (legendary from 20). */
export function waveOf(wave: number, rnd = Math.random): EFoe[] {
  const K = T.EVOTD
  const boss = wave % K.bossEvery === 0
  const fly = !boss && wave % K.flyEvery === 0
  const pool = DEX.filter((s) => !s.legend && !s.baby && (!fly || s.types.includes('flying')))
  const id = pick(pool.map((s) => [s.id, 1] as const), rnd)
  if (boss) {
    const bp = DEX.filter((s) => (wave >= 20 ? s.legend : !s.legend && !s.baby && s.from))
    return [{ sp: pick(bp.map((s) => [s.id, 1] as const), rnd), boss: true, fly: false }]
  }
  return Array.from({ length: K.count }, () => ({ sp: id, boss: false, fly }))
}
export function efoeStats(f: EFoe, wave: number) {
  const K = T.EVOTD
  const s = sp(f.sp).stats
  const bulk = (s.hp + s.def + s.spd) / 3
  return {
    hp: Math.round(K.hp * (0.6 + bulk / 120) * K.hpGrow ** (wave - 1) * (f.boss ? K.bossHp : 1) * (f.fly ? 0.75 : 1)),
    speed: K.speed * (0.8 + s.spe / 250) * (f.boss ? 0.6 : 1),
    gold: Math.round((K.killGold[0] + wave * K.killGold[1]) * (f.boss ? 12 : 1)),
  }
}
export const interestOf = (gold: number, wave: number) => Math.min(Math.floor(gold * T.EVOTD.interest), T.EVOTD.interestCap + wave * T.EVOTD.interestPer)
export const evoWaveGold = (wave: number) => Math.round(T.EVOTD.waveGold[0] + wave * T.EVOTD.waveGold[1])
