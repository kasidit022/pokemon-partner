import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { store, useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import * as B from '../engine/boss'
import * as A from '../actions'
import { line, TYPE_COLOR, TYPE_FX, TYPE_TH } from '../engine/lines'
import { backStillUrl, backUrl, beep, chime, isBlack, stillUrl } from '../media'
import { Coin, Sprite, TypeChip } from '../components/common'

// Logical playfield: always W wide, as tall as the screen allows. The boss is at the top, the partner at the bottom.
const W = 360
const BY = 92 // boss centre
const BR = 44 // boss hit radius
const PR = 9 // partner hit radius
const C = T.BOSS

type Shot = { x: number; y: number; vx: number; vy: number; dmg: number; charge: boolean }
type Bul = { x: number; y: number; vx: number; vy: number; r: number; age: number; x0?: number; k?: number }
type Pop = { x: number; y: number; t: number; s: string; c: string }
type Up = 'multi' | 'spread' | 'rapid' | 'power'
const UPS: Up[] = ['multi', 'spread', 'rapid', 'power']
// name, mark drawn on the pick-up, colour
const UP: Record<Up, [string, string, string]> = {
  multi: ['ยิงคู่', 'II', '#ffb81c'],
  spread: ['ยิงกระจาย', 'W', '#4dc3ff'],
  rapid: ['ยิงรัว', '>>', '#7be08a'],
  power: ['พลังเพิ่ม', '+', '#ff6b6b'],
}
type Drop = { x: number; y: number; kind: Up | 'heart'; got: boolean }
type Fx =
  | { kind: 'blast'; x: number; y: number }
  | { kind: 'boom'; x: number; y: number; t: number }
  | { kind: 'beam'; t: number }
  | { kind: 'spread'; t: number; n: number }
  | { kind: 'drain'; t: number }
type Sfx = 'hit' | 'hurt' | 'special' | 'phase' | 'heal' | 'win' | 'orb'
export type Cfg = ReturnType<typeof B.playerStats> & ReturnType<typeof B.bossStats> & { p1: B.Pattern; p2: B.Pattern; color: string; bcolor: string; arceus: boolean }
type World = {
  h: number
  t: number
  px: number
  tx: number
  hp: number
  inv: number
  regen: number
  charge: number
  fire: number
  bt: number
  bx: number
  bhp: number
  phase: number
  flash: number
  t1: number
  t2: number
  aim: { x: number; y: number; t: number } | null
  shots: Shot[]
  bullets: Bul[]
  fx: Fx | null
  slow: number
  shield: number
  pops: Pop[]
  drops: Drop[]
  dropAt: number // share of the boss's HP lost at which the next orb falls
  nDrops: number
  ups: Record<Up, number> // power-ups picked up in this fight: they stay and stack
  dropT: number // Arceus only: seconds to the next pick-up
  over: number // damage multiplier of the special in flight
  shake: number
  dead: number
}

const EVERY: Record<B.Pattern, number> = { fan: 1.5, wave: 1.25, snipe: 1.8, rain: 0.8, rocks: 1.4 }
const STORM: B.Pattern[] = ['fan', 'wave', 'rain', 'rocks', 'snipe']

export const fresh = (h: number, hearts: number, bhp: number): World => ({
  h,
  t: 0,
  px: W / 2,
  tx: W / 2,
  hp: hearts,
  inv: 0,
  regen: 0,
  charge: 0,
  fire: 0.4,
  bt: 0,
  bx: W / 2,
  bhp,
  phase: 0,
  flash: 0,
  t1: 1.2,
  t2: 2.5,
  aim: null,
  shots: [],
  bullets: [],
  fx: null,
  slow: 0,
  shield: 0,
  pops: [],
  drops: [],
  dropAt: C.dropEvery,
  nDrops: 0,
  ups: { multi: 0, spread: 0, rapid: 0, power: 0 },
  dropT: 4,
  over: 1,
  shake: 0,
  dead: 0,
})

const py = (w: World) => w.h - 62

function emit(w: World, pat: B.Pattern, c: Cfg) {
  const y = py(w)
  const sp = c.speed
  const a0 = Math.atan2(y - BY, w.px - w.bx)
  const add = (x: number, yy: number, a: number, v: number, r = 6, extra: Partial<Bul> = {}) =>
    w.bullets.push({ x, y: yy, vx: Math.cos(a) * v * sp, vy: Math.sin(a) * v * sp, r, age: 0, ...extra })
  if (pat === 'fan') {
    const n = 5 + w.phase
    for (let i = 0; i < n; i++) add(w.bx, BY + 30, a0 + (i - (n - 1) / 2) * 0.24, 135)
  } else if (pat === 'wave') {
    for (const k of [-1, 0, 1]) add(w.bx + k * 64, BY + 30, Math.PI / 2, 118, 6, { x0: w.bx + k * 64, k })
  } else if (pat === 'snipe') {
    w.aim = { x: w.px, y, t: 0.6 }
  } else if (pat === 'rain') {
    for (let i = 0; i < 2 + w.phase; i++) add(16 + Math.random() * (W - 32), -8, Math.PI / 2, 110 + Math.random() * 60, 5)
  } else {
    add(w.bx, BY + 30, a0, 112, 15)
    add(w.bx, BY + 30, a0 - 0.4, 165, 6)
    add(w.bx, BY + 30, a0 + 0.4, 165, 6)
  }
}

/** The next pick-up: one of the power-ups that can still grow, else a heart. */
function nextUp(w: World): Up | 'heart' {
  const open = UPS.filter((u) => w.ups[u] < C.upMax)
  return open.length ? open[Math.floor(Math.random() * open.length)] : 'heart'
}

function hurtBoss(w: World, d: number, c: Cfg, sfx: (s: Sfx) => void) {
  if (w.dead > 0 || w.bhp <= 0) return
  if (c.arceus) {
    // nothing gets through
    w.flash = 0.04
    return
  }
  w.bhp -= d
  w.flash = 0.08
  const f = w.bhp / c.hp
  while (1 - f >= w.dropAt && w.bhp > 0) {
    w.dropAt += C.dropEvery
    w.nDrops++
    const heart = w.nDrops % C.heartEvery === 0 && w.hp < c.hearts
    w.drops.push({ x: Math.max(24, Math.min(W - 24, w.bx + (Math.random() - 0.5) * 90)), y: BY + 30, kind: heart ? 'heart' : nextUp(w), got: false })
  }
  const phase = f < C.phases[1] ? 2 : f < C.phases[0] ? 1 : 0
  if (phase > w.phase) {
    w.phase = phase
    w.shake = 0.4
    w.drops.push({ x: w.bx, y: BY + 30, kind: 'heart', got: false })
    w.pops.push({ x: w.bx, y: BY + 70, t: 0, s: phase === 2 ? 'โกรธสุดขีด!' : 'เริ่มเอาจริง!', c: '255, 120, 120' })
    sfx('phase')
  }
  if (w.bhp <= 0) {
    w.bhp = 0
    w.dead = 1.3
    w.bullets = []
    w.drops = []
    w.aim = null
    sfx('win')
  }
}

/** Fires the special if the gauge is full. */
function special(w: World, c: Cfg, sfx: (s: Sfx) => void) {
  if (w.charge < 100 || w.dead > 0) return
  const big = w.charge >= C.overMax
  w.over = big ? C.overDmg : 1
  w.charge = big ? 0 : w.charge - 100
  const D = C.specialDmg * c.power * c.mult * w.over
  if (big) w.pops.push({ x: w.px, y: py(w) - 60, t: 0, s: 'ชาร์จเต็มพิกัด!', c: '255, 201, 60' })
  const y = py(w)
  sfx('special')
  switch (c.special) {
    case 'blast':
      w.fx = { kind: 'blast', x: w.px, y: y - 30 }
      break
    case 'beam':
      w.fx = { kind: 'beam', t: 1.3 }
      break
    case 'spread':
      w.fx = { kind: 'spread', t: 0, n: 3 }
      break
    case 'slow':
      w.slow = big ? 6 : 4
      hurtBoss(w, D * 0.5, c, sfx)
      break
    case 'drain':
      w.fx = { kind: 'drain', t: 0.6 }
      hurtBoss(w, D * 0.7, c, sfx)
      if (w.hp < c.hearts) {
        w.hp++
        w.pops.push({ x: w.px, y: y - 40, t: 0, s: '+♥', c: '255, 90, 122' })
      }
      break
    default:
      w.shield = big ? 8 : 5
      hurtBoss(w, D * 0.4, c, sfx)
  }
}

/** Advances the fight. Returns 'win' or 'lose' when it is over. */
export function step(w: World, dt: number, c: Cfg, sfx: (s: Sfx) => void): 'play' | 'win' | 'lose' {
  w.t += dt
  const y = py(w)
  const bdt = dt * (w.slow > 0 ? 0.3 : 1)
  for (const k of ['inv', 'shake', 'flash', 'slow', 'shield'] as const) w[k] = Math.max(0, w[k] - dt)
  for (const p of w.pops) p.t += dt
  w.pops = w.pops.filter((p) => p.t < 0.9)

  if (w.dead > 0) {
    w.dead -= dt
    w.shots = []
    return w.dead <= 0 ? 'win' : 'play'
  }

  // partner
  const dx = w.tx - w.px
  w.px += Math.sign(dx) * Math.min(Math.abs(dx), C.moveSpeed * dt)
  if (w.hp < c.hearts) {
    w.regen += dt
    if (w.regen >= C.regenSec) {
      w.regen = 0
      w.hp++
      w.pops.push({ x: w.px, y: y - 40, t: 0, s: '+♥', c: '255, 90, 122' })
      sfx('heal')
    }
  }
  w.fire -= dt
  if (w.fire <= 0) {
    const u = w.ups
    w.fire = c.fireEvery * C.rapid ** u.rapid
    const dmg = c.dmg * (1 + u.power * C.powerUp)
    const n = 1 + u.multi
    for (let i = 0; i < n; i++)
      w.shots.push({ x: w.px + (i - (n - 1) / 2) * 11, y: y - 26, vx: 0, vy: -C.shotSpeed, dmg: dmg / (1 + C.multiCut * (n - 1)), charge: i === 0 })
    for (let k = 1; k <= u.spread; k++)
      for (const a of [-k * C.spreadAngle, k * C.spreadAngle])
        w.shots.push({ x: w.px, y: y - 26, vx: Math.sin(a) * C.shotSpeed, vy: -Math.cos(a) * C.shotSpeed, dmg: dmg * C.sideDmg, charge: false })
  }

  // what the boss dropped falls straight down: walk under it to pick it up
  for (const d of w.drops) {
    d.y += C.dropSpeed * dt
    if (Math.abs(d.x - w.px) > 26 || Math.abs(d.y - y) > 26) continue
    d.got = true
    if (d.kind === 'heart') {
      if (w.hp < c.hearts) {
        w.hp++
        w.regen = 0
      } else w.charge = Math.min(C.overMax, w.charge + C.orbCharge)
      w.pops.push({ x: d.x, y: y - 40, t: 0, s: '+♥', c: '255, 90, 122' })
      sfx('heal')
    } else {
      w.charge = Math.min(C.overMax, w.charge + C.orbCharge)
      w.ups[d.kind] = Math.min(C.upMax, w.ups[d.kind] + 1)
      w.pops.push({ x: d.x, y: y - 40, t: 0, s: `${UP[d.kind][0]} ×${w.ups[d.kind]}`, c: '255, 201, 60' })
      sfx('orb')
    }
  }
  w.drops = w.drops.filter((d) => !d.got && d.y < w.h + 20)

  // special in flight
  const fx = w.fx
  if (fx?.kind === 'blast') {
    const a = Math.atan2(BY - fx.y, w.bx - fx.x)
    fx.x += Math.cos(a) * 480 * dt
    fx.y += Math.sin(a) * 480 * dt
    if (Math.hypot(w.bx - fx.x, BY - fx.y) < 36) {
      w.bullets = w.bullets.filter((b) => Math.hypot(b.x - w.bx, b.y - BY) > 160)
      w.fx = { kind: 'boom', x: w.bx, y: BY, t: 0.45 }
      w.shake = 0.3
      hurtBoss(w, C.specialDmg * c.power * c.mult * w.over, c, sfx)
    }
  } else if (fx?.kind === 'boom' || fx?.kind === 'drain') {
    fx.t -= dt
    if (fx.t <= 0) w.fx = null
  } else if (fx?.kind === 'beam') {
    fx.t -= dt
    w.bullets = w.bullets.filter((b) => Math.abs(b.x - w.px) > 24 || b.y > y)
    if (Math.abs(w.bx - w.px) < BR + 16) hurtBoss(w, C.specialDmg * c.power * c.mult * w.over * dt, c, sfx)
    if (fx.t <= 0) w.fx = null
  } else if (fx?.kind === 'spread') {
    fx.t -= dt
    if (fx.t <= 0) {
      for (let i = 0; i < 11; i++) {
        const a = -Math.PI / 2 + (i - 5) * 0.17
        w.shots.push({ x: w.px, y: y - 26, vx: Math.cos(a) * C.shotSpeed, vy: Math.sin(a) * C.shotSpeed, dmg: (C.specialDmg * c.power * c.mult * w.over * 1.7) / 33, charge: false })
      }
      fx.n--
      fx.t = 0.16
      if (fx.n <= 0) w.fx = null
    }
  }

  // boss
  w.bt += bdt * c.speed
  w.bx = W / 2 + Math.sin(w.bt * 0.9) * 108 + Math.sin(w.bt * 2.3) * 18
  const rate = c.rate * (w.phase === 2 ? 1.3 : 1)
  if (c.arceus) {
    // every pattern at once and a turning spiral on top, thicker by the second; at endSec it is over
    const K = C.arceus
    const heat = 1 + w.t / 20
    w.phase = Math.min(2, Math.floor(w.t / 15))
    w.t1 -= bdt * heat
    if (w.t1 <= 0) {
      w.t1 = 0.7
      emit(w, STORM[Math.floor(Math.random() * STORM.length)], c)
    }
    w.t2 -= bdt * heat
    if (w.t2 <= 0) {
      w.t2 = 0.11
      for (const a of [w.t * 2.2, w.t * 2.2 + Math.PI]) w.bullets.push({ x: w.bx, y: BY + 10, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, r: 5, age: 0 })
    }
    w.dropT -= dt
    if (w.dropT <= 0) {
      w.dropT = K.dropEvery
      w.drops.push({ x: 30 + Math.random() * (W - 60), y: BY + 30, kind: w.hp < c.hearts ? 'heart' : nextUp(w), got: false })
    }
    if (w.t >= K.endSec) {
      w.hp = 0
      w.shake = 0.4
      return 'lose'
    }
  } else {
  w.t1 -= bdt * rate
  if (w.t1 <= 0) {
    w.t1 = EVERY[c.p1]
    emit(w, c.p1, c)
  }
  if (w.phase > 0) {
    w.t2 -= bdt * rate
    if (w.t2 <= 0) {
      w.t2 = EVERY[c.p2] * 1.8
      emit(w, c.p2, c)
    }
  }
  }
  if (w.aim) {
    w.aim.t -= bdt
    if (w.aim.t <= 0) {
      const a = Math.atan2(w.aim.y - BY, w.aim.x - w.bx)
      for (const v of [300, 345, 390]) w.bullets.push({ x: w.bx, y: BY + 30, vx: Math.cos(a) * v * c.speed, vy: Math.sin(a) * v * c.speed, r: 5, age: 0 })
      w.aim = null
    }
  }

  // shots against the boss
  for (const s of w.shots) {
    s.x += s.vx * dt
    s.y += s.vy * dt
    if (Math.hypot(s.x - w.bx, s.y - BY) < BR) {
      s.y = -99
      if (s.charge) w.charge = Math.min(C.overMax, w.charge + c.charge * (w.charge >= 100 ? 0.6 : 1))
      hurtBoss(w, s.dmg, c, sfx)
      sfx('hit')
    }
  }
  w.shots = w.shots.filter((s) => s.y > -20 && s.x > -20 && s.x < W + 20)

  // bullets against the partner
  for (const b of w.bullets) {
    b.age += bdt
    b.y += b.vy * bdt
    if (b.x0 !== undefined) b.x = b.x0 + Math.sin(b.age * 3 + (b.k ?? 0)) * 48
    else b.x += b.vx * bdt
    const d = Math.hypot(b.x - w.px, b.y - y)
    if (w.shield > 0 && d < b.r + 34) {
      b.y = 9999
      hurtBoss(w, 6 * c.mult, c, sfx)
    } else if (w.inv <= 0 && d < b.r + PR) {
      w.hp--
      w.inv = C.invSec
      w.regen = 0
      w.shake = 0.3
      w.pops.push({ x: w.px, y: y - 40, t: 0, s: '-♥', c: '229, 72, 77' })
      for (const o of w.bullets) if (Math.hypot(o.x - w.px, o.y - y) < 80) o.y = 9999 // room to breathe
      sfx('hurt')
      if (w.hp <= 0) return 'lose'
    }
  }
  w.bullets = w.bullets.filter((b) => b.y < w.h + 20 && b.y > -30 && b.x > -30 && b.x < W + 30)
  return 'play'
}

function heart(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.beginPath()
  ctx.moveTo(cx, cy + s * 0.45)
  ctx.bezierCurveTo(cx - s * 0.8, cy - s * 0.05, cx - s * 0.45, cy - s * 0.65, cx, cy - s * 0.22)
  ctx.bezierCurveTo(cx + s * 0.45, cy - s * 0.65, cx + s * 0.8, cy - s * 0.05, cx, cy + s * 0.45)
  ctx.closePath()
}

function orb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color + '55'
  ctx.beginPath()
  ctx.arc(x, y, r + 3, 0, 6.3)
  ctx.fill()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 6.3)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(x, y, r * 0.45, 0, 6.3)
  ctx.fill()
}

