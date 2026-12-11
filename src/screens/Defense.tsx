import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import * as DF from '../engine/defense'
import { typeMult } from '../engine/boss'
import * as A from '../actions'
import { TYPE_COLOR, TYPE_TH, line } from '../engine/lines'
import { beep, chime, stillUrl } from '../media'
import { Coin, Thumb } from '../components/common'
import type { Mon } from '../engine/types'

// Tower defense. The field is W × H logical px; wild pokemon walk the path from the top left to the bottom,
// the party stands on pads beside it. Endless waves; the run is saved between waves so it can go on another day.
const W = 360
const H = 540
const D = T.DEFENSE
const SAVE = 'pp-defense'

const PATH: [number, number][] = [
  [-20, 60],
  [300, 60],
  [300, 180],
  [60, 180],
  [60, 300],
  [300, 300],
  [300, 420],
  [180, 420],
  [180, 560],
]
const PADS: [number, number][] = [
  [90, 120],
  [170, 120],
  [250, 120],
  [345, 120],
  [120, 240],
  [200, 240],
  [270, 240],
  [345, 240],
  [25, 360],
  [100, 360],
  [180, 360],
  [255, 360],
  [100, 480],
  [260, 480],
]
const SEG = PATH.slice(1).map((p, i) => Math.hypot(p[0] - PATH[i][0], p[1] - PATH[i][1]))
const TOTAL = SEG.reduce((a, b) => a + b, 0)
function posAt(s: number) {
  for (let i = 0; i < SEG.length; i++) {
    if (s <= SEG[i]) {
      const k = s / SEG[i]
      return { x: PATH[i][0] + (PATH[i + 1][0] - PATH[i][0]) * k, y: PATH[i][1] + (PATH[i + 1][1] - PATH[i][1]) * k, dx: PATH[i + 1][0] - PATH[i][0] }
    }
    s -= SEG[i]
  }
  const l = PATH[PATH.length - 1]
  return { x: l[0], y: l[1], dx: 0 }
}

type Tw = { pad: number; mon: Mon; lv: number; st: DF.TStats; cd: number; face: number; kills: number }
type En = {
  id: number
  sp: number
  types: string[]
  boss: boolean
  hp: number
  max: number
  speed: number
  s: number
  slow: number
  slowT: number
  poison: number
  poisonT: number
  stun: number
  gold: number
  x: number
  y: number
  face: number
  alive: boolean
  flash: number
}
type Bul = { x: number; y: number; to: En; dmg: number; tw: Tw; c: string }
type Fx = { x: number; y: number; t: number; s: string; c: string; pts?: [number, number][]; ring?: number }
export type DWorld = {
  wave: number
  lives: number
  gold: number
  slots: number
  towers: Tw[]
  ens: En[]
  buls: Bul[]
  fx: Fx[]
  queue: DF.Foe[]
  spawn: number
  inWave: boolean
  t: number
  kills: number
  wait: number
  over: boolean
  next: number
  /** Waves cleared in this run. */
  cleared: number
  /** Towers evolved in this run (the screen plays a sound when it goes up). */
  evolved?: number
}
type Snap = { wave: number; lives: number; gold: number; slots: number; kills: number; towers: { id: string; pad: number; lv: number }[] }

