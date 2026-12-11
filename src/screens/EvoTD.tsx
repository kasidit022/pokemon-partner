import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import * as V from '../engine/evotd'
import * as DF from '../engine/defense'
import { typeMult } from '../engine/boss'
import * as A from '../actions'
import { TYPE_COLOR, line } from '../engine/lines'
import { beep, chime, stillUrl } from '../media'
import { Coin, Thumb } from '../components/common'

// Evo TD, after Element TD and Green TD: towers go on any free cell of the grid and the wild pokemon walk the shortest way
// around them, so the towers make the maze. Every tower is a pokemon line: buy the first stage, evolve it with gold, then star it up.
const K = T.EVOTD
const CELL = K.cell
const W = K.cols * CELL
const H = K.rows * CELL
const SAVE = 'pp-evotd'
const center = (c: number, r: number) => ({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 })

type Tw = { c: number; r: number; line: V.Line; stage: number; stars: number; st: V.TwStats; cd: number; face: number; kills: number }
type En = {
  id: number
  sp: number
  types: string[]
  boss: boolean
  fly: boolean
  hp: number
  max: number
  speed: number
  x: number
  y: number
  tx: number
  ty: number
  slow: number
  slowT: number
  poison: number
  poisonT: number
  stun: number
  curse: number
  curseT: number
  gold: number
  alive: boolean
  flash: number
  face: number
  prog: number
}
type Bul = { x: number; y: number; to: En; tw: Tw; c: string; dmg: number }
type Fx = { x: number; y: number; t: number; s: string; c: string; pts?: [number, number][]; ring?: number }
export type EWorld = {
  wave: number
  lives: number
  gold: number
  towers: Tw[]
  ens: En[]
  buls: Bul[]
  fx: Fx[]
  queue: V.EFoe[]
  spawn: number
  inWave: boolean
  t: number
  kills: number
  wait: number
  over: boolean
  cleared: number
  next: number
  field: number[]
  bonus: Record<string, number>
}
type Snap = { wave: number; lives: number; gold: number; kills: number; towers: { c: number; r: number; key: string; stage: number; stars: number }[] }

const towerAt = (w: EWorld, c: number, r: number) => w.towers.find((t) => t.c === c && t.r === r)
const cellOf = (x: number, y: number) => ({ c: Math.max(0, Math.min(K.cols - 1, Math.floor(x / CELL))), r: Math.max(0, Math.min(K.rows - 1, Math.floor(y / CELL))) })
const idx = (c: number, r: number) => r * K.cols + c

export function freshEvo(bonus: Record<string, number> = {}): EWorld {
  const w: EWorld = { wave: 1, lives: K.lives, gold: K.gold, towers: [], ens: [], buls: [], fx: [], queue: [], spawn: 0, inWave: false, t: 0, kills: 0, wait: -1, over: false, cleared: 0, next: 1, field: [], bonus }
  w.field = V.flowField(() => false)
  return w
}
/** Whether a tower may go on this cell: free, not under a walking enemy, and the way through stays open for everyone. */
export function canBuild(w: EWorld, c: number, r: number) {
  if (towerAt(w, c, r) || (c === V.SPAWN.c && r === V.SPAWN.r) || (c === V.EXIT.c && r === V.EXIT.r)) return false
  for (const e of w.ens) {
    if (!e.alive || e.fly) continue
    const a = cellOf(e.x, e.y)
    const b = cellOf(e.tx, e.ty)
    if ((a.c === c && a.r === r) || (b.c === c && b.r === r)) return false
  }
  const f = V.flowField((x, y) => (x === c && y === r) || !!towerAt(w, x, y))
  if (f[idx(V.SPAWN.c, V.SPAWN.r)] === Infinity) return false
  for (const e of w.ens) {
    if (!e.alive || e.fly || e.y < 0) continue
    const a = cellOf(e.x, e.y)
    if (f[idx(a.c, a.r)] === Infinity) return false
  }
  return true
}
export function build(w: EWorld, c: number, r: number, key: string) {
  const l = V.lineOf(key)
  const cost = V.stageCost(l, 0)
  if (w.gold < cost || !canBuild(w, c, r)) return false
  w.gold -= cost
  w.towers.push({ c, r, line: l, stage: 0, stars: 0, st: V.towerStats(l, 0, 0, w.bonus[key] ?? 1), cd: 0.3, face: 1, kills: 0 })
  w.field = V.flowField((x, y) => !!towerAt(w, x, y))
  return true
}
const maxStage = (t: Tw) => t.line.ids.length - 1
/** Evolves the tower, or once it is fully grown adds a star. */
export function grow(w: EWorld, t: Tw) {
  const evo = t.stage < maxStage(t)
  if (!evo && t.stars >= K.maxStars) return false
  const cost = evo ? V.stageCost(t.line, t.stage + 1) : V.starCost(t.stars)
  if (w.gold < cost) return false
  w.gold -= cost
  if (evo) t.stage++
  else t.stars++
  t.st = V.towerStats(t.line, t.stage, t.stars, w.bonus[t.line.key] ?? 1)
  return true
}
export const growCost = (t: Tw) => (t.stage < maxStage(t) ? V.stageCost(t.line, t.stage + 1) : t.stars >= K.maxStars ? Infinity : V.starCost(t.stars))
function sell(w: EWorld, t: Tw) {
  w.gold += Math.round(V.towerSpent(t.line, t.stage, t.stars) * K.sellBack)
  w.towers = w.towers.filter((x) => x !== t)
  w.field = V.flowField((x, y) => !!towerAt(w, x, y))
}
export function startEvoWave(w: EWorld) {
  if (w.inWave || w.over) return
  w.queue = V.waveOf(w.wave)
  w.inWave = true
  w.spawn = 0.3
  w.wait = -1
}

