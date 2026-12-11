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

// Tower defense. The field is W × H logical px, a grid of cells; wild pokemon walk the shortest way from the top
// left to the base at the bottom, around the towers and rocks the player sets down to build a maze. Endless waves; the run is saved between waves so it can go on another day.
const W = 360
const H = 540
const D = T.DEFENSE
const SAVE = 'pp-defense'

/** pad: the cell the tower stands on */
type Tw = { pad: number; mon: Mon; lv: number; st: DF.TStats; cd: number; face: number; kills: number; buff: number }
type En = {
  id: number
  sp: number
  types: string[]
  boss: boolean
  fast: boolean
  hp: number
  max: number
  speed: number
  /** how far along: higher is closer to the base */
  s: number
  /** the cell it walks to, the one it came from, and its heading */
  tc: number
  pc: number
  dx: number
  dy: number
  /** frost: speed factor and seconds left; frozen solid for `frozen` seconds */
  frost: number
  frostT: number
  frozen: number
  /** paralysed for parT seconds (slow), stopped for `stun` seconds */
  parT: number
  /** confused for confT seconds (slow), walking back for backT seconds */
  confT: number
  backT: number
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
type Fx = { x: number; y: number; t: number; s: string; c: string; pts?: [number, number][]; ring?: number; life?: number }
export type DWorld = {
  wave: number
  lives: number
  gold: number
  slots: number
  towers: Tw[]
  /** rocks of the maze, by cell; steps to the base from every cell, and the way the wild ones take */
  rocks: number[]
  flow: number[]
  route: number[]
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
  /** The wave's name, shown big when it starts. */
  banner: { s: string; sub: string; t: number; kind: DF.WaveKind } | null
  kind: DF.WaveKind
  /** The player's skills: seconds of rally left, and cooldowns. */
  rally: number
  cdRally: number
  cdHail: number
}
type Snap = { v?: number; rocks?: number[]; wave: number; lives: number; gold: number; slots: number; kills: number; towers: { id: string; pad: number; lv: number }[] }

/** Works out the maze again after a tower or rock comes or goes. */
export function reflow(w: DWorld) {
  w.flow = DF.flow(new Set([...w.rocks, ...w.towers.map((t) => t.pad)]))
  w.route = DF.routeOf(w.flow)
}
/** Whether this cell can take a tower or rock: free, and the way (also for every wild one on the field) stays open. */
export function canBlock(w: DWorld, k: number) {
  if (k < 0 || DF.noBuild(k) || w.rocks.includes(k) || w.towers.some((t) => t.pad === k)) return false
  for (const e of w.ens) if (e.alive && (e.tc === k || e.pc === k || DF.cellAt(e.x, e.y) === k)) return false
  const d = DF.flow(new Set([...w.rocks, ...w.towers.map((t) => t.pad), k]))
  return d[DF.SPAWN] !== Infinity && w.ens.every((e) => !e.alive || d[e.tc] !== Infinity)
}
export function placeRock(w: DWorld, k: number) {
  if (w.gold < D.rock || !canBlock(w, k)) return false
  w.gold -= D.rock
  w.rocks.push(k)
  reflow(w)
  return true
}
export function breakRock(w: DWorld, k: number) {
  if (!w.rocks.includes(k)) return false
  w.rocks = w.rocks.filter((r) => r !== k)
  w.gold += D.rock
  reflow(w)
  return true
}
export function freshDefense(): DWorld {
  const w = freshWorld()
  reflow(w)
  return w
}
function freshWorld(): DWorld {
  return { rocks: [...DF.START_ROCKS], flow: [], route: [], wave: 1, lives: D.lives, gold: D.gold, slots: D.freeSlots, towers: [], ens: [], buls: [], fx: [], queue: [], spawn: 0, inWave: false, t: 0, kills: 0, wait: -1, over: false, next: 1, cleared: 0, banner: null, kind: 'swarm', rally: 0, cdRally: 0, cdHail: 0 }
}
const newTower = (pad: number, mon: Mon, lv: number): Tw => ({ pad, mon, lv, st: DF.towerStats(mon, lv), cd: 0.3, face: 1, kills: 0, buff: 0 })
export function placeTower(w: DWorld, pad: number, mon: Mon) {
  if (w.towers.length >= w.slots || w.towers.some((t) => t.mon.id === mon.id) || !canBlock(w, pad)) return false
  w.towers.push(newTower(pad, mon, 1))
  reflow(w)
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
    const [x, y] = DF.cellXY(tw.pad)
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
  reflow(w)
}
const KIND_TH: Record<DF.WaveKind, string> = { swarm: 'ฝูง', fast: 'ฝูงวิ่งเร็ว!', mixed: 'ฝูงผสม', boss: 'บอส!' }
export function startWave(w: DWorld) {
  if (w.inWave || w.over) return
  const wave = DF.waveOf(w.wave)
  w.queue = wave.foes
  w.kind = wave.kind
  const names = wave.species.map((id) => E.sp(id).en)
  w.banner = { s: `ด่าน ${w.wave} · ${KIND_TH[wave.kind]}`, sub: wave.kind === 'boss' ? `${names[0]} และลูกน้อง ${names[1]}` : names.join(' · '), t: 0, kind: wave.kind }
  w.inWave = true
  w.spawn = 0.8
  w.wait = -1
}
/** Rally: every tower fires faster for a while. */
export function useRally(w: DWorld) {
  if (w.cdRally > 0 || w.over) return false
  w.cdRally = D.rally.cd
  w.rally = D.rally.sec
  w.fx.push({ x: W / 2, y: H / 2 - 40, t: 0, s: 'ปลุกใจ! ยิงเร็วขึ้น', c: '#ffb347', life: 1.4 })
  return true
}
/** Hail: every enemy on the field freezes solid for a moment. */
export function useHail(w: DWorld) {
  if (w.cdHail > 0 || w.over) return false
  w.cdHail = D.hail.cd
  for (const e of w.ens) e.frozen = Math.max(e.frozen, D.hail.sec * (e.boss ? D.bossStatus : 1))
  w.fx.push({ x: W / 2, y: H / 2 - 75, t: 0, s: 'ลูกเห็บ! แช่แข็งทั้งสนาม', c: '#bfefff', life: 1.4 })
  return true
}

type Sfx = 'kill' | 'leak' | 'clear' | 'boss' | 'hit' | 'zap'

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
/** A jagged lightning line from one point to another. */
function bolt(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const pts: [number, number][] = [[x0, y0]]
  const n = 6
  for (let i = 1; i < n; i++) {
    const k = i / n
    pts.push([x0 + (x1 - x0) * k + (Math.random() - 0.5) * 14, y0 + (y1 - y0) * k + (Math.random() - 0.5) * 14])
  }
  pts.push([x1, y1])
  return pts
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
  const dur = e.boss ? D.bossStatus : 1
  if (st.role === 'splash') {
    w.fx.push({ x: e.x, y: e.y, t: 0, s: '', c: b.c, ring: D.splashR })
    for (const o of w.ens) if (o !== e && o.alive && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < D.splashR ** 2) hitFoe(w, b.tw, o, b.dmg * 0.6 * mult(o), sfx)
  } else if (st.role === 'frost') {
    const ice = st.type === 'ice'
    const [f, sec] = ice ? D.frostIce : D.frostWater
    e.frost = Math.min(e.frostT > 0 ? e.frost : 1, f)
    e.frostT = sec * dur
    if (ice && Math.random() < D.freeze[0]) e.frozen = Math.max(e.frozen, D.freeze[1] * dur)
  } else if (st.role === 'par') {
    e.parT = D.par[1] * dur
    if (Math.random() < D.parStop[0]) e.stun = Math.max(e.stun, D.parStop[1] * dur)
  } else if (st.role === 'confuse') {
    e.confT = D.confuse[1] * dur
  } else if (st.role === 'poison') {
    e.poison = Math.max(e.poison, b.dmg * D.poison[0] * mult(e))
    e.poisonT = D.poison[1]
  } else if (st.role === 'heavy' && !e.boss && Math.random() < D.stun[0]) e.stun = D.stun[1]
}
/** How fast an enemy walks with its statuses: they stack, but never below a quarter. */
const pace = (e: En) => Math.max(0.25, (e.frostT > 0 ? e.frost : 1) * (e.parT > 0 ? D.par[0] : 1) * (e.confT > 0 ? D.confuse[0] : 1))

export function stepDefense(w: DWorld, dt: number, sfx: (s: Sfx) => void, onClear: (wave: number) => void) {
  if (w.over) return
  w.t += dt
  if (w.banner) {
    w.banner.t += dt
    if (w.banner.t > 3) w.banner = null
  }
  if (w.rally > 0) w.rally -= dt
  if (w.cdRally > 0) w.cdRally -= dt
  if (w.cdHail > 0) w.cdHail -= dt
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
      const [, sy] = DF.cellXY(DF.SPAWN)
      const p = { x: -16, y: sy }
      w.ens.push({ id: w.next++, sp: f.sp, types: E.sp(f.sp).types, boss: f.boss, fast: f.fast, hp: st.hp, max: st.hp, speed: st.speed, s: 0, tc: DF.SPAWN, pc: DF.SPAWN, dx: 1, dy: 0, frost: 1, frostT: 0, frozen: 0, parT: 0, confT: 0, backT: 0, poison: 0, poisonT: 0, stun: 0, gold: st.gold, x: p.x, y: p.y, face: -1, alive: true, flash: 0 })
      if (f.boss) {
        sfx('boss')
        w.fx.push({ x: W / 2, y: H / 2, t: 0, s: '', c: '#ffd23f', ring: 260, life: 1.2 })
      }
      w.spawn = f.fast ? 0.4 : f.boss ? 1.5 : 0.75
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
    if (e.frostT > 0) e.frostT -= dt
    if (e.parT > 0) e.parT -= dt
    if (e.confT > 0) {
      e.confT -= dt
      if (e.backT <= 0 && Math.random() < D.confuseBack[0] * dt) e.backT = D.confuseBack[1]
    }
    if (e.frozen > 0) {
      e.frozen -= dt
      continue
    }
    if (e.stun > 0) {
      e.stun -= dt
      continue
    }
    // walk to the next cell of the maze; confused, it stumbles back to the one it came from
    let v = e.speed * pace(e) * dt
    let goal = e.tc
    if (e.backT > 0) {
      e.backT -= dt
      v *= 0.7
      goal = e.pc
    }
    const [gx, gy] = DF.cellXY(goal)
    const dx = gx - e.x
    const dy = gy - e.y
    const d = Math.hypot(dx, dy)
    if (d > 0.5) {
      e.dx = dx / d
      e.dy = dy / d
      if (Math.abs(dx) > 0.5) e.face = dx > 0 ? -1 : 1
    }
    if (d <= v) {
      e.x = gx
      e.y = gy
      if (goal === e.tc) {
        if (e.tc === DF.EXIT) {
          e.alive = false
          w.lives -= e.boss ? 5 : 1
          sfx('leak')
          continue
        }
        const n = DF.nextCell(w.flow, e.tc, e.pc)
        e.pc = e.tc
        e.tc = n
      }
    } else {
      e.x += (dx / d) * v
      e.y += (dy / d) * v
    }
    e.s = 100000 - (w.flow[e.tc] ?? 0) * DF.GRID.cell - (goal === e.tc ? Math.min(d, DF.GRID.cell) : DF.GRID.cell)
  }
  // buff towers lift the towers in their reach
  for (const tw of w.towers) tw.buff = 0
  for (const b of w.towers) {
    if (b.st.role !== 'buff') continue
    const [bx, by] = DF.cellXY(b.pad)
    for (const tw of w.towers) {
      if (tw === b || tw.st.role === 'buff') continue
      const [x, y] = DF.cellXY(tw.pad)
      if ((x - bx) ** 2 + (y - by) ** 2 <= b.st.range ** 2) tw.buff += DF.buffOf(b.lv, b.st.evos)
    }
  }
  // the towers shoot the one furthest along the path in reach
  for (const tw of w.towers) {
    if (tw.st.role === 'buff') continue
    tw.cd -= dt * (w.rally > 0 ? D.rally.rate : 1)
    if (tw.cd > 0) continue
    const [px, py] = DF.cellXY(tw.pad)
    let best: En | null = null
    for (const e of w.ens) {
      if (!e.alive || (e.x - px) ** 2 + (e.y - py) ** 2 > tw.st.range ** 2) continue
      if (!best || e.s > best.s) best = e
    }
    if (!best) continue
    tw.cd = tw.st.every
    tw.face = best.x > px ? -1 : 1
    const b: Bul = { x: px, y: py - 8, to: best, dmg: tw.st.dmg * (1 + tw.buff), tw, c: TYPE_COLOR[tw.st.type] ?? '#fff' }
    // paralysis strikes at once, as a bolt of lightning
    if (tw.st.role === 'par') {
      w.fx.push({ x: 0, y: 0, t: 0, s: '', c: '#ffe14d', pts: bolt(px, py - 10, best.x, best.y - 10), life: 0.25 })
      land(w, b, sfx)
      sfx('zap')
    } else w.buls.push(b)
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
  w.fx = w.fx.filter((f) => f.t < (f.life ?? 0.7))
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
  // the grid, faintly
  ctx.strokeStyle = 'rgba(255,255,255,.07)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let c = 1; c < DF.GRID.cols; c++) {
    ctx.moveTo(c * DF.GRID.cell, DF.GRID.cell)
    ctx.lineTo(c * DF.GRID.cell, H)
  }
  for (let r = 1; r < DF.GRID.rows; r++) {
    ctx.moveTo(0, r * DF.GRID.cell)
    ctx.lineTo(W, r * DF.GRID.cell)
  }
  ctx.stroke()
  // the way the wild ones take, worn into the grass
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const [c, lw] of [
    ['#a07a48', 26],
    ['#d9b77f', 19],
  ] as const) {
    ctx.strokeStyle = c
    ctx.lineWidth = lw
    ctx.beginPath()
    ctx.moveTo(-20, DF.cellXY(DF.SPAWN)[1])
    for (const k of w.route) ctx.lineTo(...DF.cellXY(k))
    ctx.lineTo(DF.cellXY(DF.EXIT)[0], H + 20)
    ctx.stroke()
  }
  // little arrows along it
  ctx.fillStyle = 'rgba(120,85,40,.55)'
  for (let i = 2; i < w.route.length - 1; i += 3) {
    const [x0, y0] = DF.cellXY(w.route[i])
    const [x1, y1] = DF.cellXY(w.route[i + 1])
    ctx.save()
    ctx.translate(x0, y0)
    ctx.rotate(Math.atan2(y1 - y0, x1 - x0))
    ctx.beginPath()
    ctx.moveTo(5, 0)
    ctx.lineTo(-3, -4)
    ctx.lineTo(-3, 4)
    ctx.fill()
    ctx.restore()
  }
  // the base at the end
  const [ex] = DF.cellXY(DF.EXIT)
  ctx.fillStyle = '#e5484d'
  ctx.fillRect(ex - 20, H - 22, 40, 22)
  ctx.fillStyle = '#fff'
  ctx.font = `700 10px ${font}`
  ctx.textAlign = 'center'
  ctx.fillText('ฐาน', ex, H - 8)
  // rocks
  for (const k of w.rocks) {
    const [x, y] = DF.cellXY(k)
    ctx.fillStyle = 'rgba(0,0,0,.18)'
    ctx.beginPath()
    ctx.ellipse(x, y + 9, 13, 4, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#8d8f96'
    ctx.strokeStyle = '#5d5f66'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x - 13, y + 8)
    ctx.lineTo(x - 11, y - 5)
    ctx.lineTo(x - 3, y - 11)
    ctx.lineTo(x + 8, y - 9)
    ctx.lineTo(x + 13, y + 1)
    ctx.lineTo(x + 11, y + 9)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = 'rgba(255,255,255,.3)'
    ctx.beginPath()
    ctx.ellipse(x - 3, y - 5, 5, 2.5, -0.4, 0, Math.PI * 2)
    ctx.fill()
  }
  // the chosen cell
  if (sel !== null) {
    const [x, y] = DF.cellXY(sel)
    const tw = w.towers.find((t) => t.pad === sel)
    const ok = tw || w.rocks.includes(sel) || canBlock(w, sel)
    ctx.fillStyle = ok ? 'rgba(255,255,255,.14)' : 'rgba(255,60,60,.12)'
    ctx.strokeStyle = ok ? 'rgba(255,255,255,.8)' : 'rgba(255,90,90,.8)'
    ctx.lineWidth = 1.5
    if (!w.rocks.includes(sel)) {
      ctx.beginPath()
      ctx.arc(x, y, tw ? tw.st.range : D.range, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.strokeStyle = ok ? '#ffe14d' : '#ff5a5a'
    ctx.lineWidth = 2.5
    ctx.strokeRect(x - DF.GRID.cell / 2 + 1, y - DF.GRID.cell / 2 + 1, DF.GRID.cell - 2, DF.GRID.cell - 2)
  }
  // towers, the higher ones first so the lower stand in front
  for (const tw of [...w.towers].sort((a, b) => a.pad - b.pad)) {
    const [x, y] = DF.cellXY(tw.pad)
    ctx.fillStyle = 'rgba(60,40,20,.45)'
    ctx.beginPath()
    ctx.ellipse(x, y + 9, 15, 6, 0, 0, Math.PI * 2)
    ctx.fill()
    if (tw.mon.rar === 'UR' || tw.mon.rar === 'LEG') {
      ctx.save()
      ctx.shadowColor = tw.mon.rar === 'LEG' ? '#b56cff' : `hsl(${(w.t * 120) % 360} 100% 60%)`
      ctx.shadowBlur = 16
      sprite(ctx, tw.st.sp, tw.mon.shiny, x, y - 6, 38 + tw.st.evos * 5, tw.face, TYPE_COLOR[tw.st.type])
      ctx.restore()
    } else sprite(ctx, tw.st.sp, tw.mon.shiny, x, y - 6, 38 + tw.st.evos * 5, tw.face, TYPE_COLOR[tw.st.type])
    ctx.fillStyle = 'rgba(0,0,0,.55)'
    ctx.fillRect(x - 12, y + 8, 24, 10)
    ctx.fillStyle = '#fff'
    ctx.font = `700 8px ${font}`
    ctx.textAlign = 'center'
    ctx.fillText('Lv' + tw.lv, x, y + 16)
  }
  // buff auras
  for (const tw of w.towers) {
    if (tw.st.role !== 'buff') continue
    const [x, y] = DF.cellXY(tw.pad)
    const k = (Math.sin(w.t * 3) + 1) / 2
    ctx.strokeStyle = `rgba(255,140,200,${0.25 + k * 0.35})`
    ctx.lineWidth = 2
    ctx.setLineDash([6, 5])
    ctx.beginPath()
    ctx.arc(x, y, tw.st.range, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
  }
  for (const tw of w.towers) {
    if (!tw.buff) continue
    const [x, y] = DF.cellXY(tw.pad)
    ctx.fillStyle = '#ff8cc8'
    ctx.font = `700 11px ${font}`
    ctx.fillText('♥', x + 16, y - 18 + Math.sin(w.t * 4 + tw.pad) * 2)
  }
  if (w.rally > 0)
    for (const tw of w.towers) {
      const [x, y] = DF.cellXY(tw.pad)
      ctx.strokeStyle = 'rgba(255,170,60,.7)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(x, y - 4, 22 + Math.sin(w.t * 10) * 2, 0, Math.PI * 2)
      ctx.stroke()
    }
  // the wild ones
  for (const e of w.ens) {
    const s = e.boss ? 62 : 32
    // a boss shines: turning rays and a pulsing glow
    if (e.boss) {
      const k = (Math.sin(w.t * 4) + 1) / 2
      ctx.save()
      ctx.translate(e.x, e.y - 8)
      ctx.rotate(w.t * 0.8)
      ctx.fillStyle = `rgba(255,220,90,${0.18 + k * 0.12})`
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(-7, 70)
        ctx.lineTo(7, 70)
        ctx.fill()
      }
      ctx.restore()
      const gr = ctx.createRadialGradient(e.x, e.y - 8, 4, e.x, e.y - 8, 52 + k * 8)
      gr.addColorStop(0, 'rgba(255,240,170,.65)')
      gr.addColorStop(1, 'rgba(255,120,60,0)')
      ctx.fillStyle = gr
      ctx.beginPath()
      ctx.arc(e.x, e.y - 8, 60 + k * 8, 0, Math.PI * 2)
      ctx.fill()
    }
    // runners kick up dust
    if (e.fast && !e.frozen && !e.stun) {
      ctx.fillStyle = 'rgba(160,120,70,.35)'
      for (let i = 1; i <= 3; i++) {
        const back = { x: e.x - e.dx * i * 7, y: e.y - e.dy * i * 7 }
        ctx.beginPath()
        ctx.arc(back.x + Math.sin(w.t * 20 + i) * 2, back.y + 10, 5 - i, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.fillStyle = 'rgba(0,0,0,.2)'
    ctx.beginPath()
    ctx.ellipse(e.x, e.y + s * 0.3, s * 0.3, s * 0.1, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.save()
    if (e.flash > 0) ctx.filter = 'brightness(2)'
    else if (e.frozen > 0) ctx.filter = 'grayscale(.6) brightness(1.3) hue-rotate(170deg)'
    else if (e.frostT > 0) ctx.filter = 'hue-rotate(160deg) saturate(.7) brightness(1.1)'
    else if (e.poisonT > 0) ctx.filter = 'hue-rotate(250deg)'
    sprite(ctx, e.sp, false, e.x, e.y - s * 0.15, s, e.face, '#ccc')
    ctx.restore()
    const top = e.y - s * 0.62
    // frost: ice crystals around it, a block of ice when frozen solid
    if (e.frozen > 0) {
      ctx.fillStyle = 'rgba(190,240,255,.45)'
      ctx.strokeStyle = 'rgba(255,255,255,.9)'
      ctx.lineWidth = 1.5
      ctx.fillRect(e.x - s * 0.38, e.y - s * 0.55, s * 0.76, s * 0.8)
      ctx.strokeRect(e.x - s * 0.38, e.y - s * 0.55, s * 0.76, s * 0.8)
    }
    if (e.frostT > 0 || e.frozen > 0) {
      ctx.fillStyle = '#dff8ff'
      for (let i = 0; i < 4; i++) {
        const a = w.t * 1.5 + (i * Math.PI) / 2
        const cx = e.x + Math.cos(a) * s * 0.42
        const cy = e.y - s * 0.15 + Math.sin(a) * s * 0.3
        ctx.save()
        ctx.translate(cx, cy)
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
    // paralysis: sparks crackling round it
    if (e.parT > 0) {
      ctx.strokeStyle = '#ffe14d'
      ctx.lineWidth = 1.8
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2
        const x0 = e.x + Math.cos(a) * s * 0.3
        const y0 = e.y - s * 0.15 + Math.sin(a) * s * 0.3
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x0 + 4, y0 + 3)
        ctx.lineTo(x0 + 1, y0 + 6)
        ctx.lineTo(x0 + 6, y0 + 9)
        ctx.stroke()
      }
    }
    // confusion: little stars circling over its head
    if (e.confT > 0) {
      for (let i = 0; i < 3; i++) {
        const a = w.t * 5 + (i * Math.PI * 2) / 3
        ctx.fillStyle = i === 0 ? '#ffe14d' : '#d7a8ff'
        ctx.font = `700 10px ${font}`
        ctx.fillText('★', e.x + Math.cos(a) * 11, top - 6 + Math.sin(a) * 4)
      }
    }
    const bw = e.boss ? 50 : 26
    ctx.fillStyle = 'rgba(0,0,0,.5)'
    ctx.fillRect(e.x - bw / 2, top, bw, 4)
    ctx.fillStyle = e.boss ? '#ff4d6d' : '#ffb347'
    ctx.fillRect(e.x - bw / 2, top, bw * Math.max(0, e.hp / e.max), 4)
    if (e.stun > 0 && e.parT <= 0) {
      ctx.fillStyle = '#ffe14d'
      ctx.font = `700 11px ${font}`
      ctx.fillText('✦', e.x, top - 4)
    }
  }
  // shots: plain orbs for damage, ice shards for frost, rippling rings for confusion
  for (const b of w.buls) {
    const r = b.tw.st.role
    if (r === 'frost') {
      const a = Math.atan2(b.to.y - b.y, b.to.x - b.x)
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.rotate(a)
      ctx.fillStyle = '#c8f4ff'
      ctx.strokeStyle = '#4fb8e8'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(8, 0)
      ctx.lineTo(0, -3.5)
      ctx.lineTo(-6, 0)
      ctx.lineTo(0, 3.5)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    } else if (r === 'confuse') {
      ctx.strokeStyle = b.tw.st.type === 'ghost' ? '#9b6bff' : '#ff6bd5'
      ctx.lineWidth = 2
      for (let i = 0; i < 2; i++) {
        ctx.beginPath()
        ctx.arc(b.x, b.y, 3 + i * 3 + Math.sin(w.t * 20) * 1.2, 0, Math.PI * 2)
        ctx.stroke()
      }
    } else {
      ctx.fillStyle = b.c
      ctx.beginPath()
      ctx.arc(b.x, b.y, r === 'heavy' ? 6 : r === 'rapid' ? 3 : 4.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
  for (const f of w.fx) {
    const a = 1 - f.t / (f.life ?? 0.7)
    ctx.globalAlpha = a
    if (f.pts) {
      ctx.strokeStyle = f.c
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.shadowColor = f.c
      ctx.shadowBlur = 10
      f.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.stroke()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.shadowBlur = 0
    } else if (f.ring) {
      ctx.strokeStyle = f.c
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(f.x, f.y, f.ring * (0.4 + f.t / (f.life ?? 0.7) * 0.7), 0, Math.PI * 2)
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
  const txt = `ด่าน ${w.wave} · ❤ ${w.lives} · 💰 ${w.gold}`
  ctx.strokeText(txt, 8, 22)
  ctx.fillText(txt, 8, 22)
  if (w.inWave) {
    ctx.font = `500 11px ${font}`
    const left = `เหลือ ${w.queue.length + w.ens.length} ตัว · ล้มแล้ว ${w.kills}`
    ctx.strokeText(left, 8, 38)
    ctx.fillText(left, 8, 38)
  }
  // the wave's name, big for a few seconds
  if (w.banner) {
    const b = w.banner
    ctx.globalAlpha = Math.min(1, (3 - b.t) / 0.6, b.t / 0.2)
    ctx.fillStyle = b.kind === 'boss' ? 'rgba(120,20,20,.75)' : b.kind === 'fast' ? 'rgba(140,90,20,.7)' : 'rgba(0,0,0,.55)'
    ctx.fillRect(0, H / 2 - 44, W, 70)
    ctx.textAlign = 'center'
    ctx.font = `800 20px ${font}`
    ctx.fillStyle = b.kind === 'boss' ? '#ffd23f' : '#fff'
    ctx.fillText(b.s, W / 2, H / 2 - 14)
    ctx.font = `600 13px ${font}`
    ctx.fillStyle = '#fff'
    ctx.fillText(b.sub, W / 2, H / 2 + 10)
    ctx.globalAlpha = 1
  }
  // the player's skills
  for (const [k, label, cd, full, col] of [
    ['rally', 'ปลุกใจ', w.cdRally, D.rally.cd, '#ffb347'],
    ['hail', 'ลูกเห็บ', w.cdHail, D.hail.cd, '#9fe3ff'],
  ] as const) {
    const p = SKILL_AT[k]
    ctx.fillStyle = cd > 0 ? 'rgba(0,0,0,.5)' : col
    ctx.beginPath()
    ctx.arc(p.x, p.y, 22, 0, Math.PI * 2)
    ctx.fill()
    if (cd > 0) {
      ctx.fillStyle = 'rgba(255,255,255,.3)'
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.arc(p.x, p.y, 22, -Math.PI / 2, -Math.PI / 2 + (1 - cd / full) * Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(p.x, p.y, 22, 0, Math.PI * 2)
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.font = `700 10px ${font}`
    ctx.fillStyle = cd > 0 ? '#fff' : '#3a2400'
    ctx.fillText(cd > 0 ? String(Math.ceil(cd)) : label, p.x, p.y + 4)
  }
}
/** Where the skill buttons sit on the field (an empty corner). */
const SKILL_AT = { rally: { x: 30, y: 500 }, hail: { x: 30, y: 448 } }

/* ---------- the screen ---------- */
type Phase = 'ready' | 'play' | 'over'
const loadSnap = (): Snap | null => {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE) || 'null') as Snap | null
    // a run saved before the maze stood on pads that are gone
    return s && s.v === 2 ? s : null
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
      else if (s === 'zap') {
        if (now - at < 90) return
        at = now
        beep(1800 + Math.random() * 400, 0.04, 'sawtooth', 0.012)
      }
    }
  }, [])

  const save = (w: DWorld) => {
    const s: Snap = { v: 2, rocks: w.rocks, wave: w.wave, lives: w.lives, gold: w.gold, slots: w.slots, kills: w.kills, towers: w.towers.map((t) => ({ id: t.mon.id, pad: t.pad, lv: t.lv })) }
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
      Object.assign(w, { wave: resume.wave, lives: resume.lives, gold: resume.gold, slots: resume.slots, kills: resume.kills, cleared: resume.wave - 1, rocks: resume.rocks ?? w.rocks })
      for (const t of resume.towers) {
        const mon = g.mons.find((x) => x.id === t.id)
        if (!mon) continue
        w.towers.push(newTower(t.pad, { ...mon }, t.lv))
      }
      reflow(w)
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
    if (world.current)
      for (const k of ['rally', 'hail'] as const) {
        const p = SKILL_AT[k]
        if ((p.x - x) ** 2 + (p.y - y) ** 2 < 26 * 26) {
          const ok = k === 'rally' ? useRally(world.current) : useHail(world.current)
          if (ok) chime(k === 'rally' ? [392, 523, 659, 784] : [1319, 1175, 1047, 1319], 60, k === 'rally' ? 'square' : 'sine')
          return
        }
      }
    const k = DF.cellAt(x, y)
    setSel(k >= 0 && k !== sel && !DF.noBuild(k) ? k : null)
  }

  if (!open) return null
  const w = world.current
  const st = g.trainer.stats ?? {}
  const tw = w && sel !== null ? w.towers.find((t) => t.pad === sel) : undefined
  // the strongest partners first
  const free = w ? g.mons.filter((x) => !w.towers.some((t) => t.mon.id === x.id)).sort((a, b) => DF.towerStats(b).dmg / DF.towerStats(b).every - DF.towerStats(a).dmg / DF.towerStats(a).every) : []
  const ROLE_TH: Record<DF.Role, string> = {
    splash: 'ดาเมจ: ระเบิดวงกว้าง',
    frost: 'สถานะ: แช่แข็ง ทำให้ช้า',
    par: 'สถานะ: อัมพาต สายฟ้า',
    poison: 'ดาเมจ: พิษต่อเนื่อง',
    confuse: 'สถานะ: สับสน เดินช้า/ถอยหลัง',
    snipe: 'ดาเมจ: สไนเปอร์ ยิงไกล คริ',
    heavy: 'ดาเมจ: หมัดหนัก มึนงง',
    rapid: 'ดาเมจ: ยิงรัว',
    buff: 'บัฟ: เพิ่มพลังป้อมรอบตัว',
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
                แตะช่องว่างตรงไหนก็ได้เพื่อวางโปเกมอน (วางได้ {w.towers.length}/{w.slots} ตัว) หรือก้อนหิน 💰{D.rock} · ศัตรูเดินอ้อมป้อมและหิน <b>สร้างเขาวงกตให้ทางยาวๆ</b> แต่ห้ามปิดทางตัน · ศัตรูถึงฐานเสีย ❤ (บอส 5)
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
                    {TYPE_TH[tw.st.type] ?? tw.st.type} · {ROLE_TH[tw.st.role]} ·{' '}
                    {tw.st.role === 'buff'
                      ? `ป้อมในวงดาเมจ +${Math.round(DF.buffOf(tw.lv, tw.st.evos) * 100)}% · ระยะ ${Math.round(tw.st.range)}`
                      : `ดาเมจ ${Math.round(tw.st.dmg * (1 + tw.buff))}${tw.buff ? ` (บัฟ +${Math.round(tw.buff * 100)}%)` : ''} · ${(1 / tw.st.every).toFixed(1)} นัด/วิ · ระยะ ${Math.round(tw.st.range)} · ล้ม ${tw.kills}`}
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
            {sel !== null && w.rocks.includes(sel) && (
              <div className="center">
                <p className="hint center">ก้อนหินของเขาวงกต</p>
                <button className="btn ghost" onClick={() => (breakRock(w, sel), setSel(null))}>
                  ทุบหินทิ้ง (+{D.rock})
                </button>
              </div>
            )}
            {sel !== null && !tw && !w.rocks.includes(sel) && !canBlock(w, sel) && <p className="hint center">วางตรงนี้ไม่ได้: จะปิดทางตันหรือมีศัตรูยืนอยู่</p>}
            {sel !== null && !tw && !w.rocks.includes(sel) && canBlock(w, sel) && (
              <div className="center">
                <button className="btn" disabled={w.gold < D.rock} onClick={() => (placeRock(w, sel), setSel(null))}>
                  🪨 วางก้อนหิน 💰{D.rock}
                </button>
              </div>
            )}
            {sel !== null && !tw && !w.rocks.includes(sel) && canBlock(w, sel) && w.towers.length >= w.slots && (
              <div className="center">
                <p className="hint center">ช่องวางเต็มแล้ว ({w.slots} ตัว)</p>
                <button className="btn red" disabled={w.gold < DF.slotCost(w.slots)} onClick={() => openSlot(w) && setTick((t) => t + 1)}>
                  {DF.slotCost(w.slots) === Infinity ? 'เปิดช่องครบแล้ว' : `เปิดช่องวางเพิ่ม 💰${DF.slotCost(w.slots)}`}
                </button>
              </div>
            )}
            {sel !== null && !tw && !w.rocks.includes(sel) && canBlock(w, sel) && w.towers.length < w.slots && (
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
                        {ROLE_TH[s.role]}
                        {s.role === 'buff' ? '' : ` · ${Math.round(s.dmg / s.every)}/วิ`}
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
                <b>เขาวงกต</b>: สนามเป็นตาราง แตะช่องว่างเพื่อวางโปเกมอนตัวไหนก็ได้ที่มี (ทั้งทีมและกล่อง) หรือ<b>ก้อนหิน</b> 💰{D.rock} (ทุบคืนเงินเต็ม) · ศัตรูเดินทางที่สั้นที่สุดอ้อมสิ่งกีดขวาง ยิ่งทางวกวนยิ่งโดนยิงนาน · ห้ามปิดทางตัน · เริ่มวางโปเกมอนได้ {D.freeSlots} ตัว ใช้ทองเปิดเพิ่มได้ถึง {D.slots.length} ตัว
              </li>
              <li>
                ด่านแรกเป็นฝูง Rattata แล้ว<b>เปลี่ยนเป็นฝูงตัวอื่นทีละด่าน</b> แข็งขึ้นเรื่อยๆ · ทุก {D.swarmEvery} ด่านเป็น<b>ฝูงวิ่งเร็ว</b> (Ponyta, Rapidash, Tauros, Dodrio…) · ตั้งแต่ด่าน {D.mixFrom} มี<b>ฝูงผสม</b>
              </li>
              <li>
                <b>ป้อมดาเมจ</b>: ไฟระเบิดวงกว้าง · หญ้า/พิษ/แมลงพิษ · ความมืดสไนเปอร์ · ต่อสู้/หิน/ดิน/เหล็กหมัดหนัก · ปกติ/บิน/มังกรยิงรัว
              </li>
              <li>
                <b>ป้อมสถานะ</b>: น้ำ/น้ำแข็ง<b>แช่แข็ง</b>ให้ช้า (น้ำแข็งอาจแข็งทั้งตัว) · ไฟฟ้า<b>อัมพาต</b>ยิงสายฟ้า ช้าและหยุดชะงัก · พลังจิต/ผีทำให้<b>สับสน</b> เดินช้าและเดินถอยหลัง · <b>ป้อมบัฟ</b>: แฟรี่เพิ่มดาเมจป้อมรอบตัว
              </li>
              <li>
                สกิลของเรามุมซ้ายล่าง: <b>ปลุกใจ</b> ทุกป้อมยิงเร็วขึ้น {D.rally.sec} วิ · <b>ลูกเห็บ</b> แช่แข็งศัตรูทั้งสนาม {D.hail.sec} วิ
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