export function freshDefense(): DWorld {
  return { wave: 1, lives: D.lives, gold: D.gold, slots: D.freeSlots, towers: [], ens: [], buls: [], fx: [], queue: [], spawn: 0, inWave: false, t: 0, kills: 0, wait: -1, over: false, next: 1, cleared: 0 }
}
export function placeTower(w: DWorld, pad: number, mon: Mon) {
  if (w.towers.length >= w.slots || w.towers.some((t) => t.pad === pad || t.mon.id === mon.id)) return false
  w.towers.push({ pad, mon, lv: 1, st: DF.towerStats(mon, 1), cd: 0.3, face: 1, kills: 0 })
  return true
}
export function upgrade(w: DWorld, tw: Tw) {
  const c = DF.upCost(tw.lv)
  if (tw.lv >= D.maxLv || w.gold < c) return false
  w.gold -= c
  tw.lv++
  const was = tw.st.sp
  tw.st = DF.towerStats(tw.mon, tw.lv)
  if (tw.st.sp !== was) {
    const [x, y] = PADS[tw.pad]
    w.fx.push({ x, y: y - 30, t: 0, s: `วิวัฒนาการ! ${E.sp(tw.st.sp).en}`, c: '#ffe14d' }, { x, y, t: 0, s: '', c: '#fff', ring: 40 })
    w.evolved = (w.evolved ?? 0) + 1
  }
  return true
}
export function openSlot(w: DWorld) {
  const c = DF.slotCost(w.slots)
  if (w.gold < c) return false
  w.gold -= c
  w.slots++
  return true
}
function sell(w: DWorld, tw: Tw) {
  w.gold += Math.round(DF.spent(tw.lv) * D.sellBack)
  w.towers = w.towers.filter((t) => t !== tw)
}
export function startWave(w: DWorld) {
  if (w.inWave || w.over) return
  w.queue = DF.waveList(w.wave)
  w.inWave = true
  w.spawn = 0.4
  w.wait = -1
}

type Sfx = 'kill' | 'leak' | 'clear' | 'boss' | 'hit'

function hitFoe(w: DWorld, tw: Tw | null, e: En, dmg: number, sfx: (s: Sfx) => void) {
  if (!e.alive) return
  e.hp -= dmg
  e.flash = 0.08
  if (e.hp > 0) return
  e.alive = false
  w.gold += e.gold
  w.kills++
  if (tw) tw.kills++
  w.fx.push({ x: e.x, y: e.y - 18, t: 0, s: '+' + e.gold, c: '#ffd23f' })
  sfx('kill')
}
function land(w: DWorld, b: Bul, sfx: (s: Sfx) => void) {
  const e = b.to
  const st = b.tw.st
  const mult = (k: En) => typeMult(st.type, k.types)
  let dmg = b.dmg * mult(e)
  if (st.role === 'snipe' && Math.random() < D.crit[0]) {
    dmg *= D.crit[1]
    w.fx.push({ x: e.x, y: e.y - 26, t: 0, s: 'คริ!', c: '#ff7ad9' })
  }
  hitFoe(w, b.tw, e, dmg, sfx)
  if (st.role === 'splash') {
    w.fx.push({ x: e.x, y: e.y, t: 0, s: '', c: b.c, ring: D.splashR })
    for (const o of w.ens) if (o !== e && o.alive && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < D.splashR ** 2) hitFoe(w, b.tw, o, b.dmg * 0.6 * mult(o), sfx)
  } else if (st.role === 'slow') {
    e.slow = e.boss ? (1 + D.slow[0]) / 2 : D.slow[0]
    e.slowT = D.slow[1]
  } else if (st.role === 'chain') {
    const pts: [number, number][] = [[e.x, e.y]]
    let from = e
    const done = new Set([e])
    for (let i = 0; i < D.chain[0]; i++) {
      let best: En | null = null
      let bd = D.chain[1] ** 2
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
      hitFoe(w, b.tw, best, b.dmg * D.chain[2] * mult(best), sfx)
      from = best
    }
    if (pts.length > 1) w.fx.push({ x: 0, y: 0, t: 0, s: '', c: '#ffe14d', pts })
  } else if (st.role === 'poison') {
    e.poison = Math.max(e.poison, b.dmg * D.poison[0] * mult(e))
    e.poisonT = D.poison[1]
  } else if (st.role === 'heavy' && !e.boss && Math.random() < D.stun[0]) e.stun = D.stun[1]
}

