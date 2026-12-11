import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import * as RY from '../engine/royale'
import { typeMult } from '../engine/boss'
import * as A from '../actions'
import { line, TYPE_COLOR } from '../engine/lines'
import { beep, chime, stillUrl } from '../media'
import { Coin, Sprite } from '../components/common'

// Battle royale. The arena is a square of `size` px; the camera follows the partner. Logical view: W wide, as tall as the screen.
const W = 360
const FR = 16 // fighter hit radius
const CR = 15 // crate half size
const C = T.ROYALE

type Up = 'multi' | 'rapid' | 'power' | 'hp' | 'speed' | 'range' | 'pierce' | 'regen' | 'magnet' | 'orbit' | 'crit' | 'steal' | 'cool'
// name, what it does, how many times it stacks
const UP: Record<Up, [string, string, number]> = {
  multi: ['ยิงหลายลูก', 'ยิงเพิ่มอีก 1 ลูกต่อนัด', 4],
  rapid: ['ยิงรัว', 'ยิงถี่ขึ้น 18%', 5],
  power: ['พลังเพิ่ม', 'ดาเมจ +20%', 6],
  hp: ['ตัวถึก', 'HP สูงสุด +20% และฟื้น 40%', 6],
  speed: ['วิ่งไว', 'เดินเร็วขึ้น 10%', 3],
  range: ['ยิงไกล', 'ระยะยิง +15%', 3],
  pierce: ['ทะลุทะลวง', 'กระสุนทะลุได้อีก 1 ตัว', 2],
  regen: ['ฟื้นตัว', 'HP ฟื้นเร็วขึ้นและเริ่มฟื้นไวขึ้น', 3],
  magnet: ['แม่เหล็ก', 'ดูดของที่ตกจากไกลขึ้น', 2],
  orbit: ['ลูกพลังโคจร', 'ลูกพลังหมุนรอบตัว ชนศัตรูแล้วระเบิด +1 ลูก', 3],
  crit: ['คริติคอล', 'โอกาสดาเมจ x2 เพิ่ม 15%', 3],
  steal: ['ดูดเลือด', 'ดาเมจที่ทำได้คืนเป็น HP 4%', 3],
  cool: ['สมาธิ', 'คูลดาวน์พุ่งหลบและท่าไม้ตาย -20%', 3],
}
const UPS = Object.keys(UP) as Up[]

type F = {
  id: number
  sp: number
  lv: number
  type: string
  types: string[]
  x: number
  y: number
  vx: number
  vy: number
  hp: number
  max: number
  dmg: number
  fireEvery: number
  fire: number
  speed: number
  range: number
  kills: number
  alive: boolean
  hero: boolean
  calm: number // seconds since last hurt
  flash: number
  goal: { x: number; y: number; t: number }
  strafe: number
  face: number
  /** A rival that picks fights with other rivals; the others only shoot back. Every rival goes for the partner. */
  wild: boolean
  /** What sort of rival: plain, long-range sniper, close-range rusher, tank, or an elite with a crown. */
  kind: Kind
  /** Seconds until the rival's next skill. */
  skill: number
  /** Seconds of dash left (moves much faster). */
  dash: number
  dashX: number
  dashY: number
  /** Seconds until the partner's orbiting orbs can hit this one again. */
  orbHit: number
  /** statuses: seconds of frost (and how strong), paralysis, being stopped, confusion */
  frostT: number
  frost: number
  parT: number
  stop: number
  confT: number
}
type Kind = 'plain' | 'sniper' | 'rush' | 'tank' | 'elite'
/** Arceus, roaming the edge of the zone. It cannot be hurt. */
type Arc = { x: number; y: number; ang: number; dash: number; warn: number; next: number; face: number; dx: number; dy: number; roar: number }
type Shot = { x: number; y: number; vx: number; vy: number; dmg: number; owner: number; life: number; c: string; pierce: number; hit: number[]; type: string; big?: boolean }
type Crate = { x: number; y: number; hp: number }
type LootKind = 'heal' | 'coin' | 'xp' | 'candy' | 'shield'
type Loot = { x: number; y: number; kind: LootKind; v: number; t: number }
type Pop = { x: number; y: number; t: number; s: string; c: string }
type Zone = { cx: number; cy: number; r: number; fx: number; fy: number; fr: number; nx: number; ny: number; nr: number; stage: number; shrinking: boolean; timer: number }
type World = {
  mode: RY.RoyaleMode
  size: number
  h: number
  t: number
  fs: F[]
  hero: F
  shots: Shot[]
  crates: Crate[]
  loot: Loot[]
  pops: Pop[]
  zone: Zone
  r0: number
  xp: number
  lv: number
  ups: Record<Up, number>
  pending: number
  regen: number
  regenAfter: number
  magnet: number
  pierce: number
  multi: number
  shield: number
  hurt: number
  found: { coins: number; candy: number }
  feed: { s: string; t: number }[]
  joy: { ox: number; oy: number; x: number; y: number; id: number } | null
  keys: Set<string>
  end: number // seconds since the match was decided
  place: number
  shiny: boolean
  /** Arceus hunting along the zone's edge (none until the zone first closes in). */
  arc: Arc[]
  /** The partner's skills: seconds until dash and the special move are ready, and how long it cannot be hit. */
  cd: { dash: number; ult: number }
  cdMul: number
  safe: number
  dir: { x: number; y: number }
  crit: number
  steal: number
  orbit: number
  /** For the headless simulation: the partner plays itself. */
  auto?: boolean
  /** How many fell to Arceus, and the seconds the partner spent in its reach. */
  arcKills: number
  arcTouch: number
}

/* ---------- sprites ---------- */
const imgs = new Map<string, HTMLImageElement>()
function img(id: number, shiny = false) {
  const k = id + (shiny ? 's' : '')
  let i = imgs.get(k)
  if (!i) {
    i = new Image()
    i.src = stillUrl(id, shiny)
    imgs.set(k, i)
  }
  return i
}

/* ---------- setting up ---------- */
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const dist2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

function makeFighter(id: number, spId: number, lv: number, s: RY.FStats, x: number, y: number, hero: boolean): F {
  const types = E.sp(spId).types
  return {
    id,
    sp: spId,
    lv,
    type: types[0],
    types,
    x,
    y,
    vx: 0,
    vy: 0,
    hp: s.hp,
    max: s.hp,
    dmg: s.dmg,
    fireEvery: s.fireEvery,
    fire: rnd(0.3, 1),
    speed: s.speed,
    range: s.range,
    kills: 0,
    alive: true,
    hero,
    calm: 99,
    flash: 0,
    goal: { x, y, t: 0 },
    strafe: Math.random() < 0.5 ? 1 : -1,
    face: 1,
    wild: Math.random() < C.wildShare,
    kind: 'plain',
    skill: rnd(C.botSkill[0], C.botSkill[1]),
    dash: 0,
    dashX: 0,
    dashY: 0,
    orbHit: 0,
    frostT: 0,
    frost: 1,
    parT: 0,
    stop: 0,
    confT: 0,
  }
}

/** Makes a fresh rival one of the kinds, with its kind's numbers. */
function giveKind(f: F) {
  let r = Math.random()
  for (const [k, v] of Object.entries(C.kinds) as [Exclude<Kind, 'plain'>, number[]][]) {
    if (r < v[0]) {
      f.kind = k
      f.max *= v[1]
      f.dmg *= v[2]
      f.fireEvery *= v[3]
      f.speed *= v[4]
      f.range *= v[5]
      if (k === 'elite') f.wild = true
      break
    }
    r -= v[0]
  }
  f.max = Math.round(f.max * C.botHp)
  f.hp = f.max
  f.dmg *= C.botDmg
}

export function freshWorld(mode: RY.RoyaleMode, m: { sp: number; lv: number; shiny: boolean }, hs: RY.FStats, h: number): World {
  const M = C.modes[mode]
  const size = M.size
  const spots: { x: number; y: number }[] = []
  const spot = (gap: number) => {
    for (let i = 0; i < 40; i++) {
      const p = { x: rnd(80, size - 80), y: rnd(80, size - 80) }
      if (spots.every((q) => dist2(p, q) > gap * gap)) {
        spots.push(p)
        return p
      }
    }
    const p = { x: rnd(80, size - 80), y: rnd(80, size - 80) }
    spots.push(p)
    return p
  }
  const hp0 = spot(200)
  const hero = makeFighter(0, m.sp, m.lv, hs, hp0.x, hp0.y, true)
  const fs = [hero]
  for (let i = 1; i <= M.rivals; i++) {
    const r = RY.rival(m.lv)
    // nobody lands right next to the partner
    let p = spot(200)
    for (let k = 0; k < 20 && dist2(p, hp0) < 500 * 500; k++) {
      spots.pop()
      p = spot(200)
    }
    const f = makeFighter(i, r.sp, r.lv, RY.baseStats(r.sp, r.lv), p.x, p.y, false)
    giveKind(f)
    fs.push(f)
  }
  const crates: Crate[] = []
  for (let i = 0; i < M.crates; i++) {
    const p = spot(60)
    crates.push({ ...p, hp: C.crateHp })
  }
  const r0 = size * 0.75
  const c = size / 2
  const w: World = {
    mode,
    size,
    h,
    t: 0,
    fs,
    hero,
    shots: [],
    crates,
    loot: [],
    pops: [],
    zone: { cx: c, cy: c, r: r0, fx: c, fy: c, fr: r0, nx: c, ny: c, nr: r0, stage: 0, shrinking: false, timer: M.stages[0][0] },
    r0,
    xp: 0,
    lv: 1,
    ups: Object.fromEntries(UPS.map((u) => [u, 0])) as Record<Up, number>,
    pending: 0,
    regen: C.regen,
    regenAfter: C.regenAfter,
    magnet: 70,
    pierce: 0,
    multi: 1,
    shield: 3,
    hurt: 0,
    found: { coins: 0, candy: 0 },
    feed: [],
    joy: null,
    keys: new Set(),
    end: -1,
    place: 0,
    shiny: m.shiny,
    arc: [],
    cd: { dash: 0, ult: 3 },
    cdMul: 1,
    safe: 0,
    dir: { x: 1, y: 0 },
    crit: 0,
    steal: 0,
    orbit: 0,
    arcKills: 0,
    arcTouch: 0,
  }
  nextCircle(w)
  return w
}

