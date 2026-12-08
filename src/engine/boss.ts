// Boss-fight minigame: type match-ups, who the boss is, how strong both sides are, and what a fight pays. Pure rules, no React.
import type { Mon, Species, Trainer } from './types'
import * as T from './tuning'
import { DEX, DEX_MAX, pick, sp, today } from './engine'

/* ---------- types ---------- */
// attacker -> [strong against, weak against, no effect on]
const CHART: Record<string, [string, string, string]> = {
  normal: ['', 'rock steel', 'ghost'],
  fire: ['grass ice bug steel', 'fire water rock dragon', ''],
  water: ['fire ground rock', 'water grass dragon', ''],
  electric: ['water flying', 'electric grass dragon', 'ground'],
  grass: ['water ground rock', 'fire grass poison flying bug dragon steel', ''],
  ice: ['grass ground flying dragon', 'fire water ice steel', ''],
  fighting: ['normal ice rock dark steel', 'poison flying psychic bug fairy', 'ghost'],
  poison: ['grass fairy', 'poison ground rock ghost', 'steel'],
  ground: ['fire electric poison rock steel', 'grass bug', 'flying'],
  flying: ['grass fighting bug', 'electric rock steel', ''],
  psychic: ['fighting poison', 'psychic steel', 'dark'],
  bug: ['grass psychic dark', 'fire fighting poison flying ghost steel fairy', ''],
  rock: ['fire ice flying bug', 'fighting ground steel', ''],
  ghost: ['psychic ghost', 'dark', 'normal'],
  dragon: ['dragon', 'steel', 'fairy'],
  dark: ['psychic ghost', 'fighting dark fairy', ''],
  steel: ['ice rock fairy', 'fire water electric steel', ''],
  fairy: ['fighting dragon dark', 'fire poison steel', ''],
}

/** Damage multiplier of an attack type against a defender: strong, even or weak, so that no fight is hopeless. */
export function typeMult(att: string, defs: string[]) {
  const c = CHART[att]
  if (!c) return 1
  let m = 1
  for (const d of defs) {
    if (c[0].split(' ').includes(d)) m *= 2
    else if (c[1].split(' ').includes(d) || c[2].split(' ').includes(d)) m *= 0.5
  }
  return m > 1 ? T.BOSS.strong : m < 1 ? T.BOSS.weak : 1
}

/* ---------- specials and boss attacks ---------- */
export type Special = 'blast' | 'beam' | 'spread' | 'slow' | 'drain' | 'shield'
export const SPECIAL: Record<string, Special> = {
  fire: 'blast', fighting: 'blast', ground: 'blast', rock: 'blast',
  electric: 'beam', psychic: 'beam', dragon: 'beam', steel: 'beam',
  water: 'spread', flying: 'spread', bug: 'spread', normal: 'spread',
  ice: 'slow', ghost: 'slow', dark: 'slow',
  grass: 'drain', poison: 'drain',
  fairy: 'shield',
}
export const SPECIAL_TH: Record<Special, [string, string]> = {
  blast: ['ระเบิด', 'ลูกพลังระเบิดวงกว้าง ล้างกระสุนรอบบอส'],
  beam: ['ลำแสง', 'ลำแสงทะลุทั้งแนว ล้างกระสุนที่ขวาง'],
  spread: ['ยิงกระจาย', 'ยิงรัวเป็นพัดสามชุด'],
  slow: ['ชะลอเวลา', 'บอสและกระสุนช้าลง 4 วินาที'],
  drain: ['ดูดพลัง', 'โจมตีแล้วได้หัวใจคืน 1 ดวง'],
  shield: ['โล่', 'โล่กันกระสุน 5 วินาที สะท้อนดาเมจกลับ'],
}

export type Pattern = 'fan' | 'wave' | 'snipe' | 'rain' | 'rocks'
export const PATTERN: Record<string, Pattern> = {
  fire: 'fan', dragon: 'fan', fighting: 'fan', flying: 'fan',
  water: 'wave', ice: 'wave', psychic: 'wave', fairy: 'wave',
  electric: 'snipe', steel: 'snipe', dark: 'snipe', ghost: 'snipe',
  grass: 'rain', bug: 'rain', poison: 'rain', normal: 'rain',
  rock: 'rocks', ground: 'rocks',
}

/* ---------- the two sides ---------- */
/** Arceus is not in the dex: it exists only as the boss that cannot be beaten. */
export const ARCEUS = 493
const ARCEUS_SP = {
  id: ARCEUS, en: 'Arceus', ja: 'アルセウス', genus: 'Alpha Pokémon', types: ['normal'],
  stats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
  capture: 3, from: null, chain: 0, baby: false, legend: true, evos: [],
} as Species
/** The species of a boss: any of the dex, or Arceus. */
export const bossSpecies = (id: number) => (id === ARCEUS ? ARCEUS_SP : sp(id))
/** Now and then Arceus turns up instead of the boss that was drawn. */
export const rollArceus = (rnd = Math.random) => rnd() < T.BOSS.arceus.chance

const IN_DEX = (id: number) => id <= DEX_MAX
/** Bosses are fully grown; legendaries only turn up from rank 8. */
export function pickBoss(rank: number, rnd = Math.random) {
  const pool = DEX.filter((s) => !s.baby && !s.evos.some((e) => IN_DEX(e.to)) && (!s.legend || rank >= 8))
  return pick(pool.map((s) => [s.id, s.legend ? 0.25 : s.from ? 1 : 0.5] as const), rnd)
}

