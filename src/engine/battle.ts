// Rock-paper-scissors battles and the hundred-floor gym tower. Pure rules, no React.
// Rock beats scissors, scissors beat paper, paper beats rock. The winner of a round hits; ultWins wins fill the
// gauge, and the win that fills it fires the ultimate at once.
import type { Mon, Trainer } from './types'
import * as T from './tuning'
import { DEX, displayName, sp } from './engine'
import { typeMult } from './boss'

export type Move = 'rock' | 'paper' | 'scissors'
export const MOVES: Move[] = ['rock', 'paper', 'scissors']
export const MOVE_TH: Record<Move, string> = { rock: 'ค้อน', paper: 'กระดาษ', scissors: 'กรรไกร' }
export const MOVE_ICON: Record<Move, string> = { rock: '✊', paper: '✋', scissors: '✌️' }
const BEATS: Record<Move, Move> = { rock: 'scissors', scissors: 'paper', paper: 'rock' }
const BEATEN_BY: Record<Move, Move> = { scissors: 'rock', paper: 'scissors', rock: 'paper' }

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
/** One charge step: the gauge runs 0..100 and fills after ultWins wins. */
const STEP = 100 / T.GYM.ultWins
/** Plays one round and applies it to both fighters. */
export function resolve(a: Fighter, b: Fighter, ma: Move, mb: Move): Round {
  const G = T.GYM
  let toA = 0
  let toB = 0
  let specA = false
  let specB = false
  const win = ma === mb ? 'draw' : BEATS[ma] === mb ? 'a' : 'b'
  if (win === 'draw') {
    toA = hit(b, a, G.draw)
    toB = hit(a, b, G.draw)
  } else {
    const [w, l] = win === 'a' ? [a, b] : [b, a]
    w.gauge = Math.min(100, w.gauge + STEP)
    const ult = w.gauge >= 99.9
    if (ult) w.gauge = 0
    const dmg = hit(w, l, ult ? G.special : G.win)
    if (win === 'a') [toB, specA] = [dmg, ult]
    else [toA, specB] = [dmg, ult]
  }
  a.hp = Math.max(0, a.hp - toA)
  b.hp = Math.max(0, b.hp - toB)
  return { ma, mb, win, toA, toB, specA, specB }
}

/** The computer's hand: its habit (how much it likes rock, paper, scissors), and now and then it reads the player's last hand and plays what beats it. */
export function aiMove(habit: [number, number, number], read = 0, last?: Move, rnd = Math.random): Move {
  if (last && rnd() < read) return BEATEN_BY[last]
  let r = rnd() * (habit[0] + habit[1] + habit[2])
  for (let i = 0; i < 3; i++) {
    r -= habit[i]
    if (r <= 0) return MOVES[i]
  }
  return 'scissors'
}

/* ---------- the tower ---------- */
export type Gym = { name: string; leader: string; type: string; team: number[]; habit: [number, number, number]; gift: string }
// ten gyms of ten floors each: nine floors of the gym's minions, then its leader. habit: rock, paper, scissors
export const GYMS: Gym[] = [
  { name: 'ยิมหินผา', leader: 'ครูฝึกก้อนหิน', type: 'rock', team: [74, 299, 95], habit: [2.2, 1, 1], gift: 'power-band' },
  { name: 'ยิมสายน้ำ', leader: 'นักว่ายน้ำ', type: 'water', team: [120, 183, 121], habit: [1, 2.2, 1], gift: 'rare-candy' },
  { name: 'ยิมสายฟ้า', leader: 'ช่างไฟ', type: 'electric', team: [100, 82, 26], habit: [1, 1, 2.2], gift: 'quick-claw' },
  { name: 'ยิมป่าเขียว', leader: 'คนสวน', type: 'grass', team: [114, 45, 286], habit: [1, 2, 1.5], gift: 'rare-candy' },
  { name: 'ยิมเปลวไฟ', leader: 'นักเป่าไฟ', type: 'fire', team: [77, 324, 59], habit: [2, 1, 1.6], gift: 'heart-charm' },
  { name: 'ยิมพลังจิต', leader: 'หมอดู', type: 'psychic', team: [64, 178, 65], habit: [1.3, 1.3, 1.3], gift: 'lucky-egg' },
  { name: 'ยิมน้ำแข็ง', leader: 'นักสเก็ต', type: 'ice', team: [87, 362, 131], habit: [1.6, 2, 1], gift: 'amulet-coin' },
  { name: 'ยิมมังกร', leader: 'จ้าวมังกร', type: 'dragon', team: [148, 373, 149], habit: [1.8, 1, 1.8], gift: 'rare-candy' },
  { name: 'ยิมรัตติกาล', leader: 'นินจาเงา', type: 'dark', team: [359, 229, 248], habit: [1, 1.8, 1.8], gift: 'power-band' },
  { name: 'ยอดหอคอย', leader: 'แชมเปี้ยน', type: 'steel', team: [376, 149, 384], habit: [1.4, 1.4, 1.4], gift: 'lucky-egg' },
]
export const isBoss = (floor: number) => floor % T.GYM.bossEvery === 0
/** The gym a floor belongs to (floors 1–10 are the first gym). */
export const gymOf = (floor: number) => Math.min(GYMS.length - 1, Math.floor((floor - 1) / T.GYM.bossEvery))
export const floorLevel = (floor: number, slot = 0) =>
  Math.min(100, Math.round(T.GYM.lv0 + floor * T.GYM.lvPerFloor) + (isBoss(floor) ? T.GYM.bossLv[slot] ?? 0 : 0))