/** Picks the circle the zone will shrink to next: inside the current one, and not past the arena edge. */
function nextCircle(w: World) {
  const z = w.zone
  const st = C.modes[w.mode].stages[z.stage]
  if (!st) return
  const nr = w.r0 * st[2]
  const room = Math.max(0, z.r - nr) * 0.85
  const a = Math.random() * Math.PI * 2
  const d = Math.random() * room
  const lo = Math.min(w.size / 2, nr * 0.6 + 60)
  z.nx = Math.max(lo, Math.min(w.size - lo, z.cx + Math.cos(a) * d))
  z.ny = Math.max(lo, Math.min(w.size - lo, z.cy + Math.sin(a) * d))
  z.nr = nr
}

/* ---------- rules of the match ---------- */
type Sfx = 'hit' | 'hurt' | 'kill' | 'loot' | 'lvup' | 'zone' | 'candy' | 'roar' | 'dash' | 'ult'

function stepZone(w: World, dt: number, sfx: (s: Sfx) => void) {
  const z = w.zone
  const stages = C.modes[w.mode].stages
  if (z.stage >= stages.length) return
  z.timer -= dt
  if (z.shrinking) {
    const st = stages[z.stage]
    const k = Math.max(0, Math.min(1, 1 - z.timer / st[1]))
    z.cx = z.fx + (z.nx - z.fx) * k
    z.cy = z.fy + (z.ny - z.fy) * k
    z.r = z.fr + (z.nr - z.fr) * k
    if (z.timer <= 0) {
      z.stage++
      for (const f of w.fs)
        if (f.alive && !f.hero) {
          f.max *= 1 + C.rivalPerStage
          f.hp *= 1 + C.rivalPerStage
          f.dmg *= 1 + C.rivalPerStage
        }
      z.shrinking = false
      z.timer = stages[z.stage]?.[0] ?? 0
      nextCircle(w)
    }
  } else if (z.timer <= 0) {
    z.shrinking = true
    z.fx = z.cx
    z.fy = z.cy
    z.fr = z.r
    z.timer = stages[z.stage][1]
    sfx('zone')
  }
}

const outside = (w: World, f: { x: number; y: number }) => dist2(f, { x: w.zone.cx, y: w.zone.cy }) > w.zone.r * w.zone.r

function shoot(w: World, f: F, tx: number, ty: number, spread: number, o: { n?: number; fan?: number; mult?: number; speed?: number; range?: number } = {}) {
  const a0 = Math.atan2(ty - f.y, tx - f.x) + (f.hero ? 0 : rnd(-spread, spread))
  const n = o.n ?? (f.hero ? w.multi : 1)
  const sp = C.shotSpeed * (o.speed ?? 1)
  const life = ((f.range * (o.range ?? 1)) / sp) * 1.05
  const c = TYPE_COLOR[f.type] ?? '#ffc93c'
  for (let i = 0; i < n; i++) {
    const a = a0 + (i - (n - 1) / 2) * (o.fan ?? 0.13)
    // more shots share the damage a little, so a wider fan is not simply n times stronger
    let dmg = (f.dmg * (o.mult ?? 1)) / (o.n ? 1 : 1 + 0.35 * (n - 1))
    const crit = f.hero && Math.random() < w.crit
    if (crit) dmg *= 2
    w.shots.push({ x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg, owner: f.id, life, c, pierce: f.hero ? w.pierce : 0, hit: [], type: f.type, big: crit || (o.mult ?? 1) > 1.5 })
  }
  f.face = tx > f.x ? -1 : 1
}
/** A ring of shots all around `f`. */
function nova(w: World, f: F, n: number, mult: number, pierce = 0) {
  const c = TYPE_COLOR[f.type] ?? '#ffc93c'
  const sp = C.shotSpeed * 0.9
  const life = ((f.range * 1.2) / sp) * 1.05
  const a0 = Math.random() * Math.PI
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2
    w.shots.push({ x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: f.dmg * mult, owner: f.id, life, c, pierce, hit: [], type: f.type, big: true })
  }
}

function drop(w: World, x: number, y: number, kind: LootKind, v: number) {
  w.loot.push({ x: x + rnd(-14, 14), y: y + rnd(-14, 14), kind, v, t: 0 })
}

function gainXp(w: World, n: number) {
  w.xp += n
  for (;;) {
    const need = C.xpBase + w.lv * C.xpPerLv
    if (w.xp < need) break
    w.xp -= need
    w.lv++
    w.pending++
  }
}

function kill(w: World, victim: F, by: F | undefined, sfx: (s: Sfx) => void, arceus = false) {
  victim.alive = false
  victim.hp = 0
  const name = E.sp(victim.sp).en
  if (by && by !== victim) {
    by.kills++
    if (!by.hero) {
      // a rival grows with every kill, and gets some HP back
      by.max *= 1.08
      by.dmg *= 1.08
      by.hp = Math.min(by.max, by.hp + by.max * 0.3)
    }
  }
  const who = victim.hero ? 'คุณ' : name
  w.feed.unshift({ s: by && by !== victim ? `${by.hero ? 'คุณ' : E.sp(by.sp).en} ล้ม ${who}` : arceus ? `Arceus ขยี้ ${who}` : `${who} ตกโซน`, t: 0 })
  w.feed.length = Math.min(w.feed.length, 4)
  if (victim.hero) return
  drop(w, victim.x, victim.y, 'xp', 6 + victim.kills * 2)
  if (Math.random() < 0.5) drop(w, victim.x, victim.y, 'heal', C.heal)
  if (Math.random() < 0.35) drop(w, victim.x, victim.y, 'coin', Math.round(rnd(C.coinBag[0], C.coinBag[1])))
  if (Math.random() < C.candyKill) drop(w, victim.x, victim.y, 'candy', 1)
  if (by?.hero) {
    gainXp(w, C.xpKill)
    sfx('kill')
  }
}

function hurt(w: World, f: F, dmg: number, by: F | undefined, sfx: (s: Sfx) => void) {
  if (!f.alive) return
  if (f.hero) {
    if (w.shield > 0 || w.safe > 0) return
    w.hurt = 0.25
    sfx('hurt')
  }
  f.hp -= dmg
  f.calm = 0
  f.flash = 0.1
  if (by?.hero && w.steal) by.hp = Math.min(by.max, by.hp + dmg * w.steal)
  // a rival that was just hit may dash sideways out of the line of fire
  if (!f.hero && f.dash <= 0 && Math.random() < C.botDodge) {
    const a = Math.random() * Math.PI * 2
    f.dash = 0.25
    f.dashX = Math.cos(a)
    f.dashY = Math.sin(a)
  }
  if (by?.hero) {
    sfx('hit')
    if (w.pops.length < 30) w.pops.push({ x: f.x + rnd(-8, 8), y: f.y - 22, t: 0, s: String(Math.round(dmg)), c: '#fff' })
  }
  if (f.hp <= 0) kill(w, f, by, sfx)
}

function nearestFoe(w: World, f: F, range: number) {
  let best: F | null = null
  let bd = range * range
  // a calm rival leaves other rivals alone until one of them hurts it
  const picky = !f.hero && !f.wild && f.calm > 3
  for (const o of w.fs) {
    if (!o.alive || o === f || (picky && !o.hero)) continue
    const d = dist2(f, o)
    if (d < bd) {
      bd = d
      best = o
    }
  }
  return best
}
function nearestCrate(w: World, f: F, range: number) {
  let best: Crate | null = null
  let bd = range * range
  for (const c of w.crates) {
    const d = dist2(f, c)
    if (d < bd) {
      bd = d
      best = c
    }
  }
  return best
}

/** Water and ice frost, electric paralyses, psychic and ghost confuse: the status a shot of this type may leave. */
const STATUS_OF: Record<string, 'frost' | 'ice' | 'par' | 'confuse'> = { water: 'frost', ice: 'ice', electric: 'par', psychic: 'confuse', ghost: 'confuse' }
function inflict(w: World, f: F, type: string) {
  const k = STATUS_OF[type]
  const S = C.status
  if (!k || !f.alive || Math.random() > S.chance) return
  if (f.hero && (w.shield > 0 || w.safe > 0)) return
  const t = f.hero ? S.heroTime : 1
  if (k === 'frost' || k === 'ice') {
    const [v, sec] = S[k]
    f.frost = Math.min(f.frostT > 0 ? f.frost : 1, v)
    f.frostT = sec * t
  } else if (k === 'par') {
    f.parT = S.par[1] * t
    if (Math.random() < S.parStop[0]) f.stop = Math.max(f.stop, S.parStop[1] * t)
  } else f.confT = S.confuse[1] * t
}
/** How fast a fighter moves with its statuses (never below a third). */
const pace = (f: F) => Math.max(0.33, (f.frostT > 0 ? f.frost : 1) * (f.parT > 0 ? C.status.par[0] : 1) * (f.confT > 0 ? C.status.confuse[0] : 1))