function draw(ctx: CanvasRenderingContext2D, w: World, c: Cfg) {
  const y = py(w)
  const g = ctx.createLinearGradient(0, 0, 0, w.h)
  g.addColorStop(0, '#10162e')
  g.addColorStop(1, '#2a3d6b')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, w.h)
  ctx.save()
  if (w.shake > 0) ctx.translate(Math.sin(w.t * 90) * 5 * Math.min(1, w.shake / 0.3), 0)

  // drifting lights give the feel of flying forward
  for (let i = 0; i < 26; i++) {
    const v = 30 + (i % 5) * 26
    ctx.fillStyle = i % 3 ? '#ffffff40' : c.bcolor + '80'
    ctx.fillRect((i * 97) % W, (i * 61 + w.t * v) % w.h, 2, 2 + v / 18)
  }
  // glow under the boss
  const rg = ctx.createRadialGradient(w.bx, BY, 10, w.bx, BY, 90)
  rg.addColorStop(0, c.bcolor + '66')
  rg.addColorStop(1, c.bcolor + '00')
  ctx.fillStyle = rg
  ctx.fillRect(w.bx - 90, BY - 90, 180, 180)

  if (w.aim) {
    ctx.strokeStyle = `rgba(255, 90, 90, ${0.35 + 0.5 * Math.abs(Math.sin(w.t * 20))})`
    ctx.lineWidth = 2
    ctx.setLineDash([8, 6])
    ctx.beginPath()
    ctx.moveTo(w.bx, BY + 30)
    const a = Math.atan2(w.aim.y - BY, w.aim.x - w.bx)
    ctx.lineTo(w.bx + Math.cos(a) * 900, BY + 30 + Math.sin(a) * 900)
    ctx.stroke()
    ctx.setLineDash([])
  }

  const fx = w.fx
  if (fx?.kind === 'beam') {
    const bw = 30 + Math.sin(w.t * 40) * 6
    const bg = ctx.createLinearGradient(w.px - bw, 0, w.px + bw, 0)
    bg.addColorStop(0, c.color + '00')
    bg.addColorStop(0.5, '#ffffff')
    bg.addColorStop(1, c.color + '00')
    ctx.fillStyle = c.color + '88'
    ctx.fillRect(w.px - bw * 0.6, 0, bw * 1.2, y - 20)
    ctx.fillStyle = bg
    ctx.fillRect(w.px - bw, 0, bw * 2, y - 20)
  } else if (fx?.kind === 'blast') orb(ctx, fx.x, fx.y, 17 + Math.sin(w.t * 30) * 2, c.color)
  else if (fx?.kind === 'boom') {
    const r = (1 - fx.t / 0.45) * 150
    ctx.strokeStyle = c.color
    ctx.lineWidth = 10 * (fx.t / 0.45)
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r, 0, 6.3)
    ctx.stroke()
    ctx.fillStyle = `rgba(255, 255, 255, ${fx.t})`
    ctx.beginPath()
    ctx.arc(fx.x, fx.y, r * 0.7, 0, 6.3)
    ctx.fill()
  } else if (fx?.kind === 'drain') {
    for (let i = 0; i < 6; i++) {
      const f = Math.min(1, 1 - fx.t / 0.6 + i * 0.08)
      orb(ctx, w.bx + (w.px - w.bx) * f + Math.sin(i * 2 + w.t * 12) * 14, BY + (y - BY) * f, 5, c.color)
    }
  }

  for (const s of w.shots) {
    ctx.fillStyle = c.color
    ctx.beginPath()
    ctx.ellipse(s.x, s.y, 4, 9, Math.atan2(s.vy, s.vx) + Math.PI / 2, 0, 6.3)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(s.x, s.y, 2, 0, 6.3)
    ctx.fill()
  }
  for (const b of w.bullets) orb(ctx, b.x, b.y, b.r, c.bcolor)

  for (const d of w.drops) {
    const r = 11 + Math.sin(w.t * 9) * 1.5
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.fillStyle = d.kind === 'heart' ? '#ffe3ea' : '#1c2440'
    ctx.beginPath()
    ctx.arc(d.x, d.y, r + 3, 0, 6.3)
    ctx.fill()
    ctx.stroke()
    if (d.kind === 'heart') {
      ctx.fillStyle = '#ff5a7a'
      heart(ctx, d.x, d.y + 1, 15)
      ctx.fill()
    } else {
      ctx.fillStyle = UP[d.kind][2]
      ctx.font = '700 13px Mitr, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(UP[d.kind][1], d.x, d.y + 1)
      ctx.textBaseline = 'alphabetic'
    }
  }

  if (w.shield > 0) {
    ctx.strokeStyle = c.color
    ctx.fillStyle = c.color + '30'
    ctx.lineWidth = 3
    ctx.globalAlpha = w.shield < 1 ? 0.4 + 0.6 * Math.abs(Math.sin(w.t * 14)) : 1
    ctx.beginPath()
    ctx.arc(w.px, y, 34, 0, 6.3)
    ctx.fill()
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  // the spot that can be hit
  ctx.fillStyle = '#ffffffcc'
  ctx.beginPath()
  ctx.arc(w.px, y, 3, 0, 6.3)
  ctx.fill()

  if (w.slow > 0) {
    ctx.fillStyle = c.color + '22'
    ctx.fillRect(0, 0, W, w.h)
  }

  ctx.font = '600 14px Mitr, sans-serif'
  ctx.textAlign = 'center'
  for (const p of w.pops) {
    ctx.fillStyle = `rgba(${p.c}, ${1 - p.t / 0.9})`
    ctx.fillText(p.s, p.x, p.y - p.t * 40)
  }
  ctx.restore()

  // boss HP, with a mark where each phase starts
  const f = Math.max(0, w.bhp / c.hp)
  ctx.fillStyle = '#00000066'
  ctx.fillRect(12, 12, W - 24, 12)
  ctx.fillStyle = c.arceus ? '#e9c44a' : f < C.phases[1] ? '#e5484d' : f < C.phases[0] ? '#ff9f40' : '#5fbf78'
  ctx.fillRect(12, 12, (W - 24) * f, 12)
  ctx.fillStyle = '#ffffffaa'
  if (!c.arceus) for (const p of C.phases) ctx.fillRect(12 + (W - 24) * p - 1, 12, 2, 12)
  if (c.arceus) {
    ctx.font = '600 13px Mitr, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#fff'
    ctx.fillText(`รอดมาแล้ว ${Math.floor(w.t)} วิ`, W / 2, 42)
  }
  // the power-ups held, bottom right
  ctx.font = '600 12px Mitr, sans-serif'
  ctx.textAlign = 'right'
  let ux = W - 10
  for (const u of [...UPS].reverse()) {
    if (!w.ups[u]) continue
    const label = `${UP[u][1]}×${w.ups[u]}`
    ctx.fillStyle = UP[u][2]
    ctx.fillText(label, ux, w.h - 12)
    ux -= ctx.measureText(label).width + 9
  }
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.5
  ctx.strokeRect(12, 12, W - 24, 12)

  // hearts: a lost one fills back up as it regrows
  for (let i = 0; i < c.hearts; i++) {
    const x = 20 + i * 22
    const hy = w.h - 18
    heart(ctx, x, hy, 18)
    ctx.fillStyle = '#00000055'
    ctx.fill()
    const fill = i < w.hp ? 1 : i === w.hp ? w.regen / C.regenSec : 0
    if (fill > 0) {
      ctx.save()
      heart(ctx, x, hy, 18)
      ctx.clip()
      ctx.fillStyle = i < w.hp ? '#ff5a7a' : '#ffb3c2'
      ctx.fillRect(x - 11, hy + 9 - 18 * fill, 22, 18 * fill)
      ctx.restore()
    }
    heart(ctx, x, hy, 18)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.2
    ctx.stroke()
  }
}

