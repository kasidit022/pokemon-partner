import dexData from '../data/pokedex.json'
import type { Evo, Game, Mon, Species, Trainer } from './types'
import * as T from './tuning'
import { itemName } from './items'

export const DEX = dexData as Species[]
/** Special partners that are not in the dex: they cannot be adopted, met in the wild or hatched. */
export const SPECIAL: Record<number, Species> = {
  [T.BLACK_PIKA.id]: {
    id: T.BLACK_PIKA.id, en: 'Black Pikachu', ja: 'くろいピカチュウ', genus: 'Shadow Mouse Pokémon', types: ['electric', 'dark'],
    stats: { hp: 70, atk: 115, def: 60, spa: 115, spd: 70, spe: 130 },
    capture: 3, from: null, chain: 0, baby: false, legend: true, evos: [],
  },
}
export const sp = (id: number) => SPECIAL[id] ?? DEX[id - 1]
/** The highest species number in the game; evolutions beyond it do not exist here. */
export const DEX_MAX = DEX.length

export const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v))
const pad = (n: number) => String(n).padStart(2, '0')
export const dayStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = (now = Date.now()) => dayStr(new Date(now))
export const yesterday = (now = Date.now()) => dayStr(new Date(now - 864e5))
export const isDay = (now = Date.now()) => {
  const h = new Date(now).getHours()
  return h >= 6 && h < 18
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

export function depth(id: number) {
  let d = 0
  let s = sp(id)
  while (s.from && s.from <= DEX_MAX) {
    d++
    s = sp(s.from)
  }
  return d
}

export function newMon(spId: number, opts: Partial<Mon> = {}, now = Date.now()): Mon {
  return {
    id: uid(),
    sp: spId,
    nick: '',
    shiny: false,
    lv: T.adoptLevel(depth(spId)),
    exp: 0,
    bond: 0,
    hunger: 80,
    energy: 90,
    mood: 70,
    sleeping: false,
    str: 0,
    sta: 0,
    mind: 0,
    pets: { d: '', n: 0 },
    play: { d: '', strokes: 0, hugs: 0, balls: 0, wishes: 0 },
    wish: null,
    wishNext: 0,
    last: now,
    caught: now,
    fav: false,
    loc: 'party',
    act: null,
    buff: 0,
    camp: null,
    log: [],
    ...opts,
  }
}

export function newGame(name: string, starter: number, now = Date.now()): Game {
  const m = newMon(starter, {}, now)
  m.lv = 5
  m.log = [{ t: now, x: 'เจอกันครั้งแรก' }]
  const trainer: Trainer = {
    name,
    active: m.id,
    coins: T.START.coins,
    inv: { ...T.START.inv },
    streak: { d: '', n: 0 },
    created: now,
    free: true,
    sound: true,
    seen: [starter],
    eggs: [],
    eggStreak: 0,
    wild: [],
    fit: { d: '', n: 0, keys: [] },
    runner: { d: '', coins: 0, best: 0 },
    boss: { d: '', n: 0, wins: 0, rank: 0 },
    mini: { d: '', coins: 0, best: 0 },
    share: true,
  }
  return { v: 1, trainer, mons: [m], saved: now }
}

/** The name shown: SR partners carry a star after it, SSR ones a crown. */
export const displayName = (m: Mon) => (m.nick || sp(m.sp).en) + T.RAR_MARK[m.rar ?? 'R']

/* ---------- time ---------- */
export function tickMon(m: Mon, now = Date.now()) {
  let h = (now - m.last) / 36e5
  m.last = now
  if (!(h > 0)) return
  h = Math.min(h, T.DECAY.maxHours)
  if (m.loc === 'pc') h *= T.DECAY.pcFactor
  const D = T.DECAY
  if (m.sleeping) {
    m.hunger = clamp(m.hunger - D.asleep.hunger * h)
    m.energy = clamp(m.energy + D.asleep.energy * h)
    m.mood = clamp(m.mood - D.asleep.mood * h)
  } else {
    m.hunger = clamp(m.hunger - D.awake.hunger * h)
    m.energy = clamp(m.energy + D.awake.energy * h)
    m.mood = clamp(m.mood - (m.hunger < D.hungryBelow ? D.awake.moodHungry : D.awake.mood) * h)
  }
  if (m.hunger < D.starvingBelow) m.bond = Math.max(0, m.bond - D.starvingBondPerHour * h)
}

export function tickAll(g: Game, now = Date.now()) {
  for (const m of g.mons) tickMon(m, now)
}

/* ---------- progress ---------- */
export const tierIndex = (bond: number) => T.BOND_TIERS.reduce((a, t, i) => (bond >= t[0] ? i : a), 0)
export const tierName = (bond: number) => T.BOND_TIERS[tierIndex(bond)][1]
export const statProgress = (x: number) => {
  const l = T.statLevel(x)
  const a = 10 * (l - 1) ** 2
  const b = 10 * l * l
  return (x - a) / (b - a)
}

export type Gain = { exp?: number; bond?: number; str?: number; sta?: number; mind?: number }
/** Applies a gain and returns how many levels were gained. */
export function gain(m: Mon, g: Gain) {
  m.str += g.str ?? 0
  m.sta += g.sta ?? 0
  m.mind += g.mind ?? 0
  m.bond = Math.min(T.BOND_MAX, m.bond + (g.bond ?? 0))
  m.exp += (g.exp ?? 0) * (m.held === 'lucky-egg' ? T.HELD.egg : 1)
  let ups = 0
  while (m.lv < 100 && m.exp >= T.expToNext(m.lv)) {
    m.exp -= T.expToNext(m.lv)
    m.lv++
    ups++
  }
  if (m.lv >= 100) m.exp = 0
  return ups
}

/**
 * Applies a gain to `m`. With EXP share on, every other party member gets the same EXP in full
 * (EXP only: bond and training stats stay with the one who did the work).
 * Returns how many levels `m` gained, and the party members that levelled up.
 */
export function gainParty(g: Game, m: Mon, x: Gain, now = Date.now()) {
  x = { ...x, exp: (x.exp ?? 0) * T.RATE.exp, bond: (x.bond ?? 0) * T.RATE.bond }
  const ups = gain(m, x)
  const others: Mon[] = []
  if (g.trainer.share && x.exp)
    for (const o of g.mons)
      if (o !== m && o.loc === 'party' && gain(o, { exp: x.exp }) > 0) {
        log(o, `เลเวลอัปเป็น ${o.lv} (แชร์ EXP)`, now)
        others.push(o)
      }
  return { ups, others }
}

/** Uses one rare candy on `m`: one level up at once, the EXP it holds stays. False if there is none or it is at the top. */
export function useCandy(g: Game, m: Mon, now = Date.now()) {
  const inv = g.trainer.inv
  if ((inv['rare-candy'] ?? 0) <= 0 || m.lv >= 100) return false
  inv['rare-candy']--
  stat(g.trainer, 'candy')
  m.lv++
  if (m.lv >= 100) m.exp = 0
  log(m, `กินแรร์แคนดี้ เลเวลอัปเป็น ${m.lv}`, now)
  return true
}

/** Puts a held item on `m` (or takes it off with ''): the one it wore goes back to the bag. */
export function setHeld(g: Game, m: Mon, id: string) {
  const inv = g.trainer.inv
  if (id && (inv[id] ?? 0) <= 0) return false
  if (m.held) inv[m.held] = (inv[m.held] ?? 0) + 1
  if (id) inv[id]--
  m.held = id || undefined
  return true
}

/** Statistics: add to a counter, or keep the best value. */
export function stat(t: Trainer, key: string, n = 1) {
  t.stats ??= {}
  t.stats[key] = (t.stats[key] ?? 0) + n
}
export function statMax(t: Trainer, key: string, v: number) {
  t.stats ??= {}
  t.stats[key] = Math.max(t.stats[key] ?? 0, v)
}

export function log(m: Mon, x: string, now = Date.now()) {
  m.log.unshift({ t: now, x })
  if (m.log.length > 200) m.log.length = 200
}

export function trained(t: Trainer, now = Date.now()) {
  const d = today(now)
  if (t.streak.d === d) return
  t.streak.n = t.streak.d === yesterday(now) ? t.streak.n + 1 : 1
  t.streak.d = d
}

export const currentStreak = (t: Trainer, now = Date.now()) =>
  t.streak.d === today(now) || t.streak.d === yesterday(now) ? t.streak.n : 0

export type Refusal = 'sleep' | 'busy' | 'tired' | 'hungry' | null
export function canTrain(m: Mon): Refusal {
  if (m.sleeping) return 'sleep'
  if (m.act || m.camp) return 'busy'
  if (m.energy < T.TRAIN_MIN.energy) return 'tired'
  if (m.hunger < T.TRAIN_MIN.hunger) return 'hungry'
  return null
}

/* ---------- evolution ---------- */
function physOk(m: Mon, phys: number) {
  const diff = m.str - m.sta
  const close = Math.abs(diff) <= Math.max(10, 0.1 * Math.max(m.str, m.sta))
  if (phys === 0) return close
  if (close) return false
  return phys > 0 ? diff > 0 : diff < 0
}

export function evoMet(m: Mon, e: Evo, inv: Record<string, number>, now = Date.now()) {
  if (e.to > DEX_MAX) return false
  switch (e.kind) {
    case 'level':
      return m.lv >= (e.level ?? 100) && (e.phys === undefined || physOk(m, e.phys))
    case 'friend':
      return m.bond >= T.FRIEND_EVOLVE_BOND && (!e.time || (e.time === 'day') === isDay(now))
    case 'item':
      return (inv[e.item!] ?? 0) > 0
    case 'trade':
      return (inv['link-cable'] ?? 0) > 0 && (!e.held || (inv[e.held] ?? 0) > 0)
  }
}

export const eligibleEvos = (m: Mon, inv: Record<string, number>, now = Date.now()) =>
  sp(m.sp).evos.filter((e) => evoMet(m, e, inv, now))

export function evoText(e: Evo) {
  switch (e.kind) {
    case 'level': {
      let s = `ถึงเลเวล ${e.level}`
      if (e.phys === 1) s += ' และพลังหมัดมากกว่าความอึด'
      if (e.phys === -1) s += ' และความอึดมากกว่าพลังหมัด'
      if (e.phys === 0) s += ' และพลังหมัดกับความอึดพอๆ กัน'
      return s
    }
    case 'friend':
      return `ความสนิทถึงขั้น "สนิทกัน"${e.time === 'day' ? ' ตอนกลางวัน' : e.time === 'night' ? ' ตอนกลางคืน' : ''}`
    case 'item':
      return `ใช้${itemName(e.item!)}`
    case 'trade':
      return `ใช้ลิงก์เคเบิล${e.held ? ' + ' + itemName(e.held) : ''}`
  }
}

export function evolve(g: Game, m: Mon, e: Evo, now = Date.now()) {
  const inv = g.trainer.inv
  if (e.kind === 'item') inv[e.item!]--
  if (e.kind === 'trade') {
    inv['link-cable']--
    if (e.held) inv[e.held]--
  }
  const from = sp(m.sp).en
  m.sp = e.to
  seen(g.trainer, e.to)
  log(m, `วิวัฒนาการจาก ${from} เป็น ${sp(e.to).en}`, now)
}

/** Does this evolution consume the given item (a stone, the link cable, or a held item)? */
export const evoUsesItem = (e: Evo, id: string) =>
  e.to <= DEX_MAX && ((e.kind === 'item' && e.item === id) || (e.kind === 'trade' && (id === 'link-cable' || e.held === id)))

/** Species that can evolve with the given item. */
export const itemSpecies = (id: string) => DEX.filter((s) => s.evos.some((e) => evoUsesItem(e, id)))

/** Owned Pokémon that can use the item, with what is still missing (the other half of a trade pair) if anything. */
export function itemUsers(g: Game, id: string) {
  const inv = g.trainer.inv
  const out: { mon: Mon; evo: Evo; missing: string | null; busy: boolean }[] = []
  for (const mon of g.mons)
    for (const evo of sp(mon.sp).evos) {
      if (!evoUsesItem(evo, id)) continue
      let missing: string | null = null
      if (evo.kind === 'trade') {
        if ((inv['link-cable'] ?? 0) <= 0) missing = 'link-cable'
        else if (evo.held && (inv[evo.held] ?? 0) <= 0) missing = evo.held
      }
      out.push({ mon, evo, missing, busy: !!mon.act })
    }
  return out.sort((a, b) => Number(!!a.missing) - Number(!!b.missing) || Number(b.mon.loc === 'party') - Number(a.mon.loc === 'party'))
}

export function seen(t: Trainer, id: number) {
  if (SPECIAL[id]) return
  if (!t.seen.includes(id)) t.seen.push(id)
}

/* ---------- wild & eggs ---------- */
const NIGHT = new Set([41, 42, 92, 93, 94, 163, 164, 169, 197, 198, 200, 215, 228, 229, 261, 302, 353, 355])
const DAYTIME = new Set([10, 11, 12, 13, 16, 17, 21, 165, 166, 187, 188, 191, 192, 193])

export function wildWeights(now = Date.now()) {
  const day = isDay(now)
  return DEX.filter((s) => !s.legend && !s.baby).map((s) => {
    let w = (s.capture + 10) / 265
    const d = depth(s.id)
    if (d === 1) w *= 0.15
    if (d >= 2) w *= 0.03
    if (NIGHT.has(s.id)) w *= day ? 0.2 : 3
    if (DAYTIME.has(s.id)) w *= day ? 3 : 0.2
    return [s.id, w] as const
  })
}

export function pick(weights: readonly (readonly [number, number])[], rnd = Math.random) {
  const total = weights.reduce((a, [, w]) => a + w, 0)
  let r = rnd() * total
  for (const [id, w] of weights) {
    r -= w
    if (r <= 0) return id
  }
  return weights[weights.length - 1][0]
}

export function rollEncounters(minutes: number, now = Date.now(), rnd = Math.random) {
  const rolls = Math.floor(minutes / T.WALK.encounterEveryMin)
  const out: number[] = []
  const w = wildWeights(now)
  for (let i = 0; i < rolls; i++) if (rnd() < T.WALK.encounterChance) out.push(pick(w, rnd))
  return out
}

export const catchChance = (spId: number, bond: number, ball = 1) =>
  Math.min(0.97, (sp(spId).capture / 255) * ball * (1 + tierIndex(bond) * 0.2) + 0.12)

export function eggSpecies(rnd = Math.random) {
  const pool = DEX.filter((s) => !s.legend && (s.baby || (!s.from && !DEX.some((b) => b.baby && b.evos.some((e) => e.to === s.id)))))
  return pick(pool.map((s) => [s.id, s.baby ? 3 : 1] as const), rnd)
}

export const rollShiny = (rnd = Math.random) => rnd() < T.SHINY_ODDS

export function partyOf(g: Game) {
  return g.mons.filter((m) => m.loc === 'party')
}
export function activeMon(g: Game) {
  return g.mons.find((m) => m.id === g.trainer.active) ?? g.mons[0]
}
/** Gives the black Pikachu, once: after a boss win with the boss level it asks for open. Returns it, or null. */
export function giftBlackPika(g: Game, now = Date.now()) {
  const K = T.BLACK_PIKA
  if (g.trainer.black || g.trainer.boss.rank < K.rank) return null
  g.trainer.black = true
  const m = addMon(g, newMon(K.id, { lv: K.lv, fav: true, bond: 50 }, now))
  log(m, 'โผล่มาจากเงาหลังศึกบอส แล้วขอตามมาด้วย', now)
  return m
}

export function addMon(g: Game, m: Mon) {
  m.loc = partyOf(g).length < T.PARTY_MAX ? 'party' : 'pc'
  g.mons.push(m)
  seen(g.trainer, m.sp)
  return m
}