function move(w: World, f: F, dx: number, dy: number, dt: number) {
  if (f.stop > 0) {
    f.vx = 0
    f.vy = 0
    return
  }
  // confused: it cannot walk straight
  if (f.confT > 0 && f.dash <= 0) {
    const a = Math.sin(w.t * 3 + f.id) * 1.3
    ;[dx, dy] = [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]
  }
  let sp = f.speed * pace(f)
  if (f.dash > 0) {
    f.dash -= dt
    dx = f.dashX
    dy = f.dashY
    sp *= f.hero ? C.dash.speed : 3
  }
  const l = Math.hypot(dx, dy)
  if (l > 1) {
    dx /= l
    dy /= l
  }
  f.vx = dx * sp
  f.vy = dy * sp
  f.x = Math.max(FR, Math.min(w.size - FR, f.x + f.vx * dt))
  f.y = Math.max(FR, Math.min(w.size - FR, f.y + f.vy * dt))
  if (Math.abs(dx) > 0.2) f.face = dx > 0 ? -1 : 1
}

/** A rival's skill, by its kind: a fan of three, a heavy sniper shot, a dash in with a shotgun blast, or a ring of shots. */
function botSkill(w: World, f: F, foe: F, tx: number, ty: number, ux: number, uy: number) {
  if (f.kind === 'sniper') shoot(w, f, tx, ty, 0.02, { n: 1, mult: 2.5, speed: 1.8, range: 1.2 })
  else if (f.kind === 'rush') {
    f.dash = 0.3
    f.dashX = ux
    f.dashY = uy
    shoot(w, f, tx, ty, 0.05, { n: 5, fan: 0.16, mult: 0.8 })
  } else if (f.kind === 'elite') nova(w, f, 12, 0.9)
  else shoot(w, f, tx, ty, 0.06, { n: 3, fan: 0.15, mult: 0.85 })
  void foe
}

export function brain(w: World, f: F, dt: number) {
  const z = w.zone
  const toZone = { x: (z.shrinking || z.stage > 0 ? z.nx : z.cx) - f.x, y: (z.shrinking || z.stage > 0 ? z.ny : z.cy) - f.y }
  const dz = Math.hypot(f.x - z.cx, f.y - z.cy)
  const edge = dz > z.r - 60
  const foe = nearestFoe(w, f, f.range * 1.15)
  let dx = 0
  let dy = 0
  if (foe) {
    const d = Math.sqrt(dist2(f, foe))
    const ux = (foe.x - f.x) / d
    const uy = (foe.y - f.y) / d
    const want = f.range * 0.62
    const k = d > want + 30 ? 1 : d < want - 30 ? -0.8 : 0
    dx = ux * k - uy * f.strafe * 0.7
    dy = uy * k + ux * f.strafe * 0.7
    if (Math.random() < dt * 0.6) f.strafe *= -1
    // a badly hurt rival backs off
    if (f.hp < f.max * 0.25 && !foe.hero && Math.random() < 0.5) {
      dx = -ux
      dy = -uy
    }
    // rushers close in, snipers keep their distance
    if (f.kind === 'rush' && d > f.range * 0.5) {
      dx += ux * 0.6
      dy += uy * 0.6
    }
    // aim where the target will be when the shot gets there
    const lead = f.hero ? 0.12 : (d / C.shotSpeed) * 0.7
    const tx = foe.x + foe.vx * lead
    const ty = foe.y + foe.vy * lead
    f.fire -= dt
    if (f.fire <= 0 && d < f.range) {
      f.fire = f.fireEvery * rnd(0.95, 1.2)
      shoot(w, f, tx, ty, 0.09)
    }
    if (!f.hero) {
      f.skill -= dt
      // skills only once the match warms up (the first minute is for looting)
      if (f.skill <= 0 && d < f.range && w.t > C.botSkillFrom) {
        f.skill = rnd(C.botSkill[0], C.botSkill[1])
        botSkill(w, f, foe, tx, ty, ux, uy)
      }
    }
  } else {
    const cr = nearestCrate(w, f, 160)
    f.fire -= dt
    if (cr) {
      const d = Math.sqrt(dist2(f, cr))
      if (d > 90) {
        dx = (cr.x - f.x) / d
        dy = (cr.y - f.y) / d
      }
      if (f.fire <= 0 && d < f.range) {
        f.fire = f.fireEvery * 1.3
        shoot(w, f, cr.x, cr.y, 0.05)
      }
    } else {
      f.goal.t -= dt
      if (f.goal.t <= 0 || dist2(f, f.goal) < 900) {
        const a = Math.random() * Math.PI * 2
        const r = Math.random() * Math.max(40, z.r * 0.7)
        f.goal = { x: Math.max(40, Math.min(w.size - 40, z.cx + Math.cos(a) * r)), y: Math.max(40, Math.min(w.size - 40, z.cy + Math.sin(a) * r)), t: rnd(4, 9) }
      }
      const d = Math.sqrt(dist2(f, f.goal)) || 1
      dx = ((f.goal.x - f.x) / d) * 0.7
      dy = ((f.goal.y - f.y) / d) * 0.7
    }
  }
  if (edge) {
    const d = Math.hypot(toZone.x, toZone.y) || 1
    const pull = dz > z.r ? 1.4 : 0.6
    dx += (toZone.x / d) * pull
    dy += (toZone.y / d) * pull
  }
  move(w, f, dx, dy, dt)
}

/** Dash: a quick burst the way the partner is going, and no damage for a moment. */
export function useDash(w: World, sfx: (s: Sfx) => void) {
  const h = w.hero
  if (!h.alive || w.cd.dash > 0) return false
  w.cd.dash = C.dash.cd * w.cdMul
  h.dash = C.dash.time
  h.dashX = w.dir.x
  h.dashY = w.dir.y
  w.safe = C.dash.safe
  sfx('dash')
  return true
}
/** The special move: a ring of strong piercing shots all around, which also wipes out rival shots close by. */
export function useUlt(w: World, sfx: (s: Sfx) => void) {
  const h = w.hero
  if (!h.alive || w.cd.ult > 0) return false
  w.cd.ult = C.ult.cd * w.cdMul
  nova(w, h, C.ult.shots, C.ult.dmg, C.ult.pierce)
  w.shots = w.shots.filter((s) => s.owner === 0 || dist2(s, h) > 140 * 140)
  w.safe = Math.max(w.safe, 0.3)
  w.pops.push({ x: h.x, y: h.y - 40, t: 0, s: 'ท่าไม้ตาย!', c: '#ffe14d' })
  sfx('ult')
  return true
}
/** The simulation's partner: specials when foes crowd in, a dash when hurt or Arceus is close. */
function autoSkills(w: World, f: F) {
  const near = w.fs.filter((o) => o.alive && !o.hero && dist2(o, f) < f.range * f.range).length
  if (near >= 2) useUlt(w, () => {})
  const a = w.arc.find((a) => dist2(a, f) < 200 * 200)
  if (a) {
    const d = Math.sqrt(dist2(a, f)) || 1
    w.dir = { x: (f.x - a.x) / d, y: (f.y - a.y) / d }
    useDash(w, () => {})
  } else if (f.hp < f.max * 0.4 && near) useDash(w, () => {})
}

function heroStep(w: World, f: F, dt: number) {
  let dx = 0
  let dy = 0
  if (w.joy) {
    dx = (w.joy.x - w.joy.ox) / 45
    dy = (w.joy.y - w.joy.oy) / 45
  }
  const k = w.keys
  dx += (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0)
  dy += (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0)
  w.cd.dash = Math.max(0, w.cd.dash - dt)
  w.cd.ult = Math.max(0, w.cd.ult - dt)
  if (w.safe > 0) w.safe -= dt
  if (Math.hypot(dx, dy) > 0.2) {
    const l = Math.hypot(dx, dy)
    w.dir = { x: dx / l, y: dy / l }
  }
  if (w.auto) {
    autoSkills(w, f)
    brain(w, f, dt)
  } else move(w, f, dx, dy, dt)
  f.fire -= dt
  if (!w.auto && f.fire <= 0) {
    const foe = nearestFoe(w, f, f.range)
    const cr = foe ? null : nearestCrate(w, f, f.range * 0.75)
    const t = foe ?? cr
    if (t) {
      f.fire = f.fireEvery
      const lead = foe ? 0.12 : 0
      shoot(w, f, t.x + (foe?.vx ?? 0) * lead, t.y + (foe?.vy ?? 0) * lead, 0)
    }
  }
  // regeneration after a while without a hit
  f.calm += dt
  if (f.calm > w.regenAfter && f.hp < f.max) f.hp = Math.min(f.max, f.hp + f.max * w.regen * dt)
}

