// Rock-paper-scissors battles and the eight gyms. Pure rules, no React.
// Attack beats charge, charge beats guard, guard beats attack. A full gauge turns the next attack into a special.
import type { Mon, Trainer } from './types'
import * as T from './tuning'
import { displayName, sp, today } from './engine'
import { typeMult } from './boss'

export type Move = 'atk' | 'chg' | 'grd'
export const MOVES: Move[] = ['atk', 'chg', 'grd']
export const MOVE_TH: Record<Move, string> = { atk: 'โจมตี', chg: 'ชาร์จ', grd: 'ป้องกัน' }
const BEATS: Record<Move, Move> = { atk: 'chg', chg: 'grd', grd: 'atk' }

export type Fighter = { sp: number; name: string; lv: number; hp: number; max: number; gauge: number; pow: number; def: number; types: string[] }

/** A fighter of this species and level. Punch power adds damage, stamina adds HP, a held item its own bonus. */
export function fighter(spId: number, lv: number, o: { name?: string; str?: number; sta?: number; held?: string; rar?: import('./types').Rar } = {}): Fighter {
  const G = T.GYM
  const s = sp(spId)
  const st = s.stats
  const max = Math.round((G.hp + st.hp * G.hpPerStat + lv * G.hpPerLv) * (1 + (T.statLevel(o.sta ?? 0) - 1) * G.perStaLv) * (o.held === 'heart-charm' ? T.HELD.heartHp : 1) * T.rarBonus(o.rar))
  return {
    sp: spId,
    name: o.name ?? s.en,
    lv,
    hp: max,
    max,
    gauge: 0,
    pow: (Math.max(st.atk, st.spa) / 90) * (1 + lv * G.powPerLv) * (1 + (T.statLevel(o.str ?? 0) - 1) * G.perStrLv) * (o.held === 'power-band' ? T.HELD.power : 1) * T.rarBonus(o.rar),
    def: 0.7 + (st.def + st.spd) / 400,
    types: s.types,
  }
}
export const fighterOf = (m: Mon) => fighter(m.sp, m.lv, { name: displayName(m), str: m.str, sta: m.sta, held: m.held, rar: m.rar })

export const hit = (a: Fighter, d: Fighter, k = 1) => Math.max(1, Math.round((T.GYM.base * a.pow * typeMult(a.types[0], d.types) * k) / d.def))

export type Round = { ma: Move; mb: Move; win: 'a' | 'b' | 'draw'; toA: number; toB: number; specA: boolean; specB: boolean }
/** Plays one round and applies it to both fighters. */
export function resolve(a: Fighter, b: Fighter, ma: Move, mb: Move): Round {
  const G = T.GYM
  const specA = ma === 'atk' && a.gauge >= 100
  const specB = mb === 'atk' && b.gauge >= 100
  if (specA) a.gauge = 0
  if (specB) b.gauge = 0
  const ka = specA ? G.special : 1
  const kb = specB ? G.special : 1
  let toA = 0
  let toB = 0
  const win = ma === mb ? 'draw' : BEATS[ma] === mb ? 'a' : 'b'
  if (ma === 'atk' && mb === 'atk') {
    toB = hit(a, b, G.clash * ka)
    toA = hit(b, a, G.clash * kb)
  } else if (ma === 'chg' && mb === 'chg') {
    a.gauge = Math.min(100, a.gauge + G.chargeDraw)
    b.gauge = Math.min(100, b.gauge + G.chargeDraw)
  } else if (win !== 'draw') {
    const [w, l, mw, kl] = win === 'a' ? [a, b, ma, kb] : [b, a, mb, ka]
    let toL = 0
    let toW = 0
    if (mw === 'atk') toL = hit(w, l, win === 'a' ? ka : kb)
    else if (mw === 'chg') {
      w.gauge = Math.min(100, w.gauge + G.charge)
      toL = hit(w, l, G.chargeHit)
    } else if (kl > 1) toW = hit(l, w, G.guardedSpecial * kl) // a special still gets half through a guard
    else toL = hit(w, l, G.counter)
    if (win === 'a') [toB, toA] = [toL, toW]
    else [toA, toB] = [toL, toW]
  }
  a.hp = Math.max(0, a.hp - toA)
  b.hp = Math.max(0, b.hp - toB)
  return { ma, mb, win, toA, toB, specA, specB }
}