/** The partner seen from behind, falling back to the still image and then the front view. */
function BackSprite({ id, shiny }: { id: number; shiny: boolean }) {
  const chain = useMemo(() => [backUrl(id, shiny), backStillUrl(id, shiny), stillUrl(id, shiny)], [id, shiny])
  const [i, setI] = useState(0)
  useEffect(() => setI(0), [chain])
  return <img className={'px' + (isBlack(id) ? ' blk' : '')} src={chain[i]} alt="" draggable={false} onError={() => setI((n) => Math.min(n + 1, chain.length - 1))} />
}

export default function Boss({ open, onClose }: { open: boolean; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const [phase, setPhase] = useState<'ready' | 'play' | 'over'>('ready')
  const [bossSp, setBossSp] = useState(6)
  const [reward, setReward] = useState<B.BossReward | null>(null)
  const [note, setNote] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const monEl = useRef<HTMLDivElement>(null)
  const bossEl = useRef<HTMLDivElement>(null)
  const gauge = useRef<HTMLElement>(null)
  const spBtn = useRef<HTMLButtonElement>(null)
  const fieldEl = useRef<HTMLDivElement>(null)
  const [field, setField] = useState({ s: 1, h: 400 })
  const scale = field.s
  const quit = useRef(false) // set by the give-up button: the fight ends as a loss at the next frame
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  const boss = B.bossSpecies(bossSp)
  const arceus = bossSp === B.ARCEUS
  const rank = g.trainer.boss.rank
  // the level to fight: the highest one open unless a lower one was chosen
  const [pickLv, setPickLv] = useState<number | null>(null)
  const lv = Math.min(rank, pickLv ?? rank)
  const lvRef = useRef(lv)
  lvRef.current = lv
  const pickRef = useRef(pickLv)
  pickRef.current = pickLv
  const cfg: Cfg = useMemo(() => {
    const p = B.playerStats(m, bossSp)
    const types = B.bossSpecies(bossSp).types
    const p1 = B.PATTERN[types[0]] ?? 'rain'
    let p2 = B.PATTERN[types[1] ?? ''] ?? 'rain'
    if (p2 === p1) p2 = p1 === 'rain' ? 'fan' : 'rain'
    return { ...p, ...B.bossStats(lv, bossSp), p1, p2, color: TYPE_COLOR[p.type] ?? '#ffc93c', bcolor: arceus ? '#e9c44a' : (TYPE_COLOR[types[0]] ?? '#e5484d'), arceus }
    // strength is fixed when the fight starts: training values and rank change only after it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id, m.sp, bossSp, lv, phase === 'play'])
  const cfgRef = useRef(cfg)
  cfgRef.current = cfg
  const world = useRef<World>(fresh(400, cfg.hearts, cfg.hp))

  // The field takes all the height the panel below does not need.
  useEffect(() => {
    if (!open) return
    const fit = () => {
      const s = Math.min(document.documentElement.clientWidth, 560) / W
      const avail = window.innerHeight - 64 - (phase === 'play' ? 112 : 340)
      const h = Math.round(Math.max(phase === 'play' ? 340 : 240, Math.min(680, avail / s)))
      world.current.h = h
      setField({ s, h })
      const cv = canvas.current
      if (!cv) return
      const dpr = Math.min(3, window.devicePixelRatio || 1)
      cv.width = Math.round(W * s * dpr)
      cv.height = Math.round(h * s * dpr)
      const ctx = cv.getContext('2d')!
      ctx.setTransform(s * dpr, 0, 0, s * dpr, 0, 0)
      draw(ctx, world.current, cfgRef.current)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open, phase])

  const newBoss = useCallback(() => {
    // the rank is read at the moment the boss is drawn: a win has just raised it
    const top = store.get()?.trainer.boss.rank ?? 0
    setBossSp(B.rollArceus() ? B.ARCEUS : B.pickBoss(Math.min(top, pickRef.current ?? top)))
  }, [])
  const changeLv = (d: number) => {
    const n = Math.max(0, Math.min(rank, lv + d))
    pickRef.current = n >= rank ? null : n
    setPickLv(pickRef.current)
    if (!arceus) setBossSp(B.pickBoss(n))
  }

  useEffect(() => {
    if (!open) return
    newBoss()
    setPhase('ready')
    setReward(null)
    setNote('')
  }, [open, newBoss])

  // a fresh world whenever the two sides change while not fighting
  useEffect(() => {
    if (phase === 'ready') world.current = fresh(world.current.h, cfg.hearts, cfg.hp)
  }, [cfg, phase])

  const place = useCallback(
    (w: World) => {
      const a = monEl.current
      const b = bossEl.current
      if (a) {
        a.style.transform = `translate(${(w.px - 32) * scale}px, ${(py(w) - 34) * scale}px)`
        a.style.opacity = w.inv > 0 && w.hp > 0 && Math.floor(w.t * 14) % 2 ? '0.3' : '1'
      }
      if (b) {
        const bob = Math.sin(w.t * 2.4) * 4
        const dying = w.dead > 0 ? 1 - w.dead / 1.3 : w.bhp <= 0 ? 1 : 0
        b.style.transform = `translate(${(w.bx - 60) * scale}px, ${(BY - 60 + bob) * scale}px) scale(${1 - dying * 0.5}) rotate(${dying * 40}deg)`
        b.style.opacity = String(1 - dying)
        b.style.filter = w.flash > 0 ? 'brightness(2.4)' : w.slow > 0 ? 'saturate(.4) brightness(1.2)' : ''
      }
      if (gauge.current) gauge.current.style.width = (w.charge > 100 ? ((w.charge - 100) / (C.overMax - 100)) * 100 : w.charge) + '%'
      spBtn.current?.classList.toggle('full', w.charge >= 100)
      spBtn.current?.classList.toggle('over', w.charge > 100)
      a?.classList.toggle('powered', UPS.some((u) => w.ups[u] > 0))
    },
    [scale],
  )

  useEffect(() => {
    const cv = canvas.current?.getContext('2d')
    if (cv && phase !== 'play') draw(cv, world.current, cfg)
    place(world.current)
  }, [place, phase, field, cfg])

  const sfx = useCallback((s: Sfx) => {
    if (s === 'hit') beep(900 + Math.random() * 200, 0.03, 'square', 0.015)
    else if (s === 'hurt') beep(150, 0.25, 'sawtooth', 0.06)
    else if (s === 'special') chime([523, 784, 1046, 1568], 50, 'sawtooth')
    else if (s === 'phase') chime([330, 262, 196], 90, 'square')
    else if (s === 'heal') chime([659, 988], 90, 'sine')
    else if (s === 'orb') chime([784, 1046, 1319], 60, 'square')
    else chime([523, 659, 784, 1046, 1319], 110)
  }, [])

  // the game loop
  useEffect(() => {
    if (!open || phase !== 'play') return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = performance.now()
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__boss = world // lets a test script watch the game
    let hitAt = 0
    const quiet = (s: Sfx) => {
      if (s === 'hit') {
        if (last - hitAt < 90) return
        hitAt = last
      }
      sfx(s)
    }
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = world.current
      const c = cfgRef.current
      const res = quit.current ? 'lose' : step(w, dt, c, quiet)
      draw(ctx, w, c)
      place(w)
      if (res !== 'play') {
        const r = A.bossResult(res === 'win', 1 - w.bhp / c.hp, bossSp, lvRef.current, w.t)
        setReward(r)
        if (res === 'lose') beep(120, 0.5, 'sawtooth', 0.06)
        setPhase('over')
        return
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [open, phase, place, sfx, bossSp])

  const start = () => {
    const why = arceus ? null : E.canTrain(m)
    if (why) return setNote(line(why, m.bond))
    world.current = fresh(world.current.h, cfg.hearts, cfg.hp)
    setReward(null)
    setNote('')
    quit.current = false
    setPhase('play')
  }

  /** Leaves the result: the boss's kind may turn up to be caught, and the next boss is drawn. */
  const leave = (again: boolean) => {
    if (reward?.encounter) A.bossEncounter(reward.encounter)
    setReward(null)
    if (again) {
      newBoss()
      setPhase('ready')
    } else onClose()
  }

  const fire = useCallback(() => {
    if (phaseRef.current === 'play') special(world.current, cfgRef.current, sfx)
  }, [sfx])

  const steer = (e: React.PointerEvent) => {
    const r = fieldEl.current?.getBoundingClientRect()
    if (r) world.current.tx = Math.max(18, Math.min(W - 18, (e.clientX - r.left) / scale))
  }

  useEffect(() => {
    if (!open) return
    const held = new Set<string>()
    let t = 0
    const tick = () => {
      const d = (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0)
      if (d) world.current.tx = Math.max(18, Math.min(W - 18, world.current.px + d * 60))
      t = requestAnimationFrame(tick)
    }
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        fire()
      } else if (e.code.startsWith('Arrow')) {
        e.preventDefault()
        held.add(e.code)
      }
    }
    const up = (e: KeyboardEvent) => held.delete(e.code)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    t = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      cancelAnimationFrame(t)
    }
  }, [open, fire])

  if (!open) return null
  const [spName, spDesc] = B.SPECIAL_TH[cfg.special]
  const glyph = (TYPE_FX[cfg.type] ?? TYPE_FX.normal)[0]
  const left = Math.max(0, C.paidWinsPerDay - (g.trainer.boss.d === E.today() ? g.trainer.boss.n : 0))

  return (
    <div className="runner bossgame" role="dialog" aria-label="มินิเกมตีบอส">
      <div className="runtop">
        <span className="runstat">{boss.en}</span>
        <span className="runstat sub">{arceus ? 'ระดับ ???' : `บอสระดับ ${lv + 1}`}</span>
        {phase === 'play' ? (
          <button className="stopbtn" onClick={() => (quit.current = true)}>
            ยอมแพ้
          </button>
        ) : (
          <button className="x" onClick={() => (phase === 'over' ? leave(false) : onClose())} aria-label="ปิด">
            ×
          </button>
        )}
      </div>

      <div ref={fieldEl} className="runfield" style={{ width: W * scale, height: field.h * scale }} onPointerDown={steer} onPointerMove={steer}>
        <canvas ref={canvas} style={{ width: W * scale, height: field.h * scale }} />
        <div ref={bossEl} className="bossmon" style={{ width: 120 * scale, height: 120 * scale }}>
          <Sprite id={bossSp} />
        </div>
        <div ref={monEl} className="bossme" style={{ width: 64 * scale, height: 64 * scale }}>
          <BackSprite id={m.sp} shiny={m.shiny} />
        </div>
      </div>

      <div className="runpanel">
        {phase === 'play' && (
          <button
            ref={spBtn}
            className="spbtn"
            style={{ ['--c' as string]: cfg.color }}
            onPointerDown={(e) => {
              e.preventDefault()
              fire()
            }}
          >
            <i ref={gauge} />
            <span>
              {glyph} พลัง{TYPE_TH[cfg.type] ?? ''}: {spName}
            </span>
          </button>
        )}

        {phase === 'ready' && (
          <>
            <div className="bosscard">
              <div>
                <b>{boss.en}</b> <span className="sub">{boss.genus}</span>
                <div className="chips">
                  {boss.types.map((t) => (
                    <TypeChip key={t} t={t} />
                  ))}
                </div>
              </div>
              {arceus ? (
                <div className="match bad">
                  ไม่มีทางชนะ
                  <b>ดาเมจ ×0</b>
                </div>
              ) : (
                <div className={'match' + (cfg.mult > 1 ? ' good' : cfg.mult < 1 ? ' bad' : '')}>
                  {cfg.mult > 1 ? 'ธาตุได้เปรียบ' : cfg.mult < 1 ? 'ธาตุเสียเปรียบ' : 'ธาตุเสมอกัน'}
                  <b>ดาเมจ ×{cfg.mult}</b>
                </div>
              )}
            </div>
            {arceus ? (
              <p className="toastline">
                Arceus โผล่มาขวางทาง! ตีไม่เข้า หนีไม่ได้ และมันจะยิงรัวจนกว่าจะแพ้ ยิ่งรอดนานยิ่งได้ EXP · รอดถึง {C.arceus.candySec} วินาทีได้แรร์แคนดี้ · ไม่เสียพลังงาน
                {g.trainer.boss.arc ? ` · สถิติ ${g.trainer.boss.arc} วินาที` : ''}
              </p>
            ) : (
              <div className="btnpair" style={{ alignItems: 'center' }}>
                <button className="btn ghost" disabled={lv <= 0} onClick={() => changeLv(-1)}>
                  ◀ ง่ายลง
                </button>
                <button className="btn ghost" disabled={lv >= rank} onClick={() => changeLv(1)}>
                  ยากขึ้น ▶
                </button>
              </div>
            )}
            {!arceus && (
              <p className="hint center">
                ระดับ {lv + 1} จาก {rank + 1} ที่เปิดแล้ว · HP บอส {cfg.hp} · ชนะได้ EXP {(C.winExp + lv * C.winExpPerRank) * T.RATE.exp} เหรียญ {Math.round((C.winCoins + lv * C.winCoinsPerRank) * T.levelCoins(m.lv))}
                {lv >= rank ? ' · ชนะแล้วเปิดระดับถัดไป' : ''}
              </p>
            )}
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
              {arceus ? 'สู้ให้ถึงที่สุด!' : 'สู้เลย!'}
            </button>
            <div className="btnpair">
              {!arceus && (
                <button className="btn ghost" onClick={newBoss}>
                  หาบอสตัวอื่น
                </button>
              )}
              <button className="btn ghost" onClick={onClose}>
                กลับ
              </button>
            </div>
            <ul className="runhelp">
              <li>
                <b>ลากนิ้วซ้ายขวา</b>เพื่อหลบกระสุน {E.displayName(m)} ยิงเองอัตโนมัติ มี <b>{cfg.hearts} หัวใจ</b>
                {cfg.resist ? ' (ต้านธาตุบอส +1)' : ''} งอกคืนเมื่อไม่โดน {C.regenSec} วินาที
              </li>
              <li>
                ยิงโดนเพื่อชาร์จ แล้วกด <b>พลัง{TYPE_TH[cfg.type] ?? ''}: {spName}</b> — {spDesc} อั้นไว้ให้หลอดเต็มรอบสองจะปล่อยได้แรง ×{C.overDmg}
              </li>
              <li>
                บอสโดนตีจะทำ<b>ของเสริมพลัง</b>ตก เก็บแล้วอยู่จนจบไฟต์และ<b>เก็บซ้ำได้ถึง ×{C.upMax}</b>: <b>II ยิงคู่</b> เพิ่มลูกตรง · <b>W ยิงกระจาย</b> เพิ่มลูกเฉียงทีละคู่ · <b>&gt;&gt; ยิงรัว</b> ยิงถี่ขึ้น · <b>+ พลังเพิ่ม</b> ดาเมจ +{C.powerUp * 100}% · <b>หัวใจ</b>ตกทุกครั้งที่บอสเปลี่ยนท่า
              </li>
              <li>
                ค่าพลังของ {E.sp(m.sp).en}: <b>โจมตี ×{cfg.power.toFixed(2)}</b> (ค่าโจมตี พลังหมัด และ<b>เลเวล {m.lv} ให้ +{Math.round(m.lv * C.dmgPerLv * 100)}%</b>) · เลเวลยังเพิ่มเหรียญที่ได้ +{Math.round(m.lv * T.LEVEL.coins * 100)}% และโอกาสดรอปแรร์แคนดี้ · <b>ยิงเร็ว ×{cfg.rate.toFixed(2)}</b> (ค่าความเร็ว)
                {cfg.bulky ? ' · ตัวถึก หัวใจ +1' : ''} · ความอึดเพิ่มหัวใจ · จิตใจชาร์จไวขึ้น
              </li>
            </ul>
            <p className="hint">
              ใช้พลังงาน {C.energy} และความอิ่ม {C.hunger} ต่อรอบ · วันนี้ชนะแล้วได้เหรียญอีก {left} ครั้ง
            </p>
          </>
        )}

        {phase === 'over' && reward && (
          <>
            <p className="result">
              {reward.sec !== undefined ? (
                <>
                  <b>Arceus</b> พิพากษาแล้ว... รอดได้ <b>{Math.floor(reward.sec)} วินาที</b>
                  {g.trainer.boss.arc ? ` (สถิติ ${g.trainer.boss.arc})` : ''}
                </>
              ) : reward.win ? (
                <>
                  ชนะ <b>{boss.en}</b> แล้ว!
                </>
              ) : (
                <>
                  แพ้ <b>{boss.en}</b>... ลองใหม่นะ
                </>
              )}
            </p>
            <ul className="loot">
              <li>
                <span>EXP{g.trainer.share && E.partyOf(g).length > 1 ? ' (ทั้งปาร์ตี้)' : ''}</span>
                <b>+{reward.exp * T.RATE.exp}</b>
              </li>
              {reward.win && (
                <li>
                  <span>เหรียญ{reward.capped ? ` (ครบ ${C.paidWinsPerDay} ครั้งของวันนี้แล้ว)` : ''}</span>
                  <b>
                    <Coin n={reward.coins} />
                  </b>
                </li>
              )}
              <li>
                <span>พลังหมัด · ความสนิท</span>
                <b>
                  +{reward.str} · +{reward.bond}
                </b>
              </li>
              {reward.candy > 0 && (
                <li className="drop">
                  <span>{reward.sec !== undefined ? 'รอดนานจนได้แรร์แคนดี้!' : 'บอสดรอปแรร์แคนดี้!'}</span>
                  <b>+{reward.candy}</b>
                </li>
              )}
              {reward.gift && (
                <li className="drop">
                  <span>{E.sp(reward.gift).en} โผล่จากเงามาขอเป็นเพื่อน!</span>
                  <b>ตัวพิเศษ</b>
                </li>
              )}
              {reward.encounter && (
                <li className="drop">
                  <span>{E.sp(reward.encounter).en} โผล่มาให้จับ!</span>
                  <b>ไปดูกัน</b>
                </li>
              )}
            </ul>
            <button className="btn red" onClick={() => leave(true)}>
              {reward.win ? 'บอสตัวต่อไป' : 'หาบอสใหม่'}
            </button>
            <button className="btn ghost" onClick={() => leave(false)}>
              กลับ
            </button>
          </>
        )}
      </div>
    </div>
  )
}