type Sfx = 'kill' | 'leak' | 'clear' | 'boss'

function hit(w: EWorld, tw: Tw | null, e: En, dmg: number, sfx: (s: Sfx) => void) {
  if (!e.alive) return
  e.hp -= dmg * (e.curseT > 0 ? 1 + e.curse : 1)
  e.flash = 0.08
  if (e.hp > 0) return
  e.alive = false
  w.gold += e.gold
  w.kills++
  if (tw) tw.kills++
  w.fx.push({ x: e.x, y: e.y - 14, t: 0, s: '+' + e.gold, c: '#ffd23f' })
  sfx('kill')
}
function land(w: EWorld, b: Bul, sfx: (s: Sfx) => void) {
  const e = b.to
  const st = b.tw.st
  const st3 = b.tw.stage
  const mult = (k: En) => typeMult(st.type, k.types) * (st.eff === 'air' && k.fly ? 2 : 1) * (st.eff === 'dragon' && k.boss ? 2 : 1)
  let dmg = b.dmg * mult(e)
  if (st.eff === 'snipe' && Math.random() < K.crit[0]) {
    dmg *= K.crit[1]
    w.fx.push({ x: e.x, y: e.y - 22, t: 0, s: 'คริ!', c: '#ff7ad9' })
  }
  hit(w, b.tw, e, dmg, sfx)
  if (st.eff === 'splash') {
    const R = K.splash[0] * (1 + st3 * 0.25)
    w.fx.push({ x: e.x, y: e.y, t: 0, s: '', c: b.c, ring: R })
    for (const o of w.ens) if (o !== e && o.alive && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < R * R) hit(w, b.tw, o, b.dmg * K.splash[1] * mult(o), sfx)
  } else if (st.eff === 'slow') {
    const f = K.slow[0] - st3 * 0.1
    e.slow = e.boss ? (1 + f) / 2 : f
    e.slowT = K.slow[1]
  } else if (st.eff === 'chain') {
    const pts: [number, number][] = [[e.x, e.y]]
    let from = e
    const done = new Set([e])
    for (let i = 0; i < K.chain[st3]; i++) {
      let best: En | null = null
      let bd = 80 * 80
      for (const o of w.ens) {
        if (!o.alive || done.has(o)) continue
        const d = (o.x - from.x) ** 2 + (o.y - from.y) ** 2
        if (d < bd) {
          bd = d
          best = o
        }
      }
      if (!best) break
      done.add(best)
      pts.push([best.x, best.y])
      hit(w, b.tw, best, b.dmg * 0.6 * mult(best), sfx)
      from = best
    }
    if (pts.length > 1) w.fx.push({ x: 0, y: 0, t: 0, s: '', c: '#ffe14d', pts })
  } else if (st.eff === 'poison') {
    e.poison = Math.max(e.poison, b.dmg * K.poison[0] * mult(e))
    e.poisonT = K.poison[1]
  } else if (st.eff === 'stun' && !e.boss && Math.random() < K.stun[0] + st3 * 0.05) e.stun = K.stun[1]
  else if (st.eff === 'curse') {
    e.curse = Math.max(e.curseT > 0 ? e.curse : 0, K.curse[st3])
    e.curseT = K.curseSec
  }
}