export function stepDefense(w: DWorld, dt: number, sfx: (s: Sfx) => void, onClear: (wave: number) => void) {
  if (w.over) return
  w.t += dt
  if (w.wait > 0) {
    w.wait -= dt
    if (w.wait <= 0) startWave(w)
  }
  // who comes next
  if (w.inWave && w.queue.length) {
    w.spawn -= dt
    if (w.spawn <= 0) {
      const f = w.queue.shift()!
      const st = DF.foeStats(f, w.wave)
      const p = posAt(0)
      w.ens.push({ id: w.next++, sp: f.sp, types: E.sp(f.sp).types, boss: f.boss, hp: st.hp, max: st.hp, speed: st.speed, s: 0, slow: 1, slowT: 0, poison: 0, poisonT: 0, stun: 0, gold: st.gold, x: p.x, y: p.y, face: -1, alive: true, flash: 0 })
      if (f.boss) sfx('boss')
      w.spawn = f.fast ? 0.42 : f.boss ? 1.5 : 0.8
    }
  }
  // walking
  for (const e of w.ens) {
    if (!e.alive) continue
    if (e.flash > 0) e.flash -= dt
    if (e.poisonT > 0) {
      e.poisonT -= dt
      hitFoe(w, null, e, e.poison * dt, sfx)
      if (!e.alive) continue
    }
    if (e.stun > 0) {
      e.stun -= dt
      continue
    }
    if (e.slowT > 0) e.slowT -= dt
    e.s += e.speed * (e.slowT > 0 ? e.slow : 1) * dt
    const p = posAt(e.s)
    e.x = p.x
    e.y = p.y
    if (Math.abs(p.dx) > 1) e.face = p.dx > 0 ? -1 : 1
    if (e.s >= TOTAL) {
      e.alive = false
      w.lives -= e.boss ? 5 : 1
      sfx('leak')
    }
  }
  // the towers shoot the one furthest along the path in reach
  for (const tw of w.towers) {
    tw.cd -= dt
    if (tw.cd > 0) continue
    const [px, py] = PADS[tw.pad]
    let best: En | null = null
    for (const e of w.ens) {
      if (!e.alive || (e.x - px) ** 2 + (e.y - py) ** 2 > tw.st.range ** 2) continue
      if (!best || e.s > best.s) best = e
    }
    if (!best) continue
    tw.cd = tw.st.every
    tw.face = best.x > px ? -1 : 1
    w.buls.push({ x: px, y: py - 8, to: best, dmg: tw.st.dmg, tw, c: TYPE_COLOR[tw.st.type] ?? '#fff' })
  }
  for (const b of w.buls) {
    const dx = b.to.x - b.x
    const dy = b.to.y - b.y
    const d = Math.hypot(dx, dy)
    const step = 560 * dt
    if (d <= step + 6) {
      if (b.to.alive) land(w, b, sfx)
      b.dmg = 0
    } else {
      b.x += (dx / d) * step
      b.y += (dy / d) * step
    }
  }
  w.buls = w.buls.filter((b) => b.dmg > 0 && b.to.alive)
  w.ens = w.ens.filter((e) => e.alive)
  for (const f of w.fx) f.t += dt
  w.fx = w.fx.filter((f) => f.t < 0.7)
  if (w.lives <= 0) {
    w.lives = 0
    w.over = true
    return
  }
  // the wave is cleared
  if (w.inWave && !w.queue.length && !w.ens.length) {
    w.inWave = false
    w.gold += DF.waveGold(w.wave)
    w.cleared = w.wave
    onClear(w.wave)
    sfx('clear')
    w.wave++
  }
}

