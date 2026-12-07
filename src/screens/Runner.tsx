import { useCallback, useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import { runnerLeft, type RunReward } from '../engine/runner'
import * as A from '../actions'
import { line } from '../engine/lines'
import { beep, chime } from '../media'
import { Coin, Sprite } from '../components/common'

// Logical playfield; the canvas is scaled to the screen width.
const W = 360
const H = 260
const GROUND = 216
const PX = 54 // partner's left edge
const PS = 54 // partner's size
const C = T.RUNNER

type Ob = { x: number; w: number; h: number; kind: 0 | 1 }
type Co = { x: number; y: number; got: boolean } // y = height of the centre above the ground
type Pop = { x: number; y: number; t: number }
type World = {
  t: number
  dist: number
  speed: number
  y: number // partner's feet above the ground
  vy: number
  jumps: number
  next: number
  obs: Ob[]
  coins: Co[]
  pops: Pop[]
  got: number
}

const fresh = (): World => ({ t: 0, dist: 0, speed: C.speedStart, y: 0, vy: 0, jumps: 0, next: 220, obs: [], coins: [], pops: [], got: 0 })

function spawn(w: World, rnd = Math.random) {
  const x0 = W + 40
  const p = rnd()
  if (p < 0.4) {
    // one obstacle with an arc of coins over it
    const h = 22 + Math.floor(rnd() * 26)
    const wd = 18 + Math.floor(rnd() * 16)
    w.obs.push({ x: x0, w: wd, h, kind: rnd() < 0.5 ? 0 : 1 })
    for (let i = -2; i <= 2; i++) w.coins.push({ x: x0 + wd / 2 + i * 26, y: h + 30 + (1 - (i / 2) ** 2) * 34, got: false })
  } else if (p < 0.62) {
    // easy coins along the ground
    for (let i = 0; i < 5; i++) w.coins.push({ x: x0 + i * 26, y: 20, got: false })
  } else if (p < 0.82) {
    // a high line that needs the double jump, then an obstacle
    for (let i = 0; i < 4; i++) w.coins.push({ x: x0 + i * 26, y: 160, got: false })
    w.obs.push({ x: x0 + 190, w: 22, h: 26, kind: 1 })
  } else {
    // a long low obstacle
    w.obs.push({ x: x0, w: 52, h: 22, kind: 0 })
    w.coins.push({ x: x0 + 26, y: 70, got: false })
  }
  w.next = 240 + rnd() * 170 + w.speed * 0.3 + (p >= 0.62 && p < 0.82 ? 190 : 0)
}

/** Advances the world; returns false when the partner hit an obstacle. */
function step(w: World, dt: number, onCoin: () => void) {
  w.t += dt
  w.speed = Math.min(C.speedMax, C.speedStart + w.t * C.accel)
  const dx = w.speed * dt
  w.dist += dx
  w.vy -= C.gravity * dt
  w.y += w.vy * dt
  if (w.y <= 0) {
    w.y = 0
    w.vy = 0
    w.jumps = 0
  }
  for (const o of w.obs) o.x -= dx
  for (const c of w.coins) c.x -= dx
  for (const p of w.pops) p.t += dt
  w.obs = w.obs.filter((o) => o.x + o.w > -20)
  w.coins = w.coins.filter((c) => c.x > -20 && !c.got)
  w.pops = w.pops.filter((p) => p.t < 0.6)
  w.next -= dx
  if (w.next <= 0) spawn(w)

  const cx = PX + PS / 2
  const cy = w.y + PS / 2
  for (const c of w.coins) {
    if (!c.got && Math.abs(c.x - cx) < 24 && Math.abs(c.y - cy) < 30) {
      c.got = true
      w.got++
      w.pops.push({ x: c.x, y: c.y, t: 0 })
      onCoin()
    }
  }
  for (const o of w.obs) if (PX + PS - 14 > o.x && PX + 14 < o.x + o.w && w.y < o.h - 6) return false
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

function sky(hour: number): [string, string, boolean] {
  if (hour >= 5 && hour < 7) return ['#ffc6a8', '#fff0dc', false]
  if (hour >= 7 && hour < 17) return ['#8fd0ff', '#e8f7ff', false]
  if (hour >= 17 && hour < 19) return ['#ff9a7a', '#ffd9a8', false]
  return ['#0d1a3a', '#2a3f6e', true]
}

function draw(ctx: CanvasRenderingContext2D, w: World) {
  const [c1, c2, night] = sky(new Date().getHours())
  const g = ctx.createLinearGradient(0, 0, 0, GROUND)
  g.addColorStop(0, c1)
  g.addColorStop(1, c2)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  // two layers of hills drifting at different speeds
  const hill = (off: number, base: number, amp: number, len: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, GROUND)
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, base - Math.sin((x + off) / len) * amp - Math.sin((x + off) / (len * 0.37)) * amp * 0.3)
    ctx.lineTo(W, GROUND)
    ctx.fill()
  }
  hill(w.dist * 0.12, 168, 24, 70, night ? '#1d3358' : '#9bd8a4')
  hill(w.dist * 0.3, 192, 14, 46, night ? '#1a4a3c' : '#5fbf78')

  ctx.fillStyle = night ? '#16402f' : '#3fa35f'
  ctx.fillRect(0, GROUND, W, H - GROUND)
  ctx.fillStyle = night ? '#0f2e22' : '#2f8a4d'
  ctx.fillRect(0, GROUND, W, 4)
  ctx.fillStyle = night ? '#1f5a43' : '#63c07f'
  for (let x = -((w.dist * 1) % 46); x < W; x += 46) ctx.fillRect(x, GROUND + 16, 18, 3)

  // shadow under the partner shrinks as it rises
  const sh = Math.max(0.35, 1 - w.y / 220)
  ctx.fillStyle = '#0003'
  ctx.beginPath()
  ctx.ellipse(PX + PS / 2, GROUND + 3, 18 * sh, 4 * sh, 0, 0, Math.PI * 2)
  ctx.fill()

  for (const o of w.obs) {
    if (o.kind === 0) {
      ctx.fillStyle = '#7d8794'
      rr(ctx, o.x, GROUND - o.h, o.w, o.h, 8)
      ctx.fill()
      ctx.fillStyle = '#a9b2bd'
      rr(ctx, o.x + 4, GROUND - o.h + 4, o.w * 0.45, o.h * 0.3, 4)
      ctx.fill()
    } else {
      ctx.fillStyle = '#8a5a3a'
      rr(ctx, o.x, GROUND - o.h, o.w, o.h, 4)
      ctx.fill()
      ctx.fillStyle = '#c99a6b'
      rr(ctx, o.x - 2, GROUND - o.h - 3, o.w + 4, 8, 4)
      ctx.fill()
    }
  }

  for (const c of w.coins) {
    const y = GROUND - c.y + Math.sin(w.t * 6 + c.x / 30) * 2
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

  ctx.font = '600 13px Mitr, sans-serif'
  ctx.textAlign = 'center'
  for (const p of w.pops) {
    ctx.fillStyle = `rgba(255, 201, 60, ${1 - p.t / 0.6})`
    ctx.fillText('+1', p.x, GROUND - p.y - 12 - p.t * 50)
  }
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
  const world = useRef<World>(fresh())
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const [scale, setScale] = useState(1)

  // size the canvas to the screen
  useEffect(() => {
    if (!open) return
    const fit = () => {
      const s = Math.min(window.innerWidth, 560) / W
      setScale(s)
      const c = canvas.current
      if (!c) return
      const dpr = Math.min(3, window.devicePixelRatio || 1)
      c.width = Math.round(W * s * dpr)
      c.height = Math.round(H * s * dpr)
      const ctx = c.getContext('2d')!
      ctx.setTransform(s * dpr, 0, 0, s * dpr, 0, 0)
      draw(ctx, world.current)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open])

  useEffect(() => {
    if (open) {
      world.current = fresh()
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
      const tilt = w.y > 0 ? Math.max(-14, Math.min(14, -w.vy / 45)) : 0
      el.style.transform = `translate(${PX * scale}px, ${-(H - GROUND + w.y) * scale}px) rotate(${tilt}deg)`
    },
    [scale],
  )

  useEffect(() => {
    place(world.current)
  }, [place, phase])

  // the game loop
  useEffect(() => {
    if (!open || phase !== 'play') return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = performance.now()
    let hudAt = 0
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = world.current
      const alive = step(w, dt, () => beep(1320, 0.05, 'square', 0.035))
      draw(ctx, w)
      place(w)
      if (now - hudAt > 120) {
        hudAt = now
        setHud({ got: w.got, m: Math.floor(w.dist / C.pxPerMeter) })
      }
      if (!alive) {
        beep(160, 0.25, 'sawtooth', 0.05)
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
    world.current = fresh()
    setHud({ got: 0, m: 0 })
    setReward(null)
    setNote('')
    setPhase('play')
  }

  const jump = useCallback(() => {
    if (phaseRef.current !== 'play') return
    const w = world.current
    if (w.jumps >= 2) return
    w.vy = w.jumps === 0 ? C.jump : C.doubleJump
    w.jumps++
    if (w.y <= 0) w.y = 0.01
    beep(w.jumps === 1 ? 520 : 700, 0.06, 'sine', 0.04)
  }, [])

  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault()
        jump()
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, jump])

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
        <button className="x" onClick={onClose} disabled={phase === 'play'} aria-label="ปิด">
          ×
        </button>
      </div>

      <div
        className="runfield"
        style={{ width: W * scale, height: H * scale }}
        onPointerDown={(e) => {
          e.preventDefault()
          jump()
        }}
      >
        <canvas ref={canvas} style={{ width: W * scale, height: H * scale }} />
        <div ref={mon} className="runmon" style={{ width: PS * scale, height: PS * scale }}>
          <Sprite id={m.sp} shiny={m.shiny} />
        </div>
      </div>

      <div className="runpanel">
        {phase === 'play' && <p className="hint center">แตะจอเพื่อกระโดด แตะอีกครั้งกลางอากาศเพื่อกระโดดสองชั้น</p>}

        {phase === 'ready' && (
          <>
            <p className="hint">
              แตะจอเพื่อกระโดดข้ามหินและตอไม้ แตะซ้ำกลางอากาศเพื่อกระโดดสองชั้น เก็บเหรียญให้ได้มากที่สุด ยิ่งวิ่งไกลยิ่งเร็ว · เล่น 1 รอบใช้พลังงาน{' '}
              {C.energy} และความอิ่ม {C.hunger} · วันนี้รับเหรียญจากมินิเกมได้อีก {left}
            </p>
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
              เริ่มวิ่ง!
            </button>
            <button className="btn ghost" onClick={onClose}>
              กลับ
            </button>
          </>
        )}

        {phase === 'over' && reward && (
          <>
            <p className="result">
              วิ่งได้ <b>{hud.m} ม.</b>
              {reward.best && hud.m >= C.minMeters ? ' · สถิติใหม่!' : ''}
            </p>
            <ul className="loot">
              <li>
                <span>เหรียญ{reward.capped ? ` (ครบโควตาวันนี้ ${C.coinsPerDay})` : ''}</span>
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