export function step(w: World, dt: number, sfx: (s: Sfx) => void): 'play' | 'over' {
  w.t += dt
  if (w.shield > 0) w.shield -= dt
  if (w.hurt > 0) w.hurt -= dt
  stepZone(w, dt, sfx)
  const hero = w.hero
  if (hero.alive) heroStep(w, hero, dt)
  for (const f of w.fs) {
    if (!f.alive) continue
    if (f.flash > 0) f.flash -= dt
    if (f.orbHit > 0) f.orbHit -= dt
    if (f.frostT > 0) f.frostT -= dt
    if (f.parT > 0) f.parT -= dt
    if (f.confT > 0) f.confT -= dt
    // stopped by paralysis: no moving and no shooting
    if (f.stop > 0) {
      f.stop -= dt
      f.fire += dt
    }
    if (!f.hero) {
      f.calm += dt
      if (f.calm > 5 && f.hp < f.max) f.hp = Math.min(f.max, f.hp + f.max * 0.015 * dt)
      brain(w, f, dt)
    }
  }
  // fighters push each other apart
  for (let i = 0; i < w.fs.length; i++) {
    const a = w.fs[i]
    if (!a.alive) continue
    for (let j = i + 1; j < w.fs.length; j++) {
      const b = w.fs[j]
      if (!b.alive) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d2 = dx * dx + dy * dy
      if (d2 < (FR * 2) ** 2 && d2 > 0.01) {
        const d = Math.sqrt(d2)
        const p = (FR * 2 - d) / 2
        a.x -= (dx / d) * p
        a.y -= (dy / d) * p
        b.x += (dx / d) * p
        b.y += (dy / d) * p
      }
    }
  }
  stepArceus(w, dt, sfx)
  if (hero.alive && w.orbit) stepOrbit(w, sfx)
  // the zone burns whoever is outside it
  const dps = C.zoneDps[Math.min(w.zone.stage, C.zoneDps.length - 1)]
  for (const f of w.fs) {
    if (!f.alive || !outside(w, f)) continue
    f.hp -= f.max * dps * dt
    f.calm = 0
    if (f.hero && Math.random() < dt * 3) w.hurt = 0.15
    if (f.hp <= 0) kill(w, f, undefined, sfx)
  }
  // shots
  const byId = (id: number) => w.fs[id]
  for (const s of w.shots) {
    s.x += s.vx * dt
    s.y += s.vy * dt
    s.life -= dt
    if (s.life <= 0) continue
    for (const c of w.crates) {
      if (c.hp > 0 && Math.abs(s.x - c.x) < CR && Math.abs(s.y - c.y) < CR) {
        c.hp -= s.dmg
        s.life = 0
        if (c.hp <= 0) {
          const r = Math.random()
          const kind: LootKind = r < C.candyCrate ? 'candy' : r < 0.1 ? 'shield' : r < 0.45 ? 'heal' : r < 0.75 ? 'coin' : 'xp'
          drop(w, c.x, c.y, kind, kind === 'coin' ? Math.round(rnd(C.coinBag[0], C.coinBag[1])) : kind === 'heal' ? C.heal : kind === 'xp' ? 6 : 1)
          if (byId(s.owner)?.hero) gainXp(w, C.xpCrate)
        }
        break
      }
    }
    if (s.life <= 0) continue
    for (const f of w.fs) {
      if (!f.alive || f.id === s.owner || s.hit.includes(f.id)) continue
      if ((s.x - f.x) ** 2 + (s.y - f.y) ** 2 < FR * FR) {
        const by = byId(s.owner)
        const m = typeMult(s.type, f.types)
        hurt(w, f, s.dmg * (1 + (m - 1) * 0.5) * (!f.hero && by && !by.hero ? C.rivalVsRival : 1), by, sfx)
        inflict(w, f, s.type)
        s.hit.push(f.id)
        if (s.pierce-- <= 0) {
          s.life = 0
          break
        }
      }
    }
  }
  w.shots = w.shots.filter((s) => s.life > 0)
  w.crates = w.crates.filter((c) => c.hp > 0)
  // loot: pulled in near the partner, picked up on touch
  for (const l of w.loot) {
    l.t += dt
    if (!hero.alive) continue
    const d = Math.sqrt(dist2(l, hero))
    if (d < w.magnet) {
      l.x += ((hero.x - l.x) / d) * 300 * dt
      l.y += ((hero.y - l.y) / d) * 300 * dt
    }
    if (d < FR + 10) {
      l.t = -1
      if (l.kind === 'heal') hero.hp = Math.min(hero.max, hero.hp + hero.max * l.v)
      else if (l.kind === 'coin') w.found.coins += l.v
      else if (l.kind === 'xp') gainXp(w, l.v)
      else if (l.kind === 'candy') w.found.candy += l.v
      else w.shield = Math.max(w.shield, 4)
      const label = { heal: '+HP', coin: `+${l.v} เหรียญ`, xp: '+EXP', candy: 'แรร์แคนดี้!', shield: 'โล่ 4 วิ' }[l.kind]
      w.pops.push({ x: hero.x, y: hero.y - 30, t: 0, s: label, c: l.kind === 'candy' ? '#ff7ad9' : l.kind === 'coin' ? '#ffc93c' : '#9ff' })
      sfx(l.kind === 'candy' ? 'candy' : 'loot')
    }
  }
  w.loot = w.loot.filter((l) => l.t >= 0 && l.t < 60)
  for (const p of w.pops) p.t += dt
  w.pops = w.pops.filter((p) => p.t < 0.8)
  for (const f of w.feed) f.t += dt
  w.feed = w.feed.filter((f) => f.t < 6)
  // the end
  const alive = w.fs.reduce((n, f) => n + (f.alive ? 1 : 0), 0)
  if (w.end < 0 && (!hero.alive || alive <= 1)) {
    w.place = hero.alive ? 1 : alive + 1
    w.end = 0
  }
  if (w.end >= 0) {
    w.end += dt
    if (w.end > 1.6) return 'over'
  }
  return 'play'
}

const ORB_R = 52
const orbPos = (w: World, i: number) => {
  const a = w.t * 3 + (i / w.orbit) * Math.PI * 2
  return { x: w.hero.x + Math.cos(a) * ORB_R, y: w.hero.y + Math.sin(a) * ORB_R }
}
function stepOrbit(w: World, sfx: (s: Sfx) => void) {
  for (let i = 0; i < w.orbit; i++) {
    const o = orbPos(w, i)
    for (const f of w.fs) {
      if (!f.alive || f.hero || f.orbHit > 0 || dist2(o, f) > (FR + 9) ** 2) continue
      f.orbHit = 0.5
      hurt(w, f, w.hero.dmg * 0.7, w.hero, sfx)
    }
  }
}

/** Arceus: comes when the zone first closes in, then hunts along its edge. It never goes deep inside the zone, so the middle is safe. */
function stepArceus(w: World, dt: number, sfx: (s: Sfx) => void) {
  const K = C.arceus
  const z = w.zone
  // the track it laps: the edge of the zone, or a ring just inside the arena walls while the zone is bigger than that
  const tr = Math.max(80, Math.min(z.r, Math.min(z.cx, z.cy, w.size - z.cx, w.size - z.cy) - 60))
  if (!w.arc.length) {
    if (w.t < K.startSec) return
    const n = K.count[w.mode]
    for (let i = 0; i < n; i++) {
      // it lands on the track, on the far side from the partner
      const ang = Math.atan2(w.hero.y - z.cy, w.hero.x - z.cx) + Math.PI + (i * Math.PI * 2) / Math.max(2, n) + rnd(-0.4, 0.4)
      w.arc.push({ x: z.cx + Math.cos(ang) * tr, y: z.cy + Math.sin(ang) * tr, ang, dash: 0, warn: 0, next: rnd(K.dashEvery[0], K.dashEvery[1]), face: 1, dx: 0, dy: 0, roar: 1.5 })
    }
    w.feed.unshift({ s: '⚠ Arceus วิ่งวนไล่ล่ารอบวงนอก! อย่าเข้าใกล้ขอบ', t: 0 })
    sfx('roar')
  }
  const lo = Math.max(tr * 0.5, tr - K.inside)
  const hi = tr + K.outside
  for (const a of w.arc) {
    if (a.roar > 0) a.roar -= dt
    // the prey: whoever is nearest and close to the edge (the partner smells a little stronger)
    let prey: F | null = null
    let best = K.sense * K.sense
    for (const f of w.fs) {
      if (!f.alive) continue
      const r = Math.hypot(f.x - z.cx, f.y - z.cy)
      if (r < lo - 60) continue
      const d = dist2(a, f) * (f.hero ? 0.6 : 1)
      if (d < best) {
        best = d
        prey = f
      }
    }
    let tx: number
    let ty: number
    if (prey) {
      tx = prey.x
      ty = prey.y
    } else {
      // no prey: run laps round the track, aiming a little ahead
      tx = z.cx + Math.cos(a.ang + K.lead) * tr
      ty = z.cy + Math.sin(a.ang + K.lead) * tr
    }
    // the charge: a warning first, then a fast run the way it was looking
    if (a.dash > 0) a.dash -= dt
    else if (a.warn > 0) {
      a.warn -= dt
      if (a.warn <= 0) {
        a.dash = K.dashTime
        const d = Math.hypot(tx - a.x, ty - a.y) || 1
        a.dx = (tx - a.x) / d
        a.dy = (ty - a.y) / d
        sfx('roar')
      }
    } else if (prey) {
      a.next -= dt
      if (a.next <= 0 && best < 320 * 320) {
        a.next = rnd(K.dashEvery[0], K.dashEvery[1])
        a.warn = K.warn
      }
    }
    let vx: number
    let vy: number
    if (a.dash > 0) {
      vx = a.dx * K.dashSpeed
      vy = a.dy * K.dashSpeed
    } else {
      const d = Math.hypot(tx - a.x, ty - a.y)
      const sp = a.warn > 0 ? K.speed * 0.25 : K.speed
      vx = d > 4 ? ((tx - a.x) / d) * sp : 0
      vy = d > 4 ? ((ty - a.y) / d) * sp : 0
    }
    a.x += vx * dt
    a.y += vy * dt
    if (Math.abs(vx) > 5) a.face = vx > 0 ? -1 : 1
    // held to the band around the edge, and inside the arena
    const r = Math.hypot(a.x - z.cx, a.y - z.cy) || 1
    const rr = Math.max(lo, Math.min(hi, r))
    a.x = z.cx + ((a.x - z.cx) / r) * rr
    a.y = z.cy + ((a.y - z.cy) / r) * rr
    a.x = Math.max(30, Math.min(w.size - 30, a.x))
    a.y = Math.max(30, Math.min(w.size - 30, a.y))
    a.ang = Math.atan2(a.y - z.cy, a.x - z.cx)
    // whoever touches it gets trampled and thrown back
    for (const f of w.fs) {
      if (!f.alive) continue
      const d2 = dist2(a, f)
      if (d2 > K.touch * K.touch) continue
      const d = Math.sqrt(d2) || 1
      f.x = Math.max(FR, Math.min(w.size - FR, f.x + ((f.x - a.x) / d) * K.knock * dt))
      f.y = Math.max(FR, Math.min(w.size - FR, f.y + ((f.y - a.y) / d) * K.knock * dt))
      if (f.hero && (w.safe > 0 || w.shield > 0)) continue
      f.hp -= f.max * K.dps * dt
      f.calm = 0
      f.flash = 0.1
      if (f.hero) {
        w.hurt = 0.25
        w.arcTouch += dt
        sfx('hurt')
      }
      if (f.hp <= 0) {
        w.arcKills++
        kill(w, f, undefined, sfx, true)
      }
    }
  }
}