/* ---------- drawing ---------- */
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
function sprite(ctx: CanvasRenderingContext2D, id: number, shiny: boolean, x: number, y: number, s: number, face: number, color: string) {
  const im = img(id, shiny)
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
function draw(ctx: CanvasRenderingContext2D, w: DWorld, sel: number | null, font: string) {
  ctx.fillStyle = '#86bf6e'
  ctx.fillRect(0, 0, W, H)
  // flowers here and there
  ctx.fillStyle = 'rgba(255,255,255,.25)'
  for (let i = 0; i < 40; i++) ctx.fillRect((i * 97) % W, (i * 61) % H, 3, 3)
  // the path
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [c, lw] of [
    ['#a07a48', 38],
    ['#d9b77f', 30],
  ] as const) {
    ctx.strokeStyle = c
    ctx.lineWidth = lw
    ctx.beginPath()
    PATH.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
  }
  // the base at the end
  ctx.fillStyle = '#e5484d'
  ctx.fillRect(160, H - 22, 40, 22)
  ctx.fillStyle = '#fff'
  ctx.font = `700 10px ${font}`
  ctx.textAlign = 'center'
  ctx.fillText('ฐาน', 180, H - 8)
  // pads and towers
  PADS.forEach(([x, y], i) => {
    const tw = w.towers.find((t) => t.pad === i)
    if (sel === i) {
      ctx.fillStyle = 'rgba(255,255,255,.18)'
      ctx.strokeStyle = 'rgba(255,255,255,.8)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(x, y, tw ? tw.st.range : D.range, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.fillStyle = tw ? 'rgba(60,40,20,.45)' : 'rgba(60,40,20,.28)'
    ctx.beginPath()
    ctx.ellipse(x, y + 12, 20, 8, 0, 0, Math.PI * 2)
    ctx.fill()
    if (!tw) {
      ctx.strokeStyle = sel === i ? '#ffe14d' : 'rgba(255,255,255,.55)'
      ctx.setLineDash([4, 3])
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(x, y + 2, 15, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = 'rgba(255,255,255,.75)'
      ctx.font = `700 16px ${font}`
      ctx.fillText('+', x, y + 8)
      return
    }
    if (tw.mon.rar === 'UR' || tw.mon.rar === 'LEG') {
      ctx.save()
      ctx.shadowColor = tw.mon.rar === 'LEG' ? '#b56cff' : `hsl(${(w.t * 120) % 360} 100% 60%)`
      ctx.shadowBlur = 16
      sprite(ctx, tw.st.sp, tw.mon.shiny, x, y - 4, 44 + tw.st.evos * 6, tw.face, TYPE_COLOR[tw.st.type])
      ctx.restore()
    } else sprite(ctx, tw.st.sp, tw.mon.shiny, x, y - 4, 44 + tw.st.evos * 6, tw.face, TYPE_COLOR[tw.st.type])
    ctx.fillStyle = 'rgba(0,0,0,.55)'
    ctx.fillRect(x - 14, y + 14, 28, 11)
    ctx.fillStyle = '#fff'
    ctx.font = `700 9px ${font}`
    ctx.fillText('Lv' + tw.lv, x, y + 23)
  })
  // the wild ones
  for (const e of w.ens) {
    const s = e.boss ? 64 : 36
    ctx.fillStyle = 'rgba(0,0,0,.2)'
    ctx.beginPath()
    ctx.ellipse(e.x, e.y + s * 0.3, s * 0.3, s * 0.1, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.save()
    if (e.flash > 0) ctx.filter = 'brightness(2)'
    else if (e.slowT > 0) ctx.filter = 'hue-rotate(160deg) saturate(.6)'
    else if (e.poisonT > 0) ctx.filter = 'hue-rotate(250deg)'
    sprite(ctx, e.sp, false, e.x, e.y - s * 0.15, s, e.face, '#ccc')
    ctx.restore()
    const bw = e.boss ? 46 : 26
    ctx.fillStyle = 'rgba(0,0,0,.5)'
    ctx.fillRect(e.x - bw / 2, e.y - s * 0.62, bw, 4)
    ctx.fillStyle = e.boss ? '#ff4d6d' : '#ffb347'
    ctx.fillRect(e.x - bw / 2, e.y - s * 0.62, bw * Math.max(0, e.hp / e.max), 4)
    if (e.stun > 0) {
      ctx.fillStyle = '#ffe14d'
      ctx.font = `700 11px ${font}`
      ctx.fillText('✦', e.x, e.y - s * 0.7)
    }
  }
  // shots and effects
  for (const b of w.buls) {
    ctx.fillStyle = b.c
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.tw.st.role === 'heavy' ? 6 : b.tw.st.role === 'rapid' ? 3 : 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  for (const f of w.fx) {
    const a = 1 - f.t / 0.7
    ctx.globalAlpha = a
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
      ctx.fillStyle = f.c
      ctx.font = `700 11px ${font}`
      ctx.strokeStyle = 'rgba(0,0,0,.6)'
      ctx.lineWidth = 3
      ctx.strokeText(f.s, f.x, f.y - f.t * 24)
      ctx.fillText(f.s, f.x, f.y - f.t * 24)
    }
  }
  ctx.globalAlpha = 1
  // HUD
  ctx.textAlign = 'left'
  ctx.font = `700 14px ${font}`
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(0,0,0,.55)'
  ctx.fillStyle = '#fff'
  const txt = `ด่าน ${w.wave}${w.wave % D.bossEvery === 0 ? ' (บอส!)' : w.wave % D.swarmEvery === 0 ? ' (ฝูงเร็ว)' : ''} · ❤ ${w.lives} · 💰 ${w.gold}`
  ctx.strokeText(txt, 8, 22)
  ctx.fillText(txt, 8, 22)
  if (w.inWave) {
    ctx.font = `500 11px ${font}`
    const left = `เหลือ ${w.queue.length + w.ens.length} ตัว · ล้มแล้ว ${w.kills}`
    ctx.strokeText(left, 8, 38)
    ctx.fillText(left, 8, 38)
  }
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

export default function Defense({ open, onClose }: { open: boolean; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const [phase, setPhase] = useState<Phase>('ready')
  const [sel, setSel] = useState<number | null>(null)
  const [speed, setSpeed] = useState(1)
  const [auto, setAuto] = useState(true)
  const [, setTick] = useState(0)
  const [note, setNote] = useState('')
  const [earned, setEarned] = useState({ coins: 0, candy: 0, packs: 0 })
  const [scale, setScale] = useState(1)
  const [snap, setSnap] = useState<Snap | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useRef<DWorld | null>(null)
  const selRef = useRef<number | null>(null)
  const speedRef = useRef(1)
  const autoRef = useRef(true)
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

  // the field is as wide as the screen allows, and leaves room for the panel below
  useEffect(() => {
    if (!open || phase !== 'play') return
    const fit = () => {
      const s = Math.min(Math.min(document.documentElement.clientWidth, 560) / W, (window.innerHeight - 250) / H)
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
      else if (s === 'clear') chime([523, 659, 784, 1046], 80)
    }
  }, [])

  const save = (w: DWorld) => {
    const s: Snap = { wave: w.wave, lives: w.lives, gold: w.gold, slots: w.slots, kills: w.kills, towers: w.towers.map((t) => ({ id: t.mon.id, pad: t.pad, lv: t.lv })) }
    try {
      localStorage.setItem(SAVE, JSON.stringify(s))
    } catch {
      /* no saving in private mode: the run just cannot be picked up later */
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
    const r = A.defenseWave(wave)
    if (r) setEarned((e) => ({ coins: e.coins + r.coins, candy: e.candy + r.candy, packs: e.packs + r.packs }))
    const w = world.current!
    w.fx.push({ x: W / 2, y: H / 2, t: 0, s: `ผ่านด่าน ${wave}! +${r?.coins ?? 0} เหรียญ${r?.candy ? ` +แคนดี้ ${r.candy}` : ''}`, c: '#ffe14d' })
    save({ ...w, wave: wave + 1 })
    if (autoRef.current) w.wait = 2.5
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const end = useCallback(() => {
    const w = world.current
    if (!w) return
    w.over = true
    clearSave()
    A.defenseEnd(w.cleared)
    chime([392, 330, 262], 140, 'triangle')
    setPhase('over')
  }, [])

  // the game loop
  useEffect(() => {
    if (!open || phase !== 'play') return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif'
    let raf = 0
    let last = performance.now()
    let ui = 0
    let heard = world.current?.evolved ?? 0
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__defense = world
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = world.current!
      for (let i = 0; i < speedRef.current; i++) stepDefense(w, dt, sfx, onClear)
      if ((w.evolved ?? 0) > heard) {
        heard = w.evolved ?? 0
        chime([523, 659, 784, 1046, 1319], 70)
      }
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
    const w = freshDefense()
    if (resume) {
      Object.assign(w, { wave: resume.wave, lives: resume.lives, gold: resume.gold, slots: resume.slots, kills: resume.kills, cleared: resume.wave - 1 })
      for (const t of resume.towers) {
        const mon = g.mons.find((x) => x.id === t.id)
        if (!mon) continue
        w.towers.push({ pad: t.pad, mon: { ...mon }, lv: t.lv, st: DF.towerStats(mon, t.lv), cd: 0.3, face: 1, kills: 0 })
      }
    } else save(w)
    world.current = w
    setEarned({ coins: 0, candy: 0, packs: 0 })
    setSel(null)
    setNote('')
    setPhase('play')
  }

  const tap = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left) / scale
    const y = (e.clientY - r.top) / scale
    let best = -1
    let bd = 28 * 28
    PADS.forEach(([px, py], i) => {
      const d = (px - x) ** 2 + (py - y) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    })
    setSel(best >= 0 && best !== sel ? best : null)
  }

  if (!open) return null
  const w = world.current
  const st = g.trainer.stats ?? {}
  const tw = w && sel !== null ? w.towers.find((t) => t.pad === sel) : undefined
  // the strongest partners first
  const free = w ? g.mons.filter((x) => !w.towers.some((t) => t.mon.id === x.id)).sort((a, b) => DF.towerStats(b).dmg / DF.towerStats(b).every - DF.towerStats(a).dmg / DF.towerStats(a).every) : []
  const ROLE_TH: Record<DF.Role, string> = {
    splash: 'ระเบิดวงกว้าง',
    slow: 'ทำให้ช้า',
    chain: 'สายฟ้าโซ่',
    poison: 'พิษต่อเนื่อง',
    snipe: 'สไนเปอร์ ยิงไกล คริ',
    heavy: 'หมัดหนัก มึนงง',
    rapid: 'ยิงรัว',
  }

  return (
    <div className="runner defense" role="dialog" aria-label="ป้องกันฐาน">
      <div className="runtop">
        <span className="runstat">ป้องกันฐาน</span>
        <span className="runstat sub">ดีสุด ด่าน {st.defBest ?? 0}</span>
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
            <button className="btn red" disabled={w.inWave || w.wait > 0} onClick={() => startWave(w)}>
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
            {sel === null && (
              <p className="hint center">
                แตะช่อง + ข้างทางเพื่อวางโปเกมอน (วางได้ {w.towers.length}/{w.slots} ตัว) · แตะตัวที่วางแล้วเพื่ออัปเกรด · ศัตรูถึงฐานเสีย ❤ (บอส 5)
              </p>
            )}
            {tw && (
              <div className="deftower">
                <Thumb id={tw.st.sp} shiny={tw.mon.shiny} rar={tw.mon.rar} />
                <div>
                  <b>
                    {tw.st.sp !== tw.mon.sp ? `${E.sp(tw.st.sp).en} (ร่างวิวัฒนาการของ ${E.displayName(tw.mon)})` : E.displayName(tw.mon)} · Lv{tw.lv}/{D.maxLv}
                  </b>
                  <small>
                    {(() => {
                      const n = DF.nextEvo(tw.mon, tw.lv)
                      return n ? `วิวัฒนาการเป็น ${E.sp(n.sp).en} ตอน Lv${n.at} · ` : ''
                    })()}
                    {TYPE_TH[tw.st.type] ?? tw.st.type} · {ROLE_TH[tw.st.role]} · ดาเมจ {Math.round(tw.st.dmg)} · {(1 / tw.st.every).toFixed(1)} นัด/วิ · ระยะ {Math.round(tw.st.range)} · ล้ม {tw.kills}
                  </small>
                </div>
                <div className="btnpair">
                  <button className="btn red" disabled={tw.lv >= D.maxLv || w.gold < DF.upCost(tw.lv)} onClick={() => upgrade(w, tw) && setTick((t) => t + 1)}>
                    {tw.lv >= D.maxLv ? 'เต็มแล้ว' : `อัปเกรด 💰${DF.upCost(tw.lv)}${DF.nextEvo(tw.mon, tw.lv)?.at === tw.lv + 1 ? ' · วิวัฒนาการ!' : ''}`}
                  </button>
                  <button className="btn ghost" onClick={() => (sell(w, tw), setSel(null))}>
                    ถอดออก (+{Math.round(DF.spent(tw.lv) * D.sellBack)})
                  </button>
                </div>
              </div>
            )}
            {sel !== null && !tw && w.towers.length >= w.slots && (
              <div className="center">
                <p className="hint center">ช่องวางเต็มแล้ว ({w.slots} ตัว)</p>
                <button className="btn red" disabled={w.gold < DF.slotCost(w.slots)} onClick={() => openSlot(w) && setTick((t) => t + 1)}>
                  {DF.slotCost(w.slots) === Infinity ? 'เปิดช่องครบแล้ว' : `เปิดช่องวางเพิ่ม 💰${DF.slotCost(w.slots)}`}
                </button>
              </div>
            )}
            {sel !== null && !tw && w.towers.length < w.slots && (
              <div className="defpick">
                {free.map((x) => {
                  const s = DF.towerStats(x)
                  return (
                    <button key={x.id} className="defmon" onClick={() => (placeTower(w, sel, { ...x }), setSel(null))}>
                      <Thumb id={x.sp} shiny={x.shiny} rar={x.rar} />
                      <b>
                        {E.displayName(x)} Lv{x.lv}
                      </b>
                      <small>
                        {ROLE_TH[s.role]} · {Math.round(s.dmg / s.every)}/วิ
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
                โปเกมอนป่า<b>เดินตามทางมาบุกฐาน</b> เป็นด่านๆ ไม่มีที่สิ้นสุด แข็งขึ้นทุกด่าน · ทุก {D.swarmEvery} ด่านมี<b>ฝูงเร็ว</b> · ทุก {D.bossEvery} ด่านมี<b>บอส</b> (ด่าน 20 ขึ้นไปเป็นตำนาน)
              </li>
              <li>
                แตะช่อง <b>+</b> ข้างทางเพื่อวางโปเกมอนตัวไหนก็ได้ที่มี (ทั้งทีมและกล่อง) · เริ่มวางได้ {D.freeSlots} ตัว ใช้ทองเปิดเพิ่มได้ถึง {D.slots.length} ตัว
              </li>
              <li>
                ธาตุบอกความสามารถ: ไฟระเบิดวงกว้าง · น้ำ/น้ำแข็งทำให้ช้า · ไฟฟ้าสายฟ้าโซ่ · หญ้า/พิษ/แมลงพิษต่อเนื่อง · พลังจิต/ผี/ความมืดสไนเปอร์ · ต่อสู้/หิน/ดิน/เหล็กหมัดหนัก · ที่เหลือยิงรัว · แพ้ทางชนะทางมีผล
              </li>
              <li>
                ล้มศัตรูได้ทอง เอาไป<b>อัปเกรด</b> (สูงสุด Lv{D.maxLv}) · <b>อัปถึง Lv{D.evoAt.join(' และ Lv')} จะวิวัฒนาการ</b>ในเกม (ร่างใหม่ แรงขึ้นมาก ตัวจริงไม่เปลี่ยน) · การ์ด UR/LEGENDARY แรงมาก
              </li>
              <li>
                รางวัลจริง<b>ได้ทันทีทุกด่านที่ผ่าน</b> ไม่จำกัดต่อวัน: เหรียญ · ทุก {D.candyEvery} ด่านแรร์แคนดี้ · ทุก {D.packEvery} ด่านซองการ์ด · <b>เซฟอัตโนมัติ</b> ปิดแล้วกลับมาเล่นต่อได้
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
              ใช้พลังงาน {D.energy} และความอิ่ม {D.hunger} ตอนจบรอบ · เล่นแล้ว {st.defRuns ?? 0} รอบ · ผ่านรวม {st.defWaves ?? 0} ด่าน · ดีสุด ด่าน {st.defBest ?? 0}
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