/** Where a walking enemy heads next: the neighbouring cell nearer the exit. */
function nextStep(w: EWorld, e: En) {
  if (e.fly) {
    const x = center(V.EXIT.c, 0).x
    e.tx = x
    e.ty = H + 30
    return
  }
  if (e.y < 0) {
    const p = center(V.SPAWN.c, V.SPAWN.r)
    e.tx = p.x
    e.ty = p.y
    return
  }
  const { c, r } = cellOf(e.x, e.y)
  if (c === V.EXIT.c && r === V.EXIT.r) {
    e.tx = e.x
    e.ty = H + 30
    return
  }
  let best = w.field[idx(c, r)]
  let to = { c, r }
  for (const [dc, dr] of [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1],
  ]) {
    const nc = c + dc
    const nr = r + dr
    if (nc < 0 || nr < 0 || nc >= K.cols || nr >= K.rows) continue
    const v = w.field[idx(nc, nr)]
    if (v < best) {
      best = v
      to = { c: nc, r: nr }
    }
  }
  const p = center(to.c, to.r)
  e.tx = p.x
  e.ty = p.y
}

export function stepEvo(w: EWorld, dt: number, sfx: (s: Sfx) => void, onClear: (wave: number) => void) {
  if (w.over) return
  w.t += dt
  if (w.wait > 0) {
    w.wait -= dt
    if (w.wait <= 0) startEvoWave(w)
  }
  if (w.inWave && w.queue.length) {
    w.spawn -= dt
    if (w.spawn <= 0) {
      const f = w.queue.shift()!
      const st = V.efoeStats(f, w.wave)
      const x = center(V.SPAWN.c, 0).x
      const e: En = { id: w.next++, sp: f.sp, types: E.sp(f.sp).types, boss: f.boss, fly: f.fly, hp: st.hp, max: st.hp, speed: st.speed, x, y: -20, tx: x, ty: 0, slow: 1, slowT: 0, poison: 0, poisonT: 0, stun: 0, curse: 0, curseT: 0, gold: st.gold, alive: true, flash: 0, face: 1, prog: 0 }
      nextStep(w, e)
      w.ens.push(e)
      if (f.boss) sfx('boss')
      w.spawn = f.fly ? 0.7 : 0.9
    }
  }
  for (const e of w.ens) {
    if (!e.alive) continue
    if (e.flash > 0) e.flash -= dt
    if (e.curseT > 0) e.curseT -= dt
    if (e.poisonT > 0) {
      e.poisonT -= dt
      hit(w, null, e, e.poison * dt, sfx)
      if (!e.alive) continue
    }
    if (e.stun > 0) {
      e.stun -= dt
      continue
    }
    if (e.slowT > 0) e.slowT -= dt
    let go = e.speed * (e.slowT > 0 ? e.slow : 1) * dt
    for (let k = 0; k < 3 && go > 0; k++) {
      const dx = e.tx - e.x
      const dy = e.ty - e.y
      const d = Math.hypot(dx, dy)
      if (d <= go) {
        e.x = e.tx
        e.y = e.ty
        go -= d
        nextStep(w, e)
      } else {
        e.x += (dx / d) * go
        e.y += (dy / d) * go
        if (Math.abs(dx) > 1) e.face = dx > 0 ? -1 : 1
        go = 0
      }
    }
    // how far along: the fewer steps left, the further
    const cl = cellOf(e.x, e.y)
    e.prog = e.fly ? -(H - e.y) / CELL : e.y < 0 ? -999 : -w.field[idx(cl.c, cl.r)]
    if (e.y > H + 10) {
      e.alive = false
      w.lives -= e.boss ? 5 : 1
      sfx('leak')
    }
  }
  for (const tw of w.towers) {
    if (tw.st.eff === 'wall') continue
    tw.cd -= dt
    if (tw.cd > 0) continue
    const p = center(tw.c, tw.r)
    let best: En | null = null
    for (const e of w.ens) {
      if (!e.alive || e.y < -5 || (e.x - p.x) ** 2 + (e.y - p.y) ** 2 > tw.st.range ** 2) continue
      if (!best || e.prog > best.prog) best = e
    }
    if (!best) continue
    tw.cd = tw.st.every
    tw.face = best.x > p.x ? -1 : 1
    w.buls.push({ x: p.x, y: p.y - 6, to: best, tw, c: TYPE_COLOR[tw.st.type] ?? '#fff', dmg: tw.st.dmg })
  }
  for (const b of w.buls) {
    const dx = b.to.x - b.x
    const dy = b.to.y - b.y
    const d = Math.hypot(dx, dy)
    const s = 560 * dt
    if (d <= s + 6) {
      if (b.to.alive) land(w, b, sfx)
      b.dmg = -1
    } else {
      b.x += (dx / d) * s
      b.y += (dy / d) * s
    }
  }
  w.buls = w.buls.filter((b) => b.dmg >= 0 && b.to.alive)
  w.ens = w.ens.filter((e) => e.alive)
  for (const f of w.fx) f.t += dt
  w.fx = w.fx.filter((f) => f.t < 0.7)
  if (w.lives <= 0) {
    w.lives = 0
    w.over = true
    return
  }
  if (w.inWave && !w.queue.length && !w.ens.length) {
    w.inWave = false
    const interest = V.interestOf(w.gold, w.wave)
    w.gold += V.evoWaveGold(w.wave) + interest
    w.fx.push({ x: W / 2, y: H / 2 + 22, t: 0, s: `ดอกเบี้ย +${interest}`, c: '#9ff' })
    w.cleared = w.wave
    onClear(w.wave)
    sfx('clear')
    w.wave++
  }
}