export function applyUp(w: World, u: Up) {
  const h = w.hero
  w.ups[u]++
  if (u === 'multi') w.multi++
  else if (u === 'rapid') h.fireEvery *= 0.82
  else if (u === 'power') h.dmg *= 1.2
  else if (u === 'hp') {
    h.max *= 1.2
    h.hp = Math.min(h.max, h.hp + h.max * 0.4)
  } else if (u === 'speed') h.speed *= 1.1
  else if (u === 'range') h.range *= 1.15
  else if (u === 'pierce') w.pierce++
  else if (u === 'regen') {
    w.regen += 0.025
    w.regenAfter = Math.max(1.5, w.regenAfter - 1)
  } else if (u === 'magnet') w.magnet *= 1.6
  else if (u === 'orbit') w.orbit++
  else if (u === 'crit') w.crit += 0.15
  else if (u === 'steal') w.steal += 0.04
  else w.cdMul *= 0.8
}
export function rollUps(w: World): Up[] {
  const open = UPS.filter((u) => w.ups[u] < UP[u][2])
  for (let i = open.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[open[i], open[j]] = [open[j], open[i]]
  }
  return open.slice(0, 3)
}

/* ---------- drawing ---------- */
/** Ice crystals for frost, crackling sparks for paralysis, stars over the head for confusion. */
function drawStatus(ctx: CanvasRenderingContext2D, w: World, f: F, font: string) {
  if (f.frostT > 0) {
    ctx.fillStyle = '#dff8ff'
    for (let i = 0; i < 4; i++) {
      const a = w.t * 1.5 + (i * Math.PI) / 2
      ctx.save()
      ctx.translate(f.x + Math.cos(a) * 20, f.y - 6 + Math.sin(a) * 14)
      ctx.rotate(a)
      ctx.beginPath()
      ctx.moveTo(0, -4)
      ctx.lineTo(2.5, 0)
      ctx.lineTo(0, 4)
      ctx.lineTo(-2.5, 0)
      ctx.fill()
      ctx.restore()
    }
  }
  if (f.parT > 0 || f.stop > 0) {
    ctx.strokeStyle = '#ffe14d'
    ctx.lineWidth = 1.8
    for (let i = 0; i < (f.stop > 0 ? 4 : 2); i++) {
      const a = Math.random() * Math.PI * 2
      const x0 = f.x + Math.cos(a) * 16
      const y0 = f.y - 6 + Math.sin(a) * 16
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x0 + 4, y0 + 3)
      ctx.lineTo(x0 + 1, y0 + 6)
      ctx.lineTo(x0 + 6, y0 + 9)
      ctx.stroke()
    }
  }
  if (f.confT > 0) {
    ctx.font = `700 10px ${font}`
    ctx.textAlign = 'center'
    for (let i = 0; i < 3; i++) {
      const a = w.t * 5 + (i * Math.PI * 2) / 3
      ctx.fillStyle = i === 0 ? '#ffe14d' : '#d7a8ff'
      ctx.fillText('★', f.x + Math.cos(a) * 12, f.y - 44 + Math.sin(a) * 4)
    }
  }
}
const KIND_MARK: Record<Kind, string> = { plain: '', sniper: '🎯', rush: '⚡', tank: '🛡', elite: '👑' }
// the skill buttons, in the field's own units from the bottom right
const BTN = { ult: { dx: 46, dy: 92, r: 30 }, dash: { dx: 112, dy: 74, r: 24 } }
const btnAt = (w: World, b: { dx: number; dy: number }) => ({ x: W - b.dx, y: w.h - b.dy })
function drawArceus(ctx: CanvasRenderingContext2D, w: World, a: Arc, font: string) {
  const im = img(493)
  const s = 150
  ctx.fillStyle = 'rgba(0,0,0,.28)'
  ctx.beginPath()
  ctx.ellipse(a.x, a.y + 34, 50, 14, 0, 0, Math.PI * 2)
  ctx.fill()
  // its reach
  ctx.strokeStyle = a.warn > 0 || a.dash > 0 ? 'rgba(255,60,60,.8)' : 'rgba(255,215,90,.55)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(a.x, a.y, C.arceus.touch, 0, Math.PI * 2)
  ctx.stroke()
  ctx.save()
  ctx.translate(a.x, a.y - 20 + Math.sin(w.t * 4) * 3)
  ctx.scale(a.face, 1)
  ctx.shadowColor = a.dash > 0 ? '#ff4040' : '#ffd23f'
  ctx.shadowBlur = 28
  if (im.complete && im.naturalWidth) ctx.drawImage(im, -s / 2, -s / 2, s, s)
  else {
    ctx.fillStyle = '#f4f0d8'
    ctx.beginPath()
    ctx.arc(0, 0, 40, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  ctx.textAlign = 'center'
  ctx.font = `800 12px ${font}`
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(0,0,0,.6)'
  ctx.fillStyle = '#ffd23f'
  ctx.strokeText('ARCEUS', a.x, a.y - 82)
  ctx.fillText('ARCEUS', a.x, a.y - 82)
  if (a.warn > 0) {
    ctx.font = `900 30px ${font}`
    ctx.fillStyle = '#ff4040'
    ctx.strokeText('!', a.x, a.y - 96)
    ctx.fillText('!', a.x, a.y - 96)
  }
}
function drawButtons(ctx: CanvasRenderingContext2D, w: World, font: string) {
  const items: [keyof typeof BTN, string, number, number][] = [
    ['dash', 'พุ่ง', w.cd.dash, C.dash.cd * w.cdMul],
    ['ult', 'ท่าไม้ตาย', w.cd.ult, C.ult.cd * w.cdMul],
  ]
  for (const [k, label, left, full] of items) {
    const b = BTN[k]
    const p = btnAt(w, b)
    ctx.fillStyle = left > 0 ? 'rgba(0,0,0,.45)' : k === 'ult' ? 'rgba(255,200,40,.85)' : 'rgba(120,200,255,.85)'
    ctx.beginPath()
    ctx.arc(p.x, p.y, b.r, 0, Math.PI * 2)
    ctx.fill()
    if (left > 0) {
      ctx.fillStyle = 'rgba(255,255,255,.35)'
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.arc(p.x, p.y, b.r, -Math.PI / 2, -Math.PI / 2 + (1 - left / full) * Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(p.x, p.y, b.r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.font = `700 ${k === 'ult' ? 10 : 11}px ${font}`
    ctx.fillText(left > 0 ? String(Math.ceil(left)) : label, p.x, p.y + 4)
  }
}
const FONT = () => getComputedStyle(document.body).fontFamily || 'sans-serif'

function draw(ctx: CanvasRenderingContext2D, w: World, font: string) {
  const h = w.h
  const hero = w.hero
  const camX = Math.max(-40, Math.min(w.size - W + 40, hero.x - W / 2))
  const camY = Math.max(-40, Math.min(w.size - h + 40, hero.y - h / 2))
  ctx.save()
  ctx.fillStyle = '#3d5a3a'
  ctx.fillRect(0, 0, W, h)
  ctx.translate(-camX, -camY)
  // ground and grid
  ctx.fillStyle = '#86bf6e'
  ctx.fillRect(0, 0, w.size, w.size)
  ctx.strokeStyle = 'rgba(0,0,0,.07)'
  ctx.lineWidth = 1
  ctx.beginPath()
  const g = 120
  for (let x = Math.floor(camX / g) * g; x < camX + W; x += g) {
    ctx.moveTo(x, camY)
    ctx.lineTo(x, camY + h)
  }
  for (let y = Math.floor(camY / g) * g; y < camY + h; y += g) {
    ctx.moveTo(camX, y)
    ctx.lineTo(camX + W, y)
  }
  ctx.stroke()
  const seen = (o: { x: number; y: number }, pad = 40) => o.x > camX - pad && o.x < camX + W + pad && o.y > camY - pad && o.y < camY + h + pad
  // crates
  for (const c of w.crates) {
    if (!seen(c)) continue
    ctx.fillStyle = '#b07a3c'
    ctx.fillRect(c.x - CR, c.y - CR, CR * 2, CR * 2)
    ctx.strokeStyle = '#6e4519'
    ctx.lineWidth = 2
    ctx.strokeRect(c.x - CR, c.y - CR, CR * 2, CR * 2)
    ctx.beginPath()
    ctx.moveTo(c.x - CR, c.y - CR)
    ctx.lineTo(c.x + CR, c.y + CR)
    ctx.moveTo(c.x + CR, c.y - CR)
    ctx.lineTo(c.x - CR, c.y + CR)
    ctx.stroke()
  }
  // loot
  for (const l of w.loot) {
    if (!seen(l)) continue
    const bob = Math.sin((w.t + l.x) * 5) * 2
    const col = { heal: '#5bd16b', coin: '#ffc93c', xp: '#59c7ff', candy: '#ff7ad9', shield: '#c8d3ff' }[l.kind]
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.arc(l.x, l.y + bob, l.kind === 'candy' ? 8 : 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,.35)'
    ctx.lineWidth = 1.5
    ctx.stroke()
    if (l.kind === 'heal') {
      ctx.fillStyle = '#fff'
      ctx.fillRect(l.x - 1.5, l.y + bob - 4, 3, 8)
      ctx.fillRect(l.x - 4, l.y + bob - 1.5, 8, 3)
    }
  }
  // fighters
  for (const f of w.fs) {
    if (!f.alive || !seen(f, 60)) continue
    ctx.fillStyle = 'rgba(0,0,0,.18)'
    ctx.beginPath()
    ctx.ellipse(f.x, f.y + 14, 14, 5, 0, 0, Math.PI * 2)
    ctx.fill()
    if (f.hero) {
      ctx.strokeStyle = w.shield > 0 ? '#c8d3ff' : '#ffe14d'
      ctx.lineWidth = w.shield > 0 ? 4 : 2.5
      ctx.beginPath()
      ctx.arc(f.x, f.y, FR + 6, 0, Math.PI * 2)
      ctx.stroke()
    }
    const im = img(f.sp, f.hero && w.shiny)
    const s = f.hero ? 64 : 56
    ctx.save()
    ctx.translate(f.x, f.y - 6)
    ctx.scale(f.face, 1)
    if (f.flash > 0) ctx.filter = 'brightness(2.2)'
    else if (f.frostT > 0) ctx.filter = 'hue-rotate(160deg) saturate(.7) brightness(1.15)'
    if (im.complete && im.naturalWidth) ctx.drawImage(im, -s / 2, -s / 2, s, s)
    else {
      ctx.fillStyle = TYPE_COLOR[f.type] ?? '#ccc'
      ctx.beginPath()
      ctx.arc(0, 0, FR, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
    drawStatus(ctx, w, f, font)
    // HP bar
    const bw = 34
    ctx.fillStyle = 'rgba(0,0,0,.45)'
    ctx.fillRect(f.x - bw / 2, f.y - 32, bw, 5)
    ctx.fillStyle = f.hero ? '#4ee06a' : f.hp / f.max < 0.3 ? '#ff5b5b' : '#ffb347'
    ctx.fillRect(f.x - bw / 2, f.y - 32, bw * Math.max(0, f.hp / f.max), 5)
    if (!f.hero) {
      ctx.fillStyle = f.kind === 'elite' ? '#ffd23f' : '#fff'
      ctx.font = `600 9px ${font}`
      ctx.textAlign = 'center'
      ctx.fillText(`${KIND_MARK[f.kind]}Lv${f.lv}${f.kills ? ' ★' + f.kills : ''}`, f.x, f.y - 35)
    }
  }
  // orbiting orbs
  if (hero.alive)
    for (let i = 0; i < w.orbit; i++) {
      const o = orbPos(w, i)
      ctx.fillStyle = TYPE_COLOR[hero.type] ?? '#ffe14d'
      ctx.beginPath()
      ctx.arc(o.x, o.y, 8, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2
      ctx.stroke()
    }
  // shots: ice shards for water and ice, little bolts for electric, rippling rings for psychic and ghost, orbs for the rest
  for (const s of w.shots) {
    if (!seen(s, 10)) continue
    const k = STATUS_OF[s.type]
    const r = s.big ? 7 : s.owner === 0 ? 4.5 : 4
    if (k === 'frost' || k === 'ice') {
      ctx.save()
      ctx.translate(s.x, s.y)
      ctx.rotate(Math.atan2(s.vy, s.vx))
      ctx.fillStyle = '#c8f4ff'
      ctx.strokeStyle = s.owner === 0 ? '#fff' : '#4fb8e8'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(r * 1.8, 0)
      ctx.lineTo(0, -r * 0.8)
      ctx.lineTo(-r * 1.4, 0)
      ctx.lineTo(0, r * 0.8)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    } else if (k === 'par') {
      const l = Math.hypot(s.vx, s.vy) || 1
      const ux = s.vx / l
      const uy = s.vy / l
      ctx.strokeStyle = '#ffe14d'
      ctx.lineWidth = s.big ? 3 : 2
      ctx.beginPath()
      ctx.moveTo(s.x - ux * 12, s.y - uy * 12)
      ctx.lineTo(s.x - ux * 6 - uy * 4, s.y - uy * 6 + ux * 4)
      ctx.lineTo(s.x - ux * 2 + uy * 4, s.y - uy * 2 - ux * 4)
      ctx.lineTo(s.x + ux * 4, s.y + uy * 4)
      ctx.stroke()
    } else if (k === 'confuse') {
      ctx.strokeStyle = s.type === 'ghost' ? '#9b6bff' : '#ff6bd5'
      ctx.lineWidth = 2
      for (let i = 0; i < 2; i++) {
        ctx.beginPath()
        ctx.arc(s.x, s.y, r * 0.6 + i * 3 + Math.sin(w.t * 20) * 1.2, 0, Math.PI * 2)
        ctx.stroke()
      }
    } else {
      ctx.fillStyle = s.c
      ctx.beginPath()
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2)
      ctx.fill()
      if (s.owner === 0) {
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 1.5
        ctx.stroke()
      }
    }
  }
  // the zone: dark outside the circle, the next circle as a white line
  const z = w.zone
  ctx.fillStyle = 'rgba(88, 30, 150, .38)'
  ctx.beginPath()
  ctx.rect(camX - 50, camY - 50, W + 100, h + 100)
  ctx.arc(z.cx, z.cy, Math.max(0.1, z.r), 0, Math.PI * 2, true)
  ctx.fill('evenodd')
  ctx.strokeStyle = '#c58bff'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(z.cx, z.cy, Math.max(0.1, z.r), 0, Math.PI * 2)
  ctx.stroke()
  if (z.nr < z.r - 1) {
    ctx.setLineDash([10, 8])
    ctx.strokeStyle = 'rgba(255,255,255,.85)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(z.nx, z.ny, Math.max(0.1, z.nr), 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
  }
  for (const a of w.arc) if (seen(a, 120)) drawArceus(ctx, w, a, font)
  // floating numbers
  ctx.textAlign = 'center'
  for (const p of w.pops) {
    ctx.globalAlpha = 1 - p.t / 0.8
    ctx.fillStyle = p.c
    ctx.font = `700 12px ${font}`
    ctx.strokeStyle = 'rgba(0,0,0,.6)'
    ctx.lineWidth = 3
    ctx.strokeText(p.s, p.x, p.y - p.t * 30)
    ctx.fillText(p.s, p.x, p.y - p.t * 30)
  }
  ctx.globalAlpha = 1
  ctx.restore()

  // pointer to the safe zone when it is off screen
  if (hero.alive && outside(w, hero)) {
    const a = Math.atan2(z.cy - hero.y, z.cx - hero.x)
    const px = W / 2 + Math.cos(a) * 70 + (hero.x - camX - W / 2)
    const py = h / 2 + Math.sin(a) * 70 + (hero.y - camY - h / 2)
    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(a)
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.moveTo(12, 0)
    ctx.lineTo(-6, -8)
    ctx.lineTo(-6, 8)
    ctx.fill()
    ctx.restore()
  }
  // Arceus close but off screen: a red arrow at the edge
  for (const a of w.arc) {
    const sx = a.x - camX
    const sy = a.y - camY
    if (sx > 0 && sx < W && sy > 0 && sy < h) continue
    if (dist2(a, hero) > 700 * 700) continue
    const px = Math.max(18, Math.min(W - 18, sx))
    const py = Math.max(60, Math.min(h - 110, sy))
    const ang = Math.atan2(sy - py, sx - px)
    ctx.save()
    ctx.translate(px, py)
    ctx.fillStyle = 'rgba(255,50,50,.9)'
    ctx.beginPath()
    ctx.arc(0, 0, 13, 0, Math.PI * 2)
    ctx.fill()
    ctx.rotate(ang)
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.moveTo(11, 0)
    ctx.lineTo(2, -6)
    ctx.lineTo(2, 6)
    ctx.fill()
    ctx.restore()
  }
  if (w.safe > 0 && hero.alive) {
    ctx.fillStyle = 'rgba(160,220,255,.12)'
    ctx.fillRect(0, 0, W, h)
  }
  if (w.hurt > 0) {
    ctx.fillStyle = `rgba(255,0,0,${Math.min(0.15, w.hurt * 0.6)})`
    ctx.fillRect(0, 0, W, h)
  }

  // HUD
  const alive = w.fs.reduce((n, f) => n + (f.alive ? 1 : 0), 0)
  ctx.textAlign = 'left'
  ctx.font = `700 15px ${font}`
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(0,0,0,.55)'
  ctx.fillStyle = '#fff'
  const txt = (s: string, x: number, y: number) => {
    ctx.strokeText(s, x, y)
    ctx.fillText(s, x, y)
  }
  txt(`เหลือ ${alive} · ล้ม ${hero.kills}`, 8, 20)
  ctx.font = `500 12px ${font}`
  const stages = C.modes[w.mode].stages
  txt(z.stage >= stages.length ? 'โซนปิดสนิทแล้ว!' : z.shrinking ? `โซนกำลังหด! (${Math.ceil(z.timer)} วิ)` : `โซนหดใน ${Math.ceil(z.timer)} วิ`, 8, 37)
  ctx.font = `400 11px ${font}`
  w.feed.forEach((f, i) => {
    ctx.globalAlpha = Math.min(1, (6 - f.t) / 1.5)
    txt(f.s, 8, 54 + i * 14)
  })
  ctx.globalAlpha = 1
  // minimap
  const mm = 74
  const mx = W - mm - 8
  const my = 8
  const k = mm / w.size
  ctx.fillStyle = 'rgba(30,60,30,.75)'
  ctx.fillRect(mx, my, mm, mm)
  ctx.save()
  ctx.beginPath()
  ctx.rect(mx, my, mm, mm)
  ctx.clip()
  ctx.strokeStyle = '#c58bff'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(mx + z.cx * k, my + z.cy * k, z.r * k, 0, Math.PI * 2)
  ctx.stroke()
  if (z.nr < z.r - 1) {
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(mx + z.nx * k, my + z.ny * k, z.nr * k, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
  ctx.fillStyle = '#ffe14d'
  ctx.beginPath()
  ctx.arc(mx + hero.x * k, my + hero.y * k, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ff3030'
  for (const a of w.arc) {
    ctx.beginPath()
    ctx.arc(mx + a.x * k, my + a.y * k, 4, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1
  ctx.strokeRect(mx, my, mm, mm)
  // HP and in-match level at the bottom
  const bw = W - 24
  ctx.fillStyle = 'rgba(0,0,0,.5)'
  ctx.fillRect(12, h - 30, bw, 10)
  ctx.fillStyle = hero.hp / hero.max < 0.3 ? '#ff5b5b' : '#4ee06a'
  ctx.fillRect(12, h - 30, bw * Math.max(0, hero.hp / hero.max), 10)
  ctx.fillStyle = 'rgba(0,0,0,.5)'
  ctx.fillRect(12, h - 16, bw, 6)
  ctx.fillStyle = '#59c7ff'
  ctx.fillRect(12, h - 16, bw * Math.min(1, w.xp / (C.xpBase + w.lv * C.xpPerLv)), 6)
  ctx.font = `600 11px ${font}`
  ctx.fillStyle = '#fff'
  const st = [hero.frostT > 0 && '❄แช่แข็ง', (hero.parT > 0 || hero.stop > 0) && '⚡อัมพาต', hero.confT > 0 && '💫สับสน'].filter(Boolean).join(' ')
  if (st) txt(st, 14, h - 50)
  txt(`HP ${Math.max(0, Math.ceil(hero.hp))}/${Math.round(hero.max)} · เลเวลในเกม ${w.lv}${w.found.coins ? ` · เก็บ ${w.found.coins} เหรียญ` : ''}${w.found.candy ? ` · แคนดี้ ${w.found.candy}` : ''}`, 14, h - 35)
  if (hero.alive) drawButtons(ctx, w, font)
  // the stick
  if (w.joy) {
    ctx.strokeStyle = 'rgba(255,255,255,.6)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(w.joy.ox, w.joy.oy, 45, 0, Math.PI * 2)
    ctx.stroke()
    const dx = w.joy.x - w.joy.ox
    const dy = w.joy.y - w.joy.oy
    const l = Math.min(45, Math.hypot(dx, dy))
    const a = Math.atan2(dy, dx)
    ctx.fillStyle = 'rgba(255,255,255,.55)'
    ctx.beginPath()
    ctx.arc(w.joy.ox + Math.cos(a) * l, w.joy.oy + Math.sin(a) * l, 18, 0, Math.PI * 2)
    ctx.fill()
  }
}

/* ---------- the screen ---------- */
type Phase = 'ready' | 'play' | 'over'

export default function Royale({ open, onClose }: { open: boolean; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const [phase, setPhase] = useState<Phase>('ready')
  const [mode, setMode] = useState<RY.RoyaleMode>('normal')
  const [reward, setReward] = useState<RY.RoyaleReward | null>(null)
  const [note, setNote] = useState('')
  const [choices, setChoices] = useState<Up[] | null>(null)
  const [field, setField] = useState({ s: 1, h: 600 })
  const canvas = useRef<HTMLCanvasElement>(null)
  const fieldEl = useRef<HTMLDivElement>(null)
  const world = useRef<World | null>(null)
  const quit = useRef(false)
  const paused = useRef(false)
  const hs = useMemo(() => RY.heroStats(m), [m])
  const scale = field.s

  useEffect(() => {
    if (!open) return
    setPhase('ready')
    setReward(null)
    setNote('')
    setChoices(null)
  }, [open])

  // the field takes the whole screen below the top bar
  useEffect(() => {
    if (!open || phase !== 'play') return
    const fit = () => {
      const s = Math.min(document.documentElement.clientWidth, 560) / W
      const h = Math.round(Math.max(420, (window.innerHeight - 70) / s))
      if (world.current) world.current.h = h
      setField({ s, h })
      const cv = canvas.current
      if (!cv) return
      const dpr = Math.min(2.5, window.devicePixelRatio || 1)
      cv.width = Math.round(W * s * dpr)
      cv.height = Math.round(h * s * dpr)
      cv.getContext('2d')!.setTransform(s * dpr, 0, 0, s * dpr, 0, 0)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open, phase])

  const sfx = useMemo(() => {
    let hitAt = 0
    return (s: Sfx) => {
      const now = performance.now()
      if (s === 'hit') {
        if (now - hitAt < 90) return
        hitAt = now
        beep(900 + Math.random() * 200, 0.03, 'square', 0.012)
      } else if (s === 'hurt') {
        if (now - hitAt < 120) return
        hitAt = now
        beep(160, 0.12, 'sawtooth', 0.04)
      } else if (s === 'kill') chime([659, 988, 1319], 60, 'square')
      else if (s === 'loot') beep(1200, 0.05, 'sine', 0.03)
      else if (s === 'candy') chime([784, 1046, 1319, 1568], 70)
      else if (s === 'lvup') chime([523, 659, 784, 1046], 80)
      else if (s === 'roar') chime([110, 98, 82, 73], 140, 'sawtooth')
      else if (s === 'dash') beep(600, 0.08, 'triangle', 0.04)
      else if (s === 'ult') chime([392, 523, 784, 1046], 50, 'square')
      else chime([330, 262, 196], 110, 'square')
    }
  }, [])

  const finish = useCallback(
    (w: World) => {
      const r = A.royaleResult(w.mode, w.place, w.hero.kills, w.t, w.found)
      setReward(r)
      if (w.place === 1) chime([523, 659, 784, 1046, 1319, 1568], 110)
      else beep(120, 0.5, 'sawtooth', 0.05)
      setPhase('over')
    },
    [],
  )

  // the game loop
  useEffect(() => {
    if (!open || phase !== 'play') return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const font = FONT()
    let raf = 0
    let last = performance.now()
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__royale = world
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = world.current!
      if (quit.current && w.end < 0) {
        w.place = w.fs.reduce((n, f) => n + (f.alive ? 1 : 0), 0)
        w.hero.alive = false
        return finish(w)
      }
      if (!paused.current) {
        if (step(w, dt, sfx) === 'over') {
          draw(ctx, w, font)
          return finish(w)
        }
        if (w.pending > 0 && w.hero.alive) {
          const c = rollUps(w)
          if (c.length) {
            paused.current = true
            w.joy = null
            sfx('lvup')
            setChoices(c)
          } else {
            w.pending = 0
            w.hero.hp = Math.min(w.hero.max, w.hero.hp + w.hero.max * 0.5)
          }
        }
      }
      draw(ctx, w, font)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [open, phase, sfx, finish])

  // keyboard: arrows or WASD
  useEffect(() => {
    if (!open || phase !== 'play') return
    const down = (e: KeyboardEvent) => {
      const w = world.current
      if (w && !paused.current && (e.code === 'Space' || e.code === 'KeyJ')) {
        e.preventDefault()
        useDash(w, sfx)
        return
      }
      if (w && !paused.current && (e.code === 'KeyE' || e.code === 'KeyK')) {
        e.preventDefault()
        useUlt(w, sfx)
        return
      }
      if (e.code.startsWith('Arrow') || ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        e.preventDefault()
        world.current?.keys.add(e.code)
      }
    }
    const up = (e: KeyboardEvent) => world.current?.keys.delete(e.code)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [open, phase, sfx])

  const pos = (e: React.PointerEvent) => {
    const r = fieldEl.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }
  }
  const touchDown = (e: React.PointerEvent) => {
    const w = world.current
    if (!w || paused.current) return
    const p = pos(e)
    // a tap on a skill button uses it and does not move
    for (const k of ['ult', 'dash'] as const) {
      const b = btnAt(w, BTN[k])
      if (dist2(p, b) < (BTN[k].r + 8) ** 2) {
        if (k === 'ult') useUlt(w, sfx)
        else useDash(w, sfx)
        return
      }
    }
    if (w.joy) return
    w.joy = { ox: p.x, oy: p.y, x: p.x, y: p.y, id: e.pointerId }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* the stick still works while the finger stays on the field */
    }
  }
  const touchMove = (e: React.PointerEvent) => {
    const w = world.current
    if (!w?.joy || w.joy.id !== e.pointerId) return
    const p = pos(e)
    w.joy.x = p.x
    w.joy.y = p.y
  }
  const touchUp = (e: React.PointerEvent) => {
    const w = world.current
    if (w?.joy && w.joy.id === e.pointerId) w.joy = null
  }

  const pick = (u: Up) => {
    const w = world.current
    if (!w) return
    applyUp(w, u)
    w.pending--
    paused.current = false
    setChoices(null)
  }

  const start = () => {
    const why = E.canTrain(m)
    if (why) return setNote(line(why, m.bond))
    world.current = freshWorld(mode, m, hs, field.h)
    quit.current = false
    paused.current = false
    setChoices(null)
    setReward(null)
    setNote('')
    setPhase('play')
  }

  if (!open) return null
  const M = C.modes[mode]
  const st = g.trainer.stats ?? {}

  return (
    <div className="runner royale" role="dialog" aria-label="แบทเทิลรอยัล">
      <div className="runtop">
        <span className="runstat">แบทเทิลรอยัล</span>
        <span className="runstat sub">{M.name} · {M.rivals + 1} ตัว</span>
        {phase === 'play' ? (
          <button className="stopbtn" onClick={() => (quit.current = true)}>
            ยอมแพ้
          </button>
        ) : (
          <button className="x" onClick={onClose} aria-label="ปิด">
            ×
          </button>
        )}
      </div>

      {phase === 'play' && (
        <div ref={fieldEl} className="runfield royalefield" style={{ width: W * scale, height: field.h * scale }} onPointerDown={touchDown} onPointerMove={touchMove} onPointerUp={touchUp} onPointerCancel={touchUp}>
          <canvas ref={canvas} style={{ width: W * scale, height: field.h * scale }} />
          {choices && (
            <div className="upchoice">
              <b>เลเวลอัป! เลือกพลัง 1 อย่าง</b>
              {choices.map((u) => (
                <button key={u} className="btn" onClick={() => pick(u)}>
                  <span>
                    {UP[u][0]} {world.current && world.current.ups[u] ? `(${world.current.ups[u]}/${UP[u][2]})` : ''}
                  </span>
                  <small>{UP[u][1]}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="runpanel">
        {phase === 'ready' && (
          <>
            <div className="royalehero">
              <Sprite id={m.sp} shiny={m.shiny} rar={m.rar} />
              <div>
                <b>
                  {E.displayName(m)} Lv.{m.lv}
                  {T.RAR_MARK[m.rar ?? 'R']}
                </b>
                <small>
                  HP {hs.hp} · ดาเมจ {hs.dmg.toFixed(1)} · ยิง {(1 / hs.fireEvery).toFixed(1)} นัด/วิ · เร็ว {Math.round(hs.speed)}
                </small>
              </div>
            </div>
            <div className="btnpair">
              {(['normal', 'long'] as const).map((k) => (
                <button key={k} className={'btn' + (mode === k ? ' red' : ' ghost')} onClick={() => setMode(k)}>
                  {C.modes[k].name} {C.modes[k].rivals + 1} ตัว
                  <small style={{ display: 'block', fontSize: 11 }}>{k === 'long' ? 'ยาว ~10 นาที · รางวัลอันดับ ×2' : 'ประมาณ 5 นาที'}</small>
                </button>
              ))}
            </div>
            <ul className="runhelp">
              <li>
                <b>แตะค้างแล้วลากตรงไหนก็ได้</b>เพื่อเดิน (หรือปุ่มลูกศร / WASD) · {E.displayName(m)} <b>ยิงเองอัตโนมัติ</b>ใส่ตัวที่ใกล้สุด
              </li>
              <li>
                <b>โซนสีม่วงหดเรื่อยๆ</b> อยู่นอกวงจะเสีย HP · เส้นประขาวคือวงถัดไป · รอดเป็นตัวสุดท้ายคือชนะ
              </li>
              <li>
                ยิง<b>ลังไม้</b>ได้ของ: ยาฟื้น HP · เหรียญ · EXP · โล่ · ลุ้น<b>แรร์แคนดี้</b> · ล้มคู่แข่งได้ EXP และของตก
              </li>
              <li>
                เก็บ EXP จน<b>เลเวลในเกมอัป เลือกพลังได้</b>: ยิงหลายลูก ยิงรัว พลังเพิ่ม ตัวถึก ทะลุทะลวง ลูกพลังโคจร คริติคอล ดูดเลือด ฯลฯ
              </li>
              <li>
                <b>สกิล</b>: ปุ่มฟ้า <b>พุ่ง</b> (พุ่งหลบไปทางที่เดิน ไม่โดนดาเมจชั่วครู่) · ปุ่มทอง <b>ท่าไม้ตาย</b> (ยิงรอบตัวทะลุศัตรู ลบกระสุนศัตรูรอบตัว) · คีย์บอร์ด Space / E
              </li>
              <li>
                บอทเก่งขึ้น: 🎯 สไนเปอร์ยิงไกลแรง · ⚡ สายบุกพุ่งเข้ามายิงกระจาย · 🛡 ตัวถึก · 👑 อีลีทยิงรอบตัว · บอทหลบกระสุนและเล็งดักทางได้
              </li>
              <li>
                <b>สถานะ</b>: กระสุนธาตุน้ำ/น้ำแข็ง<b>แช่แข็ง</b>ให้ช้า · ไฟฟ้า<b>อัมพาต</b> ช้าและหยุดนิ่ง (ยิงไม่ได้) · พลังจิต/ผีทำให้<b>สับสน</b> เดินเซไปมา · ใช้ได้ทั้งเราและบอท พุ่งหลบหรือโล่กันได้
              </li>
              <li>
                <b>⚠ Arceus ยักษ์</b> โผล่ตั้งแต่ต้นเกม <b>วิ่งวนไล่ล่ารอบวงนอก</b>ตลอด (วงหดมันก็วิ่งตาม) โดนตัวเสีย HP หนักมาก มีเครื่องหมาย ! ก่อนพุ่งชาร์จ · มันไม่เข้ากลางวง หนีเข้าด้านในไว้
              </li>
              <li>
                รางวัล<b>ไม่จำกัดต่อวัน</b>: ล้ม 1 ตัว {C.coinsKill} เหรียญ · ทุก {C.killsPerCandy} ตัวได้แรร์แคนดี้ 1 · ที่ 1 ได้ {C.placing[0][1] * M.place} เหรียญ + แคนดี้ {C.placing[0][2] * M.place} + ซองการ์ด {C.placing[0][3] * M.place} · ท็อป 3 ได้ {C.placing[1][1] * M.place} + แคนดี้ {C.placing[1][2] * M.place} + ซอง {C.placing[1][3] * M.place} · ท็อป 10 ได้ {C.placing[2][1] * M.place} + แคนดี้ {C.placing[2][2] * M.place}
              </li>
              <li>ค่าพลังมาจากชนิด เลเวล พลังหมัด (ดาเมจ) ความอึด (HP) ของสวมใส่ และระดับการ์ด SR/SSR/UR/LEGENDARY</li>
            </ul>
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
              ลงสนาม!
            </button>
            <button className="btn ghost" onClick={onClose}>
              กลับ
            </button>
            <p className="hint">
              ใช้พลังงาน {C.energy} และความอิ่ม {C.hunger} ต่อเกม · เล่นแล้ว {st.royale ?? 0} เกม · ชนะ {st.royaleWins ?? 0} · อันดับดีสุด {st.royaleBest ? '#' + st.royaleBest : '-'}
            </p>
          </>
        )}

        {phase === 'over' && reward && (
          <>
            <p className="result">
              {reward.place === 1 ? (
                <>
                  🏆 <b>ชนะเลิศ!</b> {E.displayName(m)} รอดเป็นตัวสุดท้าย
                </>
              ) : (
                <>
                  ได้อันดับ <b>#{reward.place}</b> จาก {reward.of}
                </>
              )}
            </p>
            <ul className="loot">
              <li>
                <span>ล้มคู่แข่ง · เวลารอด</span>
                <b>
                  {reward.kills} ตัว · {Math.floor(reward.sec / 60)}:{String(Math.floor(reward.sec % 60)).padStart(2, '0')}
                </b>
              </li>
              <li>
                <span>EXP{g.trainer.share && E.partyOf(g).length > 1 ? ' (ทั้งปาร์ตี้)' : ''}</span>
                <b>+{reward.exp * T.RATE.exp}</b>
              </li>
              <li>
                <span>เหรียญ</span>
                <b>
                  <Coin n={reward.coins} />
                </b>
              </li>
              {reward.candy > 0 && (
                <li className="drop">
                  <span>แรร์แคนดี้</span>
                  <b>+{reward.candy}</b>
                </li>
              )}
              {reward.packs > 0 && (
                <li className="drop">
                  <span>ซองการ์ด</span>
                  <b>+{reward.packs}</b>
                </li>
              )}
              {reward.str > 0 && (
                <li>
                  <span>พลังหมัด · ความอึด · ความสนิท</span>
                  <b>
                    +{reward.str} · +{reward.sta} · +{reward.bond}
                  </b>
                </li>
              )}
            </ul>
            <button className="btn red" onClick={() => setPhase('ready')}>
              เล่นอีกรอบ
            </button>
            <button className="btn ghost" onClick={onClose}>
              กลับ
            </button>
          </>
        )}
      </div>
    </div>
  )
}