/** The computer's move: its habit, bent by the gauges (a full one wants out, the foe's full one wants a guard). */
export function aiMove(self: Fighter, foe: Fighter, habit: [number, number, number], rnd = Math.random): Move {
  const w = [...habit]
  if (self.gauge >= 100) w[0] += 2.5
  if (foe.gauge >= 100) w[2] += 1.5
  if (self.gauge >= 100) w[1] = 0
  let r = rnd() * (w[0] + w[1] + w[2])
  for (let i = 0; i < 3; i++) {
    r -= w[i]
    if (r <= 0) return MOVES[i]
  }
  return 'grd'
}

/* ---------- gyms ---------- */
export type Gym = { name: string; leader: string; type: string; team: number[]; habit: [number, number, number]; gift: string }
// habit: how much the leader likes to attack, charge and guard
export const GYMS: Gym[] = [
  { name: 'ยิมหินผา', leader: 'ครูฝึกก้อนหิน', type: 'rock', team: [74, 299, 95], habit: [1, 1, 2], gift: 'power-band' },
  { name: 'ยิมสายน้ำ', leader: 'นักว่ายน้ำ', type: 'water', team: [120, 183, 121], habit: [1.2, 1.5, 1], gift: 'rare-candy' },
  { name: 'ยิมสายฟ้า', leader: 'ช่างไฟ', type: 'electric', team: [100, 82, 26], habit: [2, 1, 0.8], gift: 'quick-claw' },
  { name: 'ยิมป่าเขียว', leader: 'คนสวน', type: 'grass', team: [114, 45, 286], habit: [1, 2, 1.2], gift: 'rare-candy' },
  { name: 'ยิมเปลวไฟ', leader: 'นักเป่าไฟ', type: 'fire', team: [77, 324, 59], habit: [2.2, 1, 0.6], gift: 'heart-charm' },
  { name: 'ยิมพลังจิต', leader: 'หมอดู', type: 'psychic', team: [64, 178, 65], habit: [1, 2.2, 1], gift: 'lucky-egg' },
  { name: 'ยิมน้ำแข็ง', leader: 'นักสเก็ต', type: 'ice', team: [87, 362, 131], habit: [1, 1.2, 2], gift: 'amulet-coin' },
  { name: 'ยิมมังกร', leader: 'จ้าวมังกร', type: 'dragon', team: [148, 373, 149], habit: [1.6, 1.6, 1.2], gift: 'rare-candy' },
]
export const gymLevel = (i: number, slot: number) => T.GYM.lv + i * T.GYM.lvPerGym + [0, 1, 3][slot]
export const gymTeam = (i: number) => GYMS[i].team.map((id, k) => fighter(id, gymLevel(i, k)))
export const badges = (t: Trainer) => t.gym?.badges ?? 0

/** The trainer's side: the active partner first, then the party members that are home and awake, three at most. */
export function myTeam(mons: Mon[], active: string) {
  const ok = mons.filter((m) => m.loc === 'party' && !m.camp && !m.act && (m.id === active || !m.sleeping))
  return [...ok.filter((m) => m.id === active), ...ok.filter((m) => m.id !== active)].slice(0, T.GYM.team)
}

export type GymReward = { win: boolean; first: boolean; exp: number; coins: number; gift: string | null }
export function gymReward(t: Trainer, i: number, win: boolean, now = Date.now()): GymReward {
  const G = T.GYM
  const first = win && i >= badges(t)
  const paid = win && (first || t.gym?.d !== today(now))
  return {
    win,
    first,
    exp: Math.round((G.exp + i * G.expPerGym) * (win ? 1 : G.loseExp)),
    coins: first ? G.coins + i * G.coinsPerGym : paid ? Math.round((G.coins + i * G.coinsPerGym) * G.rematch) : 0,
    gift: first ? GYMS[i].gift : null,
  }
}
export function applyGym(t: Trainer, i: number, r: GymReward, now = Date.now()) {
  t.gym ??= { badges: 0, d: '' }
  t.coins += r.coins
  if (r.coins && !r.first) t.gym.d = today(now)
  if (r.first) t.gym.badges = Math.max(t.gym.badges, i + 1)
  if (r.gift) t.inv[r.gift] = (t.inv[r.gift] ?? 0) + 1
}