/* ---------- drawing ---------- */
const imgs = new Map<number, HTMLImageElement>()
function img(id: number) {
  let i = imgs.get(id)
  if (!i) {
    i = new Image()
    i.src = stillUrl(id)
    imgs.set(id, i)
  }
  return i
}
function sprite(ctx: CanvasRenderingContext2D, id: number, x: number, y: number, s: number, face: number, color: string) {
  const im = img(id)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(face, 1)
  if (im.complete && im.naturalWidth) ctx.drawImage(im, -s / 2, -s / 2, s, s)
  else {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(0, 0, s / 4, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
/** The way the walkers will go from the entrance, cell by cell. */
function route(w: EWorld) {
  const out: [number, number][] = []
  let c = V.SPAWN.c
  let r = V.SPAWN.r
  for (let i = 0; i < K.cols * K.rows && w.field[idx(c, r)] > 0; i++) {
    out.push([c, r])
    let best = w.field[idx(c, r)]
    let nc = c
    let nr = r
    for (const [dc, dr] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
    ]) {
      const a = c + dc
      const b = r + dr
      if (a < 0 || b < 0 || a >= K.cols || b >= K.rows) continue
      if (w.field[idx(a, b)] < best) {
        best = w.field[idx(a, b)]
        nc = a
        nr = b
      }
    }
    if (nc === c && nr === r) break
    c = nc
    r = nr
  }
  out.push([c, r])
  return out
}
function draw(ctx: CanvasRenderingContext2D, w: EWorld, sel: { c: number; r: number } | null, font: string) {
  ctx.fillStyle = '#7fb866'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(0,0,0,.08)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let c = 1; c < K.cols; c++) {
    ctx.moveTo(c * CELL, 0)
    ctx.lineTo(c * CELL, H)
  }
  for (let r = 1; r < K.rows; r++) {
    ctx.moveTo(0, r * CELL)
    ctx.lineTo(W, r * CELL)
  }
  ctx.stroke()
  // entrance, exit and the way the walkers will take
  const sp0 = center(V.SPAWN.c, V.SPAWN.r)
  const ex = center(V.EXIT.c, V.EXIT.r)
  ctx.fillStyle = 'rgba(120,60,200,.35)'
  ctx.fillRect(sp0.x - CELL / 2, sp0.y - CELL / 2, CELL, CELL)
  ctx.fillStyle = 'rgba(229,72,77,.5)'
  ctx.fillRect(ex.x - CELL / 2, ex.y - CELL / 2, CELL, CELL)
  const path = route(w)
  ctx.strokeStyle = 'rgba(255,240,200,.55)'
  ctx.lineWidth = 6
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  path.forEach(([c, r], i) => {
    const p = center(c, r)
    if (i) ctx.lineTo(p.x, p.y)
    else ctx.moveTo(p.x, p.y)
  })
  ctx.stroke()
  // the selected cell
  if (sel) {
    const t = towerAt(w, sel.c, sel.r)
    const p = center(sel.c, sel.r)
    if (t && t.st.range) {
      ctx.fillStyle = 'rgba(255,255,255,.15)'
      ctx.strokeStyle = 'rgba(255,255,255,.8)'
      ctx.beginPath()
      ctx.arc(p.x, p.y, t.st.range, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.strokeStyle = '#ffe14d'
    ctx.lineWidth = 2.5
    ctx.strokeRect(sel.c * CELL + 1, sel.r * CELL + 1, CELL - 2, CELL - 2)
  }
  // towers
  for (const t of w.towers) {
    const p = center(t.c, t.r)
    ctx.fillStyle = t.st.eff === 'wall' ? 'rgba(80,110,160,.55)' : 'rgba(70,50,30,.4)'
    ctx.fillRect(t.c * CELL + 2, t.r * CELL + 2, CELL - 4, CELL - 4)
    sprite(ctx, t.st.id, p.x, p.y - 2, 30 + t.stage * 6, t.face, TYPE_COLOR[t.st.type])
    if (t.stars) {
      ctx.fillStyle = '#ffd23f'
      ctx.font = `700 8px ${font}`
      ctx.textAlign = 'center'
      ctx.fillText('★'.repeat(t.stars), p.x, t.r * CELL + CELL - 2)
    }
  }
  // walkers
  for (const e of w.ens) {
    const s = e.boss ? 56 : 30
    if (!e.fly) {
      ctx.fillStyle = 'rgba(0,0,0,.2)'
      ctx.beginPath()
      ctx.ellipse(e.x, e.y + s * 0.3, s * 0.3, s * 0.1, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.save()
    if (e.flash > 0) ctx.filter = 'brightness(2)'
    else if (e.curseT > 0) ctx.filter = 'hue-rotate(260deg) brightness(.8)'
    else if (e.slowT > 0) ctx.filter = 'hue-rotate(160deg) saturate(.6)'
    else if (e.poisonT > 0) ctx.filter = 'hue-rotate(250deg)'
    sprite(ctx, e.sp, e.x, e.y - (e.fly ? 10 : s * 0.15), s, e.face, '#ccc')
    ctx.restore()
    const bw = e.boss ? 44 : 22
    ctx.fillStyle = 'rgba(0,0,0,.5)'
    ctx.fillRect(e.x - bw / 2, e.y - s * 0.65 - (e.fly ? 8 : 0), bw, 3.5)
    ctx.fillStyle = e.boss ? '#ff4d6d' : '#ffb347'
    ctx.fillRect(e.x - bw / 2, e.y - s * 0.65 - (e.fly ? 8 : 0), bw * Math.max(0, e.hp / e.max), 3.5)
  }
  for (const b of w.buls) {
    ctx.fillStyle = b.c
    ctx.beginPath()
    ctx.arc(b.x, b.y, 3.5 + b.tw.stage, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.textAlign = 'center'
  for (const f of w.fx) {
    ctx.globalAlpha = 1 - f.t / 0.7
    if (f.pts) {
      ctx.strokeStyle = f.c
      ctx.lineWidth = 3
      ctx.beginPath()
      f.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + (Math.random() - 0.5) * 6, y) : ctx.moveTo(x, y)))
      ctx.stroke()
    } else if (f.ring) {
      ctx.strokeStyle = f.c
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(f.x, f.y, f.ring * (0.4 + f.t), 0, Math.PI * 2)
      ctx.stroke()
    } else {
      ctx.font = `700 11px ${font}`
      ctx.strokeStyle = 'rgba(0,0,0,.6)'
      ctx.lineWidth = 3
      ctx.fillStyle = f.c
      ctx.strokeText(f.s, f.x, f.y - f.t * 24)
      ctx.fillText(f.s, f.x, f.y - f.t * 24)
    }
  }
  ctx.globalAlpha = 1
  ctx.textAlign = 'left'
  ctx.font = `700 13px ${font}`
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(0,0,0,.55)'
  ctx.fillStyle = '#fff'
  const kind = w.wave % K.bossEvery === 0 ? ' (บอส!)' : w.wave % K.flyEvery === 0 ? ' (ตัวบิน ข้ามเขาวงกต!)' : ''
  const txt = `ด่าน ${w.wave}${kind} · ❤ ${w.lives} · 💰 ${w.gold}`
  ctx.strokeText(txt, 6, H - 8)
  ctx.fillText(txt, 6, H - 8)
}

/* ---------- the screen ---------- */
type Phase = 'ready' | 'play' | 'over'
const loadSnap = (): Snap | null => {
  try {
    return JSON.parse(localStorage.getItem(SAVE) || 'null')
  } catch {
    return null
  }
}

export default function EvoTD({ open, onClose }: { open: boolean; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const [phase, setPhase] = useState<Phase>('ready')
  const [sel, setSel] = useState<{ c: number; r: number } | null>(null)
  const [speed, setSpeed] = useState(1)
  const [auto, setAuto] = useState(false)
  const [, setTick] = useState(0)
  const [note, setNote] = useState('')
  const [earned, setEarned] = useState({ coins: 0, candy: 0, packs: 0 })
  const [scale, setScale] = useState(1)
  const [snap, setSnap] = useState<Snap | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useRef<EWorld | null>(null)
  const selRef = useRef(sel)
  const speedRef = useRef(1)
  const autoRef = useRef(false)
  selRef.current = sel
  speedRef.current = speed
  autoRef.current = auto

  useEffect(() => {
    if (!open) return
    setPhase('ready')
    setSel(null)
    setNote('')
    setSnap(loadSnap())
  }, [open])

  useEffect(() => {
    if (!open || phase !== 'play') return
    const fit = () => {
      const s = Math.min(Math.min(document.documentElement.clientWidth, 560) / W, (window.innerHeight - 240) / H)
      setScale(s)
      const cv = canvas.current
      if (!cv) return
      const dpr = Math.min(2.5, window.devicePixelRatio || 1)
      cv.width = Math.round(W * s * dpr)
      cv.height = Math.round(H * s * dpr)
      cv.getContext('2d')!.setTransform(s * dpr, 0, 0, s * dpr, 0, 0)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open, phase])

  const sfx = useMemo(() => {
    let at = 0
    return (s: Sfx) => {
      const now = performance.now()
      if (s === 'kill') {
        if (now - at < 70) return
        at = now
        beep(1000 + Math.random() * 300, 0.03, 'square', 0.01)
      } else if (s === 'leak') beep(150, 0.2, 'sawtooth', 0.05)
      else if (s === 'boss') chime([196, 165, 131], 160, 'sawtooth')
      else chime([523, 659, 784, 1046], 80)
    }
  }, [])

  const save = (w: EWorld, wave = w.wave) => {
    const s: Snap = { wave, lives: w.lives, gold: w.gold, kills: w.kills, towers: w.towers.map((t) => ({ c: t.c, r: t.r, key: t.line.key, stage: t.stage, stars: t.stars })) }
    try {
      localStorage.setItem(SAVE, JSON.stringify(s))
    } catch {
      /* private mode: the run cannot be picked up later */
    }
  }
  const clearSave = () => {
    try {
      localStorage.removeItem(SAVE)
    } catch {
      /* nothing saved */
    }
  }

  const onClear = useCallback((wave: number) => {
    const r = A.defenseWave(wave, 'evo')
    if (r) setEarned((e) => ({ coins: e.coins + r.coins, candy: e.candy + r.candy, packs: e.packs + r.packs }))
    const w = world.current!
    w.fx.push({ x: W / 2, y: H / 2, t: 0, s: `ผ่านด่าน ${wave}! +${r?.coins ?? 0} เหรียญ${r?.candy ? ` +แคนดี้ ${r.candy}` : ''}`, c: '#ffe14d' })
    save(w, wave + 1)
    if (autoRef.current) w.wait = 3
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const end = useCallback(() => {
    const w = world.current
    if (!w) return
    w.over = true
    clearSave()
    A.defenseEnd(w.cleared, 'evo')
    chime([392, 330, 262], 140, 'triangle')
    setPhase('over')
  }, [])

  useEffect(() => {
    if (!open || phase !== 'play') return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif'
    let raf = 0
    let last = performance.now()
    let ui = 0
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = world.current!
      for (let i = 0; i < speedRef.current; i++) stepEvo(w, dt, sfx, onClear)
      draw(ctx, w, selRef.current, font)
      if (w.over) return end()
      ui += dt
      if (ui > 0.25) {
        ui = 0
        setTick((t) => t + 1)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [open, phase, sfx, onClear, end])

  const begin = (resume: Snap | null) => {
    const why = E.canTrain(m)
    if (why) return setNote(line(why, m.bond))
    const bonus = Object.fromEntries(V.LINES.map((l) => [l.key, V.lineBonus(l, g.mons)]))
    const w = freshEvo(bonus)
    if (resume) {
      Object.assign(w, { wave: resume.wave, lives: resume.lives, gold: resume.gold, kills: resume.kills, cleared: resume.wave - 1 })
      for (const t of resume.towers) {
        const l = V.lineOf(t.key)
        if (l) w.towers.push({ c: t.c, r: t.r, line: l, stage: t.stage, stars: t.stars, st: V.towerStats(l, t.stage, t.stars, bonus[l.key]), cd: 0.3, face: 1, kills: 0 })
      }
      w.field = V.flowField((x, y) => !!towerAt(w, x, y))
    } else save(w)
    world.current = w
    setEarned({ coins: 0, candy: 0, packs: 0 })
    setSel(null)
    setNote('')
    setPhase('play')
  }

  const tap = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    const c = Math.floor((e.clientX - r.left) / scale / CELL)
    const rr = Math.floor((e.clientY - r.top) / scale / CELL)
    if (c < 0 || rr < 0 || c >= K.cols || rr >= K.rows) return setSel(null)
    setSel(sel && sel.c === c && sel.r === rr ? null : { c, r: rr })
  }

  if (!open) return null
  const w = world.current
  const st = g.trainer.stats ?? {}
  const tw = w && sel ? towerAt(w, sel.c, sel.r) : undefined
  const buildable = w && sel && !tw ? canBuild(w, sel.c, sel.r) : false

  return (
    <div className="runner defense" role="dialog" aria-label="ป้อมวิวัฒนาการ">
      <div className="runtop">
        <span className="runstat">ป้อมวิวัฒนาการ</span>
        <span className="runstat sub">ดีสุด ด่าน {st.evoBest ?? 0}</span>
        {phase === 'play' ? (
          <>
            <button className="btn ghost small" onClick={onClose}>
              พักไว้
            </button>
            <button className="stopbtn" onClick={end}>
              จบรอบ
            </button>
          </>
        ) : (
          <button className="x" onClick={onClose} aria-label="ปิด">
            ×
          </button>
        )}
      </div>

      {phase === 'play' && w && (
        <>
          <div className="runfield" style={{ width: W * scale, height: H * scale }} onPointerDown={tap}>
            <canvas ref={canvas} style={{ width: W * scale, height: H * scale }} />
          </div>
          <div className="defbar">
            <button className="btn red" disabled={w.inWave || w.wait > 0} onClick={() => startEvoWave(w)}>
              {w.inWave ? `กำลังสู้ด่าน ${w.wave}` : w.wait > 0 ? `ด่าน ${w.wave} ใน ${Math.ceil(w.wait)}` : `เริ่มด่าน ${w.wave}`}
            </button>
            <button className="btn ghost" onClick={() => setSpeed((s) => (s % 3) + 1)}>
              เร็ว x{speed}
            </button>
            <button className={'btn' + (auto ? '' : ' ghost')} onClick={() => setAuto((a) => !a)}>
              ออโต้ {auto ? 'เปิด' : 'ปิด'}
            </button>
          </div>
          <div className="defpanel">
            {!sel && <p className="hint center">แตะช่องว่างบนสนามเพื่อสร้างป้อม · ป้อมขวางทางได้ ศัตรูจะเดินอ้อม (เส้นสีครีมคือทางที่จะเดิน) · แตะป้อมเพื่อวิวัฒนาการ</p>}
            {tw && (
              <div className="deftower">
                <Thumb id={tw.st.id} />
                <div>
                  <b>
                    {E.sp(tw.st.id).en} {tw.stars ? '★'.repeat(tw.stars) : ''}
                  </b>
                  <small>
                    {tw.line.name} · {tw.line.note}
                    {tw.st.eff !== 'wall' && ` · ดาเมจ ${Math.round(tw.st.dmg)} · ${(1 / tw.st.every).toFixed(1)} นัด/วิ · ระยะ ${Math.round(tw.st.range)} · ล้ม ${tw.kills}`}
                    {(w.bonus[tw.line.key] ?? 1) > 1 && ` · โบนัสคอลเลกชัน +${Math.round(((w.bonus[tw.line.key] ?? 1) - 1) * 100)}%`}
                  </small>
                </div>
                <div className="btnpair">
                  <button className="btn red" disabled={w.gold < growCost(tw)} onClick={() => grow(w, tw) && setTick((t) => t + 1)}>
                    {tw.stage < maxStage(tw) ? `วิวัฒนาการเป็น ${E.sp(tw.line.ids[tw.stage + 1]).en} 💰${growCost(tw)}` : tw.stars >= K.maxStars ? 'เต็มแล้ว' : `เพิ่มดาว ★ 💰${growCost(tw)}`}
                  </button>
                  <button className="btn ghost" onClick={() => (sell(w, tw), setSel(null))}>
                    ขาย (+{Math.round(V.towerSpent(tw.line, tw.stage, tw.stars) * K.sellBack)})
                  </button>
                </div>
              </div>
            )}
            {sel && !tw && !buildable && <p className="hint center">สร้างตรงนี้ไม่ได้ (ทางเข้า/ทางออก มีศัตรูยืนอยู่ หรือจะปิดทางจนเดินไม่ได้)</p>}
            {sel && !tw && buildable && (
              <div className="defpick">
                {V.LINES.map((l) => {
                  const s = V.towerStats(l, 0, 0, w.bonus[l.key] ?? 1)
                  const cost = V.stageCost(l, 0)
                  return (
                    <button
                      key={l.key}
                      className="defmon"
                      disabled={w.gold < cost}
                      onClick={() => {
                        if (build(w, sel.c, sel.r, l.key)) setSel(null)
                      }}
                    >
                      <Thumb id={l.ids[0]} />
                      <b>
                        {E.sp(l.ids[0]).en} 💰{cost}
                      </b>
                      <small>
                        {l.note}
                        {s.eff !== 'wall' && (w.bonus[l.key] ?? 1) > 1 ? ' · โบนัส!' : ''}
                      </small>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </>
      )}

      <div className="runpanel">
        {phase === 'ready' && (
          <>
            <ul className="runhelp">
              <li>
                แนว <b>Element TD / Green TD</b>: สนามเปิดโล่ง <b>สร้างป้อมได้ทุกช่อง</b> โปเกมอนป่าเดินทางที่สั้นที่สุดจากทางเข้า (ม่วง) ไปฐาน (แดง) · <b>ใช้ป้อมทำเขาวงกต</b>ให้มันเดินอ้อมนานๆ แต่ห้ามปิดทางตัน
              </li>
              <li>
                ป้อมคือสายวิวัฒนาการ: ซื้อร่างแรก 💰{K.cost[0]} → <b>วิวัฒนาการ</b> 💰{K.cost[1]} → ร่างสุดท้าย 💰{K.cost[2]} แรงขึ้นหลายเท่า แล้วเพิ่มดาวได้อีก {K.maxStars} ดาว · Magikarp 💰10 เอาไว้ทำกำแพง วิวัฒนาการเป็น Gyarados ได้
              </li>
              <li>
                ไฟระเบิด · น้ำทำให้ช้า · หญ้าพิษ · ไฟฟ้าสายฟ้าโซ่ · หินทำให้มึน · พลังจิตยิงไกลคริ · ผีคำสาปให้โดนแรงขึ้น · ต่อสู้ต่อยรัวระยะใกล้ · มังกรแรง x2 ใส่บอส · บินยิงรัว x2 ใส่ตัวบิน
              </li>
              <li>
                ทุก {K.flyEvery} ด่านเป็น<b>ตัวบิน บินตรงข้ามเขาวงกต</b> · ทุก {K.bossEvery} ด่านมีบอส · เก็บทองไว้ได้<b>ดอกเบี้ย {K.interest * 100}%</b> ทุกด่าน
              </li>
              <li>
                <b>โบนัสคอลเลกชัน</b>: มีการ์ด SR/SSR/UR/LEGENDARY ของสายไหน ป้อมสายนั้นแรงขึ้น · รางวัลจริงได้ทุกด่าน เซฟอัตโนมัติ เล่นต่อทีหลังได้
              </li>
            </ul>
            {note && <p className="toastline">{note}</p>}
            {snap && (
              <button className="btn red" onClick={() => begin(snap)}>
                เล่นต่อ ด่าน {snap.wave} (❤ {snap.lives} · 💰 {snap.gold})
              </button>
            )}
            <button
              className={'btn' + (snap ? ' ghost' : ' red')}
              onClick={() => {
                if (snap) {
                  clearSave()
                  setSnap(null)
                }
                begin(null)
              }}
            >
              {snap ? 'เริ่มใหม่ตั้งแต่ด่าน 1' : 'เริ่มเกม!'}
            </button>
            <button className="btn ghost" onClick={onClose}>
              กลับ
            </button>
            <p className="hint">
              ใช้พลังงาน {K.energy} และความอิ่ม {K.hunger} ตอนจบรอบ · เล่นแล้ว {st.evoRuns ?? 0} รอบ · ผ่านรวม {st.evoWaves ?? 0} ด่าน · ดีสุด ด่าน {st.evoBest ?? 0}
            </p>
          </>
        )}
        {phase === 'over' && w && (
          <>
            <p className="result">
              ผ่านไป <b>{w.cleared}</b> ด่าน · ล้ม {w.kills} ตัว
            </p>
            <ul className="loot">
              <li>
                <span>เหรียญ (ได้ระหว่างเล่น)</span>
                <b>
                  <Coin n={earned.coins} />
                </b>
              </li>
              {earned.candy > 0 && (
                <li className="drop">
                  <span>แรร์แคนดี้</span>
                  <b>+{earned.candy}</b>
                </li>
              )}
              {earned.packs > 0 && (
                <li className="drop">
                  <span>ซองการ์ด</span>
                  <b>+{earned.packs}</b>
                </li>
              )}
              <li>
                <span>EXP</span>
                <b>+{DF.endReward(w.cleared).exp * T.RATE.exp}</b>
              </li>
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