/** The first stage of a species' line: what turns up to be caught after a win. */
export function rootOf(id: number) {
  let s = sp(id)
  while (s.from && IN_DEX(s.from)) s = sp(s.from)
  return s.id
}

/** How strong a boss of this rank is; its species' bulk (HP and defence) scales the HP. */
export function bossStats(rank: number, bossSp?: number) {
  const B = T.BOSS
  const r = Math.max(0, Math.min(B.maxRank, rank))
  const st = bossSp ? bossSpecies(bossSp).stats : null
  const bulk = st ? B.bossBulkBase + ((st.hp + st.def) / 2) * B.bossBulkPer : 1
  return { hp: Math.round((B.hp + r * B.hpPerRank) * bulk), rate: 1 + r * B.ratePerRank, speed: 1 + r * B.speedPerRank }
}

export function playerStats(m: Mon, bossId: number) {
  const B = T.BOSS
  const mine = sp(m.sp).types
  const theirs = bossSpecies(bossId).types
  const mult = typeMult(mine[0], theirs)
  const resist = typeMult(theirs[0], mine) < 1
  const st = sp(m.sp).stats
  const atk = B.atkBase + Math.max(st.atk, st.spa) * B.atkPer
  const rate = (B.speBase + st.spe * B.spePer) * (m.held === 'quick-claw' ? T.HELD.claw : 1)
  const bulky = (st.hp + st.def + st.spd) / 3 >= B.bulkForHeart
  const power = atk * (1 + (T.statLevel(m.str) - 1) * B.dmgPerStrLv) * (1 + m.lv * B.dmgPerLv) * (m.held === 'power-band' ? T.HELD.power : 1) * T.rarBonus(m.rar)
  return {
    type: mine[0],
    mult,
    resist,
    atk,
    rate,
    bulky,
    power,
    dmg: B.shotDmg * power * mult,
    fireEvery: B.fireEvery / rate,
    hearts: Math.min(B.heartsMax, B.hearts + Math.floor((T.statLevel(m.sta) - 1) / B.staLvPerHeart) + (resist ? 1 : 0) + (bulky ? 1 : 0) + (m.held === 'heart-charm' ? T.HELD.hearts : 0)),
    charge: B.chargePerHit * (1 + (T.statLevel(m.mind) - 1) * B.chargePerMindLv),
    special: SPECIAL[mine[0]] ?? 'spread',
  }
}

/* ---------- rewards ---------- */
export type BossReward = { win: boolean; exp: number; coins: number; capped: boolean; str: number; bond: number; rank: number; encounter: number | null; candy: number; sec?: number; gift?: number }

/**
 * What a fight pays. `o.rank` is the boss level that was fought (the highest one open if not given),
 * `o.lv` the partner's level: a high level brings more coins and better odds on the rare candy.
 */
export function bossReward(t: Trainer, win: boolean, progress: number, bossSp: number, now = Date.now(), rnd = Math.random, o: { rank?: number; lv?: number; held?: string } = {}): BossReward {
  const B = T.BOSS
  const rank = Math.max(0, Math.min(t.boss.rank, o.rank ?? t.boss.rank))
  const lv = o.lv ?? 0
  const p = Math.max(0, Math.min(1, progress))
  if (!win) return { win, exp: Math.round(B.loseExp * p), coins: 0, capped: false, str: Math.round(B.str * p * 0.5), bond: p >= 0.25 ? 1 : 0, rank, encounter: null, candy: 0 }
  const paid = (t.boss.d === today(now) ? t.boss.n : 0) < B.paidWinsPerDay
  return {
    win,
    exp: B.winExp + rank * B.winExpPerRank,
    coins: paid ? Math.round((B.winCoins + rank * B.winCoinsPerRank) * T.levelCoins(lv, o.held)) : 0,
    capped: !paid,
    str: B.str,
    bond: B.bond,
    rank,
    encounter: !bossSpecies(bossSp).legend && rnd() < B.encounterChance ? rootOf(bossSp) : null,
    candy: bossSpecies(bossSp).legend || rnd() < T.CANDY.bossChance + rank * T.CANDY.bossChancePerRank + lv * T.LEVEL.drop ? 1 : 0,
  }
}

export function applyBoss(t: Trainer, r: BossReward, win: boolean, now = Date.now()) {
  const d = today(now)
  if (t.boss.d !== d) t.boss = { ...t.boss, d, n: 0 }
  if (r.candy) t.inv['rare-candy'] = (t.inv['rare-candy'] ?? 0) + r.candy
  if (r.sec !== undefined) t.boss.arc = Math.max(t.boss.arc ?? 0, Math.floor(r.sec))
  if (!win) return
  t.boss.n++
  t.boss.wins++
  // only a win at the highest level open opens the next one
  if (r.rank >= t.boss.rank) t.boss.rank = Math.min(T.BOSS.maxRank, t.boss.rank + 1)
  t.coins += r.coins
}

/** The fight against Arceus is always lost: it pays by the seconds the partner lasted. */
export function arceusReward(t: Trainer, sec: number): BossReward {
  const K = T.BOSS.arceus
  sec = Math.max(0, sec)
  return {
    win: false,
    exp: Math.round(Math.min(sec, K.expMaxSec) * K.expPerSec),
    coins: 0,
    capped: false,
    str: sec >= 10 ? K.str : 0,
    bond: sec >= 10 ? K.bond : 0,
    rank: t.boss.rank,
    encounter: null,
    candy: sec >= K.candySec ? 1 : 0,
    sec,
  }
}