/** How often this floor's foe reads the player's last hand. */
export const floorRead = (floor: number) => Math.min(T.GYM.readMax, floor * T.GYM.readPerFloor * (isBoss(floor) ? 1.5 : 1))

const pools: Record<string, number[]> = {}
/** The gym type's ordinary Pokémon, weakest first. */
function pool(type: string) {
  if (pools[type]) return pools[type]
  const pw = (id: number) => Object.values(sp(id).stats).reduce((a, b) => a + b, 0)
  return (pools[type] = DEX.map((_, i) => i + 1)
    .filter((id) => !sp(id).legend && sp(id).types.includes(type))
    .sort((a, b) => pw(a) - pw(b)))
}
/** The species on a floor: the leader's team on a boss floor, else one to three minions, stronger higher up. */
export function floorSpecies(floor: number): number[] {
  const y = GYMS[gymOf(floor)]
  if (isBoss(floor)) return y.team
  const p = pool(y.type)
  const pos = ((floor - 1) % T.GYM.bossEvery) + 1 // 1..9
  const n = pos <= 3 ? 1 : pos <= 6 ? 2 : 3
  const base = Math.floor(((gymOf(floor) * 9 + pos) / (GYMS.length * 9)) * (p.length - 1))
  return Array.from({ length: n }, (_, k) => p[Math.max(0, Math.min(p.length - 1, base - k * 2))])
}
export const floorTeam = (floor: number) => floorSpecies(floor).map((id, k) => fighter(id, floorLevel(floor, k)))
/** The highest floor cleared. */
export const topFloor = (t: Trainer) => t.gym?.floor ?? 0
/** Leaders beaten. */
export const badges = (t: Trainer) => Math.floor(topFloor(t) / T.GYM.bossEvery)

/** The trainer's side: the active partner first, then the party members that are home and awake, three at most. */
export function myTeam(mons: Mon[], active: string) {
  const ok = mons.filter((m) => m.loc === 'party' && !m.camp && !m.act && (m.id === active || !m.sleeping))
  return [...ok.filter((m) => m.id === active), ...ok.filter((m) => m.id !== active)].slice(0, T.GYM.team)
}

export type GymReward = { win: boolean; first: boolean; exp: number; coins: number; gift: string | null }
export function gymReward(t: Trainer, floor: number, win: boolean): GymReward {
  const G = T.GYM
  const first = win && floor > topFloor(t)
  const boss = isBoss(floor)
  const pay = (G.coins + floor * G.coinsPerFloor) * (boss ? G.bossPay : 1)
  return {
    win,
    first,
    exp: Math.round((G.exp + floor * G.expPerFloor) * (boss ? 2 : 1) * (win ? 1 : G.loseExp)),
    coins: !win ? 0 : first ? pay : Math.round(pay * G.rematch),
    gift: first && boss ? GYMS[gymOf(floor)].gift : null,
  }
}
export function applyGym(t: Trainer, floor: number, r: GymReward) {
  t.gym ??= { badges: 0, d: '' }
  t.coins += r.coins
  if (r.first) t.gym.floor = Math.max(topFloor(t), floor)
  t.gym.badges = badges(t)
  if (r.gift) t.inv[r.gift] = (t.inv[r.gift] ?? 0) + 1
}
