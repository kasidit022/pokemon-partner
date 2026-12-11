import { useCallback, useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import { runnerLeft, type RunReward } from '../engine/runner'
import * as A from '../actions'
import { line } from '../engine/lines'
import { beep, chime } from '../media'
import { Coin, Sprite } from '../components/common'

// Logical playfield: always W wide; its height follows the screen, and the jump scales with it (see geom).
const W = 360
const FLOOR = 44 // height of the ground strip
const PX = 54 // partner's left edge
const PS = 54 // partner's size
const S = 26 // spacing between coins
const C = T.RUNNER

type Ob = { x: number; y: number; w: number; h: number; kind: 0 | 1 | 2; hit?: boolean } // y = bottom edge above the ground; kind 2 floats
type Co = { x: number; y: number; got: boolean } // y = height of the centre above the ground
type ItemKind = 'bolt' | 'magnet' | 'heart'
type It = { x: number; y: number; kind: ItemKind; got: boolean }
type Pop = { x: number; y: number; t: number; s: string; c: string }
type Sfx = 'coin' | 'item' | 'heart' | 'hit' | 'smash' | 'regen'
type World = {
  h: number
  ground: number
  k: number // how much taller the reachable sky is than the base field
  top: number // highest coin
  t: number
  dist: number
  speed: number
  y: number // partner's feet above the ground
  vy: number
  jumps: number
  next: number
  nextItem: number
  obs: Ob[]
  coins: Co[]
  items: It[]
  pops: Pop[]
  got: number
  lives: number
  inv: number
  regen: number
  boost: number
  magnet: number
  dash: number // 0..1, charged by coins
  shake: number
}

/** Field measures for a logical height: three jumps at scale k reach just under `top`. */
function geom(h: number) {
  const ground = h - FLOOR
  const k = Math.max(0.6, Math.min(2.2, (ground - 56) / 330))
  return { h, ground, k, top: Math.min(280 * k + 36, ground - 40) }
}

/** Seconds a lost life takes to grow back: longer the further the run has gone, so a long run stays tense. */
const regenSec = (w: World) => C.regenSec + (w.dist / C.pxPerMeter) * C.regenPerMeter

const fresh = (h: number): World => ({
  ...geom(h),
  t: 0,
  dist: 0,
  speed: C.speedStart,
  y: 0,
  vy: 0,
  jumps: 0,
  next: 200,
  nextItem: 500,
  obs: [],
  coins: [],
  items: [],
  pops: [],
  got: 0,
  lives: C.lives,
  inv: 0,
  regen: 0,
  boost: 0,
  magnet: 0,
  dash: 0,
  shake: 0,
})

/** Adds the next formation: coins spread over the whole height, with obstacles to get past. */
function spawn(w: World, rnd = Math.random) {
  const x0 = W + 40
  const c0 = w.coins.length
  const o0 = w.obs.length
  const Y = (f: number) => 22 + f * (w.top - 22)
  const coin = (x: number, y: number) => {
    if (y >= 18 && y <= w.top + 1) w.coins.push({ x, y, got: false })
  }
  const rock = (x: number, wd = 18 + Math.floor(rnd() * 16), h = 22 + Math.floor(rnd() * 26)) => {
    const o: Ob = { x: x - wd / 2, y: 0, w: wd, h, kind: rnd() < 0.5 ? 0 : 1 }
    w.obs.push(o)
    return o
  }
  const spike = (x: number, f: number) => w.obs.push({ x: x - 15, y: Y(f) - 15, w: 30, h: 30, kind: 2 })

  const kinds = ['wave', 'arc', 'stairs', 'grid', 'carpet', 'diamond', 'zig', 'tower']
  if (w.dist / C.pxPerMeter > 100) kinds.push('float', 'float')
  const kind = kinds[Math.floor(rnd() * kinds.length)]
  let len = 0
  switch (kind) {
    case 'wave': {
      const ph = rnd() * 6.28
      for (let i = 0; i < 18; i++) {
        const y = Y(0.5 + 0.46 * Math.sin(ph + i * 0.42))
        coin(x0 + i * S, y)
        coin(x0 + i * S, y - S)
      }
      rock(x0 + 4 * S)
      rock(x0 + 13 * S)
      len = 18 * S
      break
    }
    case 'arc': {
      const o = rock(x0 + 3 * S)
      for (let r = 0; r < 3; r++) for (let i = -3; i <= 3; i++) coin(x0 + (3 + i) * S, o.h + 34 + r * 28 * w.k + (1 - (i / 3) ** 2) * 44 * w.k)
      len = 7 * S
      break
    }
    case 'stairs': {
      for (let i = 0; i < 20; i++) {
        const y = Y((i < 10 ? i : 19 - i) / 9 * 0.95)
        coin(x0 + i * S, y)
        coin(x0 + i * S, y + S)
      }
      rock(x0 + 5 * S)
      rock(x0 + 14 * S)
      len = 20 * S
      break
    }
    case 'grid': {
      const base = Y(rnd() * 0.6)
      const rows = 3 + Math.floor(w.k * 1.5)
      for (let c = 0; c < 7; c++) for (let r = 0; r < rows; r++) coin(x0 + c * S, base + r * S)
      rock(x0 + 3 * S)
      len = 7 * S
      break
    }
    case 'carpet': {
      for (let c = 0; c < 10; c++) for (let r = 0; r < 3; r++) coin(x0 + c * S, 20 + r * S)
      rock(x0 + 11.5 * S)
      for (let r = 0; r < 4; r++) coin(x0 + 11.5 * S, 80 + r * S)
      len = 13 * S
      break
    }
    case 'diamond': {
      const cy = Y(0.35 + rnd() * 0.45)
      for (let r = -3; r <= 3; r++) for (let c = -(3 - Math.abs(r)); c <= 3 - Math.abs(r); c++) coin(x0 + (3 + c) * S, cy + r * S)
      rock(x0 + 3 * S)
      len = 7 * S
      break
    }
    case 'zig': {
      for (let i = 0; i < 20; i++) coin(x0 + i * S, Y(1 - Math.abs(((i / 5) % 2) - 1)))
      for (let i = 0; i < 20; i++) coin(x0 + i * S, Y(Math.abs(((i / 5) % 2) - 1)))
      rock(x0 + 5 * S)
      rock(x0 + 15 * S)
      len = 20 * S
      break
    }
    case 'tower': {
      for (let j = 0; j < 3; j++) for (let y = 22; y <= w.top; y += 28) coin(x0 + j * 4 * S, y)
      rock(x0 + 2 * S)
      rock(x0 + 6 * S)
      len = 9 * S
      break
    }
    default: {
      // floating spikes: pick a lane between them
      for (const f of [0.04, 0.5, 0.96]) for (let i = 0; i < 12; i++) coin(x0 + i * S, Y(f))
      spike(x0 + 2 * S, 0.27)
      spike(x0 + 6 * S, 0.74)
      spike(x0 + 10 * S, 0.27)
      len = 12 * S
    }
  }

  // no coin may sit where grabbing it means a hit
  const added = w.obs.slice(o0)
  const kept = w.coins.slice(c0).filter((c) => !added.some((o) => c.x > o.x - 20 && c.x < o.x + o.w + 20 && c.y > o.y - 22 && c.y < o.y + o.h + 22))
  w.coins.length = c0
  w.coins.push(...kept)

  let gap = 70 + rnd() * 70 + w.speed * 0.12
  w.nextItem -= len + gap
  if (w.nextItem <= 0) {
    const r = rnd()
    const kind: ItemKind = r < (w.lives < C.lives ? 0.45 : w.lives < C.livesMax ? 0.2 : 0) ? 'heart' : r < 0.75 ? 'bolt' : 'magnet'
    w.items.push({ x: x0 + len + 50, y: Y(0.15 + rnd() * 0.6), kind, got: false })
    w.nextItem = C.itemEveryPx[0] + rnd() * (C.itemEveryPx[1] - C.itemEveryPx[0])
    gap += 70
  }
  w.next = len + gap
}

/** Advances the world; returns false when the last life is gone. */
function step(w: World, dt: number, sfx: (s: Sfx) => void) {
  w.t += dt
  const boosted = w.boost > 0
  w.boost = Math.max(0, w.boost - dt)
  if (boosted && !w.boost) w.inv = Math.max(w.inv, 1) // time to land safely after a boost
  w.magnet = Math.max(0, w.magnet - dt)
  w.inv = Math.max(0, w.inv - dt)
  w.shake = Math.max(0, w.shake - dt)
  w.speed = Math.min(C.speedMax, C.speedStart + w.t * C.accel) * (w.boost > 0 ? C.boostMult : 1)
  if (w.lives < C.lives) {
    w.regen += dt
    if (w.regen >= regenSec(w)) {
      w.regen = 0
      w.lives++
      w.pops.push({ x: PX + PS / 2, y: w.y + PS + 10, t: 0, s: '+♥', c: '255, 90, 122' })
      sfx('regen')
    }
  }

  const dx = w.speed * dt
  w.dist += dx
  w.vy -= C.gravity * w.k * dt
  w.y += w.vy * dt
  if (w.y <= 0) {
    w.y = 0
    w.vy = 0
    w.jumps = 0
  }
  for (const o of w.obs) o.x -= dx
  for (const c of w.coins) c.x -= dx
  for (const i of w.items) i.x -= dx
  for (const p of w.pops) p.t += dt
  w.obs = w.obs.filter((o) => o.x + o.w > -20)
  w.coins = w.coins.filter((c) => c.x > -20 && !c.got)
  w.items = w.items.filter((i) => i.x > -20 && !i.got)
  w.pops = w.pops.filter((p) => p.t < 0.7)
  w.next -= dx
  if (w.next <= 0) spawn(w)

  const cx = PX + PS / 2
  const cy = w.y + PS / 2
  const pull = w.magnet > 0 || w.boost > 0
  for (const c of w.coins) {
    const ax = c.x - cx
    const ay = c.y - cy
    if (pull) {
      const d = Math.hypot(ax, ay)
      if (d < C.magnetRange && d > 1) {
        const m = Math.min(d, 620 * dt)
        c.x -= (ax / d) * m
        c.y -= (ay / d) * m
      }
    }
    if (Math.abs(c.x - cx) < 24 && Math.abs(c.y - cy) < 30) {
      c.got = true
      w.got++
      if (w.boost <= 0) w.dash = Math.min(1, w.dash + 1 / C.dashCoins)
      w.pops.push({ x: c.x, y: c.y, t: 0, s: '+1', c: '255, 201, 60' })
      sfx('coin')
    }
  }

  for (const i of w.items) {
    if (Math.abs(i.x - cx) > 30 || Math.abs(i.y - cy) > 36) continue
    i.got = true
    if (i.kind === 'bolt') {
      w.boost = C.boostSec
      w.pops.push({ x: i.x, y: i.y, t: 0, s: 'เร่งสปีด!', c: '255, 210, 31' })
    } else if (i.kind === 'magnet') {
      w.magnet = C.magnetSec
      w.pops.push({ x: i.x, y: i.y, t: 0, s: 'แม่เหล็ก!', c: '255, 120, 120' })
    } else if (w.lives < C.livesMax) {
      w.lives++
      w.regen = 0
      w.pops.push({ x: i.x, y: i.y, t: 0, s: '+♥', c: '255, 90, 122' })
    } else {
      w.got += C.heartCoins
      w.pops.push({ x: i.x, y: i.y, t: 0, s: '+' + C.heartCoins, c: '255, 201, 60' })
    }
    sfx(i.kind === 'heart' ? 'heart' : 'item')
  }

  for (const o of w.obs) {
    if (o.hit) continue
    if (!(PX + PS - 14 > o.x && PX + 14 < o.x + o.w && w.y + 6 < o.y + o.h && w.y + PS - 10 > o.y)) continue
    if (w.boost > 0) {
      o.hit = true
      o.x = -999 // smashed: gone on the next step
      w.got += C.smashCoins
      w.pops.push({ x: cx + 30, y: cy, t: 0, s: '+' + C.smashCoins, c: '255, 201, 60' })
      sfx('smash')
    } else if (w.inv <= 0) {
      o.hit = true
      w.lives--
      w.inv = C.invSec
      w.regen = 0
      w.shake = 0.3
      w.pops.push({ x: cx, y: w.y + PS + 10, t: 0, s: '-♥', c: '229, 72, 77' })
      sfx('hit')
      if (w.lives <= 0) return false
    }
  }
  return true
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function heart(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.beginPath()
  ctx.moveTo(cx, cy + s * 0.45)
  ctx.bezierCurveTo(cx - s * 0.8, cy - s * 0.05, cx - s * 0.45, cy - s * 0.65, cx, cy - s * 0.22)
  ctx.bezierCurveTo(cx + s * 0.45, cy - s * 0.65, cx + s * 0.8, cy - s * 0.05, cx, cy + s * 0.45)
  ctx.closePath()
}

function bolt(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  const p = [2, -9, -5, 1, -1, 1, -3, 9, 5, -2, 1, -2]
  ctx.beginPath()
  for (let i = 0; i < p.length; i += 2) ctx.lineTo(cx + p[i] * s, cy + p[i + 1] * s)
  ctx.closePath()
}

function magnet(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.lineWidth = 5 * s
  ctx.lineCap = 'butt'
  ctx.strokeStyle = '#e5484d'
  ctx.beginPath()
  ctx.moveTo(cx - 6 * s, cy + 7 * s)
  ctx.lineTo(cx - 6 * s, cy - 1 * s)
  ctx.arc(cx, cy - 1 * s, 6 * s, Math.PI, 0)
  ctx.lineTo(cx + 6 * s, cy + 7 * s)
  ctx.stroke()
  ctx.fillStyle = '#fff'
  ctx.fillRect(cx - 8.5 * s, cy + 4 * s, 5 * s, 3.5 * s)
  ctx.fillRect(cx + 3.5 * s, cy + 4 * s, 5 * s, 3.5 * s)
}

function sky(hour: number): [string, string, boolean] {
  if (hour >= 5 && hour < 7) return ['#ffc6a8', '#fff0dc', false]
  if (hour >= 7 && hour < 17) return ['#8fd0ff', '#e8f7ff', false]
  if (hour >= 17 && hour < 19) return ['#ff9a7a', '#ffd9a8', false]
  return ['#0d1a3a', '#2a3f6e', true]
}

function draw(ctx: CanvasRenderingContext2D, w: World) {
  const G = w.ground
  const [c1, c2, night] = sky(new Date().getHours())
  const g = ctx.createLinearGradient(0, 0, 0, G)
  g.addColorStop(0, c1)
  g.addColorStop(1, c2)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, w.h)

  ctx.save()
  if (w.shake > 0) ctx.translate(Math.sin(w.t * 90) * 5 * (w.shake / 0.3), 0)

  // sun or moon, and clouds drifting slowly
  ctx.fillStyle = night ? '#e8ecff' : '#fff6c9'
  ctx.beginPath()
  ctx.arc(W - 62, Math.min(92, G * 0.22), 22, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = night ? '#ffffff14' : '#ffffffcc'
  for (let i = 0; i < 4; i++) {
    const x = ((((i * 137 - w.dist * 0.05) % (W + 120)) + W + 120) % (W + 120)) - 60
    const y = 50 + ((i * 71) % Math.max(60, G * 0.45))
    rr(ctx, x, y, 58 + (i % 2) * 20, 18, 9)
    ctx.fill()
    rr(ctx, x + 14, y - 9, 30, 18, 9)
    ctx.fill()
  }

  // two layers of hills drifting at different speeds
  const hill = (off: number, base: number, amp: number, len: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, G)
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, base - Math.sin((x + off) / len) * amp - Math.sin((x + off) / (len * 0.37)) * amp * 0.3)
    ctx.lineTo(W, G)
    ctx.fill()
  }
  hill(w.dist * 0.12, G - 48, 24, 70, night ? '#1d3358' : '#9bd8a4')
  hill(w.dist * 0.3, G - 24, 14, 46, night ? '#1a4a3c' : '#5fbf78')

  ctx.fillStyle = night ? '#16402f' : '#3fa35f'
  ctx.fillRect(-10, G, W + 20, w.h - G)
  ctx.fillStyle = night ? '#0f2e22' : '#2f8a4d'
  ctx.fillRect(-10, G, W + 20, 4)
  ctx.fillStyle = night ? '#1f5a43' : '#63c07f'
  for (let x = -(w.dist % 46); x < W; x += 46) ctx.fillRect(x, G + 16, 18, 3)

  // speed streaks while boosted
  if (w.boost > 0) {
    ctx.fillStyle = '#ffffff99'
    for (let i = 0; i < 9; i++) {
      const x = W - ((w.dist * 2.2 + i * 97) % (W + 80))
      ctx.fillRect(x, 40 + ((i * 53) % Math.max(40, G - 70)), 46, 2.5)
    }
  }

  // shadow under the partner shrinks as it rises
  const sh = Math.max(0.3, 1 - w.y / (220 * w.k))
  ctx.fillStyle = '#0003'
  ctx.beginPath()
  ctx.ellipse(PX + PS / 2, G + 3, 18 * sh, 4 * sh, 0, 0, Math.PI * 2)
  ctx.fill()

  for (const o of w.obs) {
    const top = G - o.y - o.h
    ctx.globalAlpha = o.hit ? 0.35 : 1
    if (o.kind === 0) {
      ctx.fillStyle = '#7d8794'
      rr(ctx, o.x, top, o.w, o.h, 8)
      ctx.fill()
      ctx.fillStyle = '#a9b2bd'
      rr(ctx, o.x + 4, top + 4, o.w * 0.45, o.h * 0.3, 4)
      ctx.fill()
    } else if (o.kind === 1) {
      ctx.fillStyle = '#8a5a3a'
      rr(ctx, o.x, top, o.w, o.h, 4)
      ctx.fill()
      ctx.fillStyle = '#c99a6b'
      rr(ctx, o.x - 2, top - 3, o.w + 4, 8, 4)
      ctx.fill()
    } else {
      const cx = o.x + o.w / 2
      const cy = top + o.h / 2 + Math.sin(w.t * 3 + o.x / 50) * 2
      ctx.fillStyle = '#5a4a78'
      ctx.beginPath()
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + w.t
        const r = i % 2 ? 11 : 18
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
      }
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#8f7bb8'
      ctx.beginPath()
      ctx.arc(cx, cy, 8, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1

  for (const c of w.coins) {
    const y = G - c.y + Math.sin(w.t * 6 + c.x / 30) * 2
    ctx.fillStyle = '#ffc93c'
    ctx.strokeStyle = '#d99a00'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(c.x, y, 8, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#fff6'
    ctx.beginPath()
    ctx.arc(c.x - 2.5, y - 2.5, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }

  for (const i of w.items) {
    const y = G - i.y + Math.sin(w.t * 4 + i.x / 40) * 4
    const col = i.kind === 'bolt' ? '#2b7fff' : i.kind === 'magnet' ? '#ffffff' : '#ffe3ea'
    ctx.fillStyle = col + '55'
    ctx.beginPath()
    ctx.arc(i.x, y, 19 + Math.sin(w.t * 8) * 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = col
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(i.x, y, 14, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    if (i.kind === 'bolt') {
      ctx.fillStyle = '#ffd21f'
      bolt(ctx, i.x, y, 1)
      ctx.fill()
    } else if (i.kind === 'magnet') magnet(ctx, i.x, y - 1, 0.95)
    else {
      ctx.fillStyle = '#ff5a7a'
      heart(ctx, i.x, y + 1, 15)
      ctx.fill()
    }
  }

  ctx.font = '600 13px Mitr, sans-serif'
  ctx.textAlign = 'center'
  for (const p of w.pops) {
    ctx.fillStyle = `rgba(${p.c}, ${1 - p.t / 0.7})`
    ctx.fillText(p.s, p.x, G - p.y - 12 - p.t * 50)
  }
  ctx.restore()

  // lives: a lost heart fills back up as it regrows
  for (let i = 0; i < Math.max(C.lives, w.lives); i++) {
    const x = 20 + i * 24
    heart(ctx, x, 20, 20)
    ctx.fillStyle = '#00000033'
    ctx.fill()
    const fill = i < w.lives ? 1 : i === w.lives ? w.regen / regenSec(w) : 0
    if (fill > 0) {
      ctx.save()
      heart(ctx, x, 20, 20)
      ctx.clip()
      ctx.fillStyle = i >= C.lives ? '#ffc93c' : i < w.lives ? '#ff5a7a' : '#ffb3c2'
      ctx.fillRect(x - 12, 30 - 20 * fill, 24, 20 * fill)
      ctx.restore()
    }
    heart(ctx, x, 20, 20)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }

  // running pick-ups, each with the time it has left
  let ty = 12
  const timer = (left: number, total: number, color: string, icon: () => void) => {
    ctx.fillStyle = '#00000040'
    rr(ctx, W - 96, ty, 86, 18, 9)
    ctx.fill()
    ctx.fillStyle = color
    rr(ctx, W - 72, ty + 5, 56 * Math.max(0.03, left / total), 8, 4)
    ctx.fill()
    icon()
    ty += 23
  }
  if (w.boost > 0)
    timer(w.boost, C.boostSec, '#ffd21f', () => {
      ctx.fillStyle = '#ffd21f'
      bolt(ctx, W - 84, ty + 9, 0.8)
      ctx.fill()
    })
  if (w.magnet > 0) timer(w.magnet, C.magnetSec, '#ff7878', () => magnet(ctx, W - 84, ty + 8, 0.7))
}

export default function Runner({ open, onClose }: { open: boolean; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const [phase, setPhase] = useState<'ready' | 'play' | 'over'>('ready')
  const [hud, setHud] = useState({ got: 0, m: 0 })
  const [reward, setReward] = useState<RunReward | null>(null)
  const [note, setNote] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const mon = useRef<HTMLDivElement>(null)
  const dashBtn = useRef<HTMLButtonElement>(null)
  const dashFill = useRef<HTMLElement>(null)
  const world = useRef<World>(fresh(300))
  const quit = useRef(false) // set by the stop button: the run ends at the next frame and pays what it earned
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const [field, setField] = useState({ s: 1, h: 300 })
  const scale = field.s

  // The field takes all the height the panel below does not need: nearly the whole screen during a run.
  useEffect(() => {
    if (!open) return
    const fit = () => {
      const s = Math.min(document.documentElement.clientWidth, 560) / W
      const avail = window.innerHeight - 64 - (phase === 'play' ? 112 : 300)
      const h = Math.round(Math.max(230, Math.min(760, avail / s)))
      Object.assign(world.current, geom(h))
      setField({ s, h })
      const c = canvas.current
      if (!c) return
      const dpr = Math.min(3, window.devicePixelRatio || 1)
      c.width = Math.round(W * s * dpr)
      c.height = Math.round(h * s * dpr)
      const ctx = c.getContext('2d')!
      ctx.setTransform(s * dpr, 0, 0, s * dpr, 0, 0)
      draw(ctx, world.current)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open, phase])

  useEffect(() => {
    if (open) {
      world.current = fresh(world.current.h)
      setPhase('ready')
      setHud({ got: 0, m: 0 })
      setReward(null)
      setNote('')
    }
  }, [open])

  const place = useCallback(
    (w: World) => {
      const el = mon.current
      if (!el) return
      const tilt = w.y > 0 ? Math.max(-14, Math.min(14, -w.vy / (45 * w.k))) : 0
      el.style.transform = `translate(${PX * scale}px, ${-(FLOOR + w.y) * scale}px) rotate(${tilt}deg)`
      el.style.opacity = w.inv > 0 && w.boost <= 0 && w.lives > 0 && Math.floor(w.t * 14) % 2 ? '0.3' : '1'
      el.style.filter = w.boost > 0 ? 'drop-shadow(0 0 6px #ffd21f) brightness(1.15)' : ''
      if (dashFill.current) dashFill.current.style.width = w.dash * 100 + '%'
      dashBtn.current?.classList.toggle('full', w.dash >= 1)
    },
    [scale],
  )

  useEffect(() => {
    place(world.current)
  }, [place, phase, field])

  // the game loop
  useEffect(() => {
    if (!open || phase !== 'play') return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = performance.now()
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__run = world // lets a test script watch the game
    let hudAt = 0
    let coinAt = 0
    const sfx = (s: Sfx) => {
      if (s === 'coin') {
        if (last - coinAt < 55) return
        coinAt = last
        beep(1320, 0.05, 'square', 0.03)
      } else if (s === 'item') chime([784, 1046, 1319], 60, 'square')
      else if (s === 'heart' || s === 'regen') chime([659, 988], 90, 'sine')
      else if (s === 'smash') beep(220, 0.08, 'square', 0.05)
      else beep(160, 0.25, 'sawtooth', 0.05)
    }
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = world.current
      const alive = step(w, dt, sfx) && !quit.current
      draw(ctx, w)
      place(w)
      if (now - hudAt > 120) {
        hudAt = now
        setHud({ got: w.got, m: Math.floor(w.dist / C.pxPerMeter) })
      }
      if (!alive) {
        const meters = Math.floor(w.dist / C.pxPerMeter)
        setHud({ got: w.got, m: meters })
        const r = A.runnerResult(w.got, meters)
        setReward(r)
        if (r?.best && meters >= C.minMeters) chime([659, 784, 1046])
        setPhase('over')
        return
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [open, phase, place])

  const start = () => {
    const why = E.canTrain(m)
    if (why) return setNote(line(why, m.bond))
    world.current = fresh(world.current.h)
    setHud({ got: 0, m: 0 })
    setReward(null)
    setNote('')
    quit.current = false
    setPhase('play')
  }

  const jump = useCallback(() => {
    if (phaseRef.current !== 'play') return
    const w = world.current
    if (w.jumps >= C.jumps.length) return
    w.vy = C.jumps[w.jumps] * w.k
    w.jumps++
    if (w.y <= 0) w.y = 0.01
    beep(440 + w.jumps * 120, 0.06, 'sine', 0.04)
  }, [])

  /** Spends a full gauge on a short boost: faster, smashing obstacles, pulling coins in. */
  const dash = useCallback(() => {
    const w = world.current
    if (phaseRef.current !== 'play' || w.dash < 1) return
    w.dash = 0
    w.boost = Math.max(w.boost, C.dashSec)
    w.pops.push({ x: PX + PS / 2, y: w.y + PS + 10, t: 0, s: 'พุ่ง!', c: '255, 210, 31' })
    chime([523, 784, 1175], 50, 'square')
  }, [])

  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault()
        jump()
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') dash()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, jump, dash])

  if (!open) return null
  const left = runnerLeft(g.trainer)

  return (
    <div className="runner" role="dialog" aria-label="มินิเกมวิ่งเก็บเหรียญ">
      <div className="runtop">
        <span className="runstat">
          <Coin n={hud.got} />
        </span>
        <span className="runstat">{hud.m} ม.</span>
        <span className="runstat sub">สถิติ {Math.max(g.trainer.runner.best, phase === 'over' ? hud.m : 0)} ม.</span>
        {phase === 'play' ? (
          <button className="stopbtn" onClick={() => (quit.current = true)}>
            หยุดวิ่ง
          </button>
        ) : (
          <button className="x" onClick={onClose} aria-label="ปิด">
            ×
          </button>
        )}
      </div>

      <div
        className="runfield"
        style={{ width: W * scale, height: field.h * scale }}
        onPointerDown={(e) => {
          e.preventDefault()
          jump()
        }}
      >
        <canvas ref={canvas} style={{ width: W * scale, height: field.h * scale }} />
        <div ref={mon} className="runmon" style={{ width: PS * scale, height: PS * scale }}>
          <Sprite id={m.sp} shiny={m.shiny} rar={m.rar} />
        </div>
      </div>

      <div className="runpanel">
        {phase === 'play' && (
          <button
            ref={dashBtn}
            className="spbtn"
            style={{ ['--c' as string]: '#ffb81c' }}
            onPointerDown={(e) => {
              e.preventDefault()
              dash()
            }}
          >
            <i ref={dashFill} />
            <span>พุ่ง! (เก็บเหรียญเพื่อชาร์จ)</span>
          </button>
        )}

        {phase === 'ready' && (
          <>
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
              เริ่มวิ่ง!
            </button>
            <button className="btn ghost" onClick={onClose}>
              กลับ
            </button>
            <ul className="runhelp">
              <li>
                <b>กระโดด {C.jumps.length} ชั้น</b> แตะสนาม แล้วแตะซ้ำกลางอากาศเพื่อขึ้นไปเก็บเหรียญถึงขอบจอ
              </li>
              <li>
                <b>{C.lives} ชีวิต</b> ชนแล้วเสีย 1 ดวง ถ้าไม่ชนอีก {C.regenSec} วินาที หัวใจจะงอกคืน (ยิ่งวิ่งไกลยิ่งงอกช้า)
              </li>
              <li>
                <b>สายฟ้า</b> เร่งสปีดและพุ่งชนสิ่งกีดขวางแตก · <b>แม่เหล็ก</b> ดูดเหรียญ · <b>หัวใจ</b> คืนชีวิต เก็บตอนเต็มได้หัวใจทองสะสมถึง {C.livesMax} ดวง
              </li>
              <li>
                <b>ปุ่มพุ่ง</b> เก็บครบ {C.dashCoins} เหรียญเกจเต็ม กดแล้วพุ่งทะลุทุกอย่าง {C.dashSec} วินาที เก็บไว้ใช้ตอนคับขันได้
              </li>
            </ul>
            <p className="hint">
              เก็บ {C.collectPerCoin} เหรียญในเกม = 1 เหรียญจริง · วันนี้รับได้อีก {left} · ใช้พลังงาน {C.energy} และความอิ่ม {C.hunger} ต่อรอบ
            </p>
          </>
        )}

        {phase === 'over' && reward && (
          <>
            <p className="result">
              วิ่งได้ <b>{hud.m} ม.</b> · เก็บได้ <b>{reward.collected}</b>
              {reward.best && hud.m >= C.minMeters ? ' · สถิติใหม่!' : ''}
            </p>
            <ul className="loot">
              <li>
                <span>เหรียญ{reward.capped ? ` (ครบโควตาวันนี้ ${C.coinsPerDay})` : ` (${C.collectPerCoin} ต่อ 1)`}</span>
                <b>
                  <Coin n={reward.coins} />
                </b>
              </li>
              <li>
                <span>EXP</span>
                <b>+{reward.exp}</b>
              </li>
              <li>
                <span>ความอึด · ความสนิท</span>
                <b>
                  +{reward.sta} · +{reward.bond}
                </b>
              </li>
            </ul>
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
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
