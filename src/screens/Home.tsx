import { useEffect, useRef, useState } from 'react'
import { store, ui, useGame, type UiEvent } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import { ITEMS } from '../engine/items'
import { line, TYPE_FX, WISH } from '../engine/lines'
import { activeWish } from '../engine/play'
import { beep } from '../media'
import * as A from '../actions'
import { Bar, Coin, Hearts, Sheet, Sprite, mmss, useNow } from '../components/common'
import { claimsLeft } from '../engine/workout'
import FitSheet from './Fit'
import BagSheet from './Bag'
import Runner from './Runner'
import Boss from './Boss'
import Gym from './Gym'
import Gacha from './Gacha'
import Royale from './Royale'
import Defense from './Defense'
import EvoTD from './EvoTD'
import { packsNow } from '../engine/gacha'
import { badges, GYMS, topFloor } from '../engine/battle'
import { Fishing, Memory, Shadow, Whack } from './Mini'
import { runnerLeft } from '../engine/runner'

type Fx = { id: number; glyph: string; color: string; left: number; bottom: number; dx: number; delay: number }

function skyFor(h: number) {
  if (h >= 5 && h < 7) return ['#ffc6a8', '#fff0dc', 'dawn']
  if (h >= 7 && h < 17) return ['#8fd0ff', '#e8f7ff', 'day']
  if (h >= 17 && h < 19) return ['#ff9a7a', '#ffd9a8', 'dusk']
  return ['#0d1a3a', '#2a3f6e', 'night']
}

export function Scene({ onEvolve }: { onEvolve: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const [anim, setAnim] = useState('')
  const [bubble, setBubble] = useState<string | null>(null)
  const [fx, setFx] = useState<Fx[]>([])
  const [hitKey, setHitKey] = useState(0)
  const [punchMode, setPunchMode] = useState(false)
  const animT = useRef<ReturnType<typeof setTimeout>>()
  const bubT = useRef<ReturnType<typeof setTimeout>>()
  const fxId = useRef(0)
  const scene = useRef<HTMLElement>(null)
  // where the partner stands: px left or right of the middle
  const [pos, setPos] = useState(0)
  const [walk, setWalk] = useState({ ms: 400, flip: false, on: false })
  const [toy, setToy] = useState<number | null>(null)
  const posRef = useRef(0)
  const toyRef = useRef(false)
  const walkT = useRef<ReturnType<typeof setTimeout>>()
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const gest = useRef({ id: -1, x: 0, y: 0, dist: 0, stroked: false, hugged: false, taps: [] as number[] })
  const hugT = useRef<ReturnType<typeof setTimeout>>()
  const now = useNow(60000)
  const [c1, c2, phase] = skyFor(new Date(now).getHours())

  useEffect(
    () =>
      ui.on((e: UiEvent) => {
        if (e.type === 'say') {
          setBubble(e.text)
          clearTimeout(bubT.current)
          bubT.current = setTimeout(() => setBubble(null), 2800)
        } else if (e.type === 'anim') {
          if (e.name === 'punchmode' || e.name === '') {
            setPunchMode(e.name === 'punchmode')
            if (e.name === '') setAnim('')
            return
          }
          setAnim('')
          requestAnimationFrame(() => setAnim(e.name))
          clearTimeout(animT.current)
          animT.current = setTimeout(() => setAnim(''), e.ms)
          if (e.name === 'punch') setHitKey((k) => k + 1)
        } else if (e.type === 'fx') {
          const [dg, dc] = TYPE_FX[E.sp(m.sp).types[0]] ?? TYPE_FX.normal
          const at = (posRef.current / (scene.current?.clientWidth || 360)) * 100 // particles rise from where the partner stands
          const items: Fx[] = Array.from({ length: e.n ?? 3 }, (_, i) => ({
            id: ++fxId.current,
            glyph: e.glyph ?? dg,
            color: e.color ?? dc,
            left: 40 + at + Math.random() * 20,
            bottom: 150 + Math.random() * 40,
            dx: Math.random() * 90 - 45,
            delay: i * 0.08,
          }))
          setFx((f) => [...f, ...items])
          const ids = new Set(items.map((x) => x.id))
          setTimeout(() => setFx((f) => f.filter((x) => !ids.has(x.id))), 1600)
        }
      }),
    [m.sp],
  )

  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms))
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout)
      clearTimeout(walkT.current)
      clearTimeout(hugT.current)
    },
    [],
  )

  /** Walks the partner to `x` px from the middle; returns how long the walk takes. */
  const walkTo = (x: number) => {
    const half = Math.max(0, (scene.current?.clientWidth ?? 320) / 2 - 90)
    const to = Math.max(-half, Math.min(half, x))
    const d = Math.abs(to - posRef.current)
    if (d < 6) return 0
    const ms = 250 + d * 3.2
    setWalk({ ms, flip: to > posRef.current, on: true })
    posRef.current = to
    setPos(to)
    clearTimeout(walkT.current)
    walkT.current = setTimeout(() => setWalk((w) => ({ ...w, on: false })), ms)
    return ms
  }
  const walkRef = useRef(walkTo)
  walkRef.current = walkTo

  // idle life: chatter, a stroll, and now and then a wish
  useEffect(() => {
    const t = setInterval(() => {
      const g2 = store.get()
      if (!g2 || document.querySelector('.sheet.on, .runner')) return
      const a = E.activeMon(g2)
      if (a.act || a.sleeping || toyRef.current) return
      const had = a.wish
      A.maybeWish()
      if (E.activeMon(store.get()!).wish !== had) return
      const r = Math.random()
      if (r < 0.3) ui.say(line(a.mood < 25 || a.hunger < 15 ? 'sad' : 'idle', a.bond))
      else if (r < 0.65) walkRef.current((Math.random() * 2 - 1) * 400)
    }, 12000)
    return () => clearInterval(t)
  }, [])

  const free = !m.sleeping && !m.act && !punchMode
  // back to the middle to sleep, train or switch partner
  useEffect(() => {
    if (!free) {
      posRef.current = 0
      setPos(0)
      setWalk({ ms: 400, flip: false, on: false })
    }
  }, [free, m.id])

  const throwBall = () => {
    if (toyRef.current || !free || !A.playBall()) return
    const half = Math.max(40, (scene.current?.clientWidth ?? 320) / 2 - 90)
    const x = (posRef.current > 0 ? -1 : 1) * half * (0.55 + Math.random() * 0.45)
    toyRef.current = true
    setToy(x)
    later(() => {
      const ms = walkRef.current(x)
      later(() => {
        setToy(null)
        A.ballDone()
        later(() => {
          toyRef.current = false
          walkRef.current(0)
        }, 1300)
      }, ms + 80)
    }, 600)
  }

  // On the partner: a tap pets, rubbing back and forth strokes, holding hugs, fast taps tickle.
  const G = gest.current
  const endTouch = () => {
    clearTimeout(hugT.current)
    G.id = -1
  }
  const touch = {
    onPointerDown: (e: React.PointerEvent) => {
      Object.assign(G, { id: e.pointerId, x: e.clientX, y: e.clientY, dist: 0, stroked: false, hugged: false })
      clearTimeout(hugT.current)
      hugT.current = setTimeout(() => {
        if (G.id < 0 || G.stroked) return
        G.hugged = true
        A.hug()
      }, 550)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (G.id !== e.pointerId || G.hugged) return
      G.dist += Math.abs(e.clientX - G.x) + Math.abs(e.clientY - G.y)
      G.x = e.clientX
      G.y = e.clientY
      if (G.dist < 70) return
      G.dist = 0
      G.stroked = true
      clearTimeout(hugT.current)
      A.stroke()
    },
    onPointerUp: (e: React.PointerEvent) => {
      const tap = G.id === e.pointerId && !G.stroked && !G.hugged
      endTouch()
      if (!tap) return
      const t = performance.now()
      G.taps = G.taps.filter((x) => t - x < 900)
      G.taps.push(t)
      if (G.taps.length >= 4) {
        G.taps = []
        A.tickle()
      } else A.pet()
    },
    onPointerCancel: endTouch,
    onPointerLeave: endTouch,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // keyboard and screen readers: pointer taps are handled above
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 0) A.pet()
    },
  }

  const wish = activeWish(m)
  const base = m.sleeping ? 'sleep' : m.act ? (m.act.type === 'med' ? 'med' : 'run') : m.mood < 25 || m.hunger < 15 ? 'sad' : 'idle'
  const cls = ['scene', phase, wish && 'haswish', m.sleeping && 'sleeping', m.act?.type === 'med' && 'meditating', m.act && m.act.type !== 'med' && 'running', punchMode ? 'punching' : '']
    .filter(Boolean)
    .join(' ')
  const evos = E.eligibleEvos(m, g.trainer.inv)

  return (
    <section
      ref={scene}
      className={cls}
      style={{ background: `linear-gradient(${c1}, ${c2} 65%)`, ['--px' as string]: pos + 'px', ['--pd' as string]: walk.ms + 'ms' }}
      aria-label="ฉากคู่หู"
      onPointerDown={(e) => {
        // a tap on the ground calls the partner over
        if (!free || toyRef.current || (e.target as HTMLElement).closest('button')) return
        const r = e.currentTarget.getBoundingClientRect()
        walkTo(e.clientX - r.left - r.width / 2)
      }}
    >
      {phase === 'night' && <div className="stars" />}
      <div className="cloud" />
      <div className="cloud c2" />
      <div className="hill2" />
      <div className="hill" />
      <div className="lines" />
      <div className="aura" />
      <div className="shadow" />
      <div key={hitKey} className={'bag' + (hitKey ? ' hit' : '')}>
        <div />
      </div>
      {toy !== null && (
        <div className="toy" style={{ transform: `translateX(${toy}px)` }}>
          <i className="toyball" />
        </div>
      )}
      <button className={'pw' + (walk.flip ? ' flip' : '')} aria-label="ลูบหัว" {...touch}>
        <div className={'pet ' + (anim || (walk.on ? 'run' : base))}>
          <Sprite id={m.sp} shiny={m.shiny} rar={m.rar} />
        </div>
      </button>
      <div className="dim" />
      {wish && <div className="wish">{WISH[wish.k][0]}</div>}
      <div className={'bub' + (bubble ? ' on' : '')} style={{ left: `calc(50% + ${pos * 0.6}px)` }}>
        {bubble}
      </div>
      {fx.map((f) => (
        <span
          key={f.id}
          className="fx"
          style={{ left: f.left + '%', bottom: f.bottom, color: f.color, animationDelay: f.delay + 's', ['--dx' as string]: f.dx + 'px' }}
        >
          {f.glyph}
        </span>
      ))}
      {evos.length > 0 && !m.act && (
        <button className="evobtn" onClick={onEvolve}>
          ✦ พร้อมวิวัฒนาการ
        </button>
      )}
      {free && (
        <button className="ballbtn" onClick={throwBall} disabled={toy !== null}>
          <i className="toyball" />
          โยนบอล
        </button>
      )}
      <div className="tip">แตะ = ลูบหัว · ถูไปมา = ลูบตัว · กดค้าง = กอด · แตะรัวๆ = จั๊กจี้ · แตะพื้น = เรียกมา</div>
    </section>
  )
}

const ICON: Record<string, JSX.Element> = {
  feed: <path d="M5 11h14a7 7 0 0 1-14 0zM9 4c0 2 2 2 2 4M13 4c0 2 2 2 2 4" stroke="#fff" strokeWidth="2" fill="none" />,
  med: (
    <>
      <circle cx="12" cy="6" r="3" fill="#fff" />
      <path d="M4 19c3-6 13-6 16 0z" fill="#fff" />
    </>
  ),
  punch: <rect x="5" y="7" width="14" height="11" rx="4" fill="#fff" />,
  walk: <path d="M13 4l-3 7 4 3-1 6M10 11l-4 2M14 14l4 1" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" />,
  sleep: <path d="M15 4a8 8 0 1 0 5 13A7 7 0 0 1 15 4z" fill="#fff" />,
  bag: (
    <>
      <path d="M6 9h12l1 10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" fill="#fff" />
      <path d="M9 9V7a3 3 0 0 1 6 0v2" stroke="#fff" strokeWidth="2.2" fill="none" />
    </>
  ),
}

export default function Home({ onEvolve, onEvolveMon }: { onEvolve: () => void; onEvolveMon: (monId: string) => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const [sheet, setSheet] = useState<'' | 'feed' | 'med' | 'punch' | 'walk' | 'fit' | 'bag' | 'result'>('')
  const [result, setResult] = useState('')
  const [run, setRun] = useState(false)
  const [boss, setBoss] = useState(false)
  const [gym, setGym] = useState(false)
  const [gacha, setGacha] = useState(false)
  const [royale, setRoyale] = useState(false)
  const [defense, setDefense] = useState(false)
  const [evotd, setEvotd] = useState(false)
  const [mini, setMini] = useState<'' | 'memory' | 'shadow' | 'fish' | 'whack'>('')
  const t = g.trainer
  const sp = E.sp(m.sp)
  const n = m.lv >= 100 ? 1 : m.exp / T.expToNext(m.lv)
  const ti = E.tierIndex(m.bond)
  const streak = E.currentStreak(t)

  // reopen the running activity after the app was closed
  useEffect(() => {
    if (m.act && !sheet) setSheet(m.act.type === 'med' ? 'med' : 'walk')
  }, [m.act, sheet])

  const busy = !!m.act || m.sleeping
  const acts: [string, string, string, string, boolean, () => void][] = [
    ['feed', 'ให้อาหาร', 'เติมความอิ่ม', '#ff9f40', busy, () => setSheet('feed')],
    ['med', 'นั่งสมาธิ', 'จิตใจ · สนิท', '#8a6cf0', busy, () => setSheet('med')],
    ['punch', 'ชกกระสอบ', 'พลังหมัด', '#ff5148', busy, () => {
      const why = E.canTrain(m)
      if (why) A.refuse(m, why)
      else setSheet('punch')
    }],
    ['walk', 'เดิน / วิ่ง', 'ความอึด', '#2fb36b', busy, () => setSheet('walk')],
    ['sleep', m.sleeping ? 'ปลุก' : 'พาเข้านอน', 'ฟื้นพลังงาน', '#3a5bd9', !!m.act, A.toggleSleep],
    ['bag', 'กระเป๋า', 'ใช้ไอเทม', '#5d6d79', false, () => setSheet('bag')],
  ]

  const showResult = (s: string | null) => {
    if (s) {
      setResult(s)
      setSheet('result')
    } else setSheet('')
  }

  return (
    <div className="page">
      <header className="card top">
        <div>
          <h1>
            {E.displayName(m)}
            {m.shiny && <span className="shiny">✦</span>}
          </h1>
          <div className="sub">
            Lv. <b>{m.lv}</b> · {sp.en} <span className="ja">{sp.ja}</span>
          </div>
        </div>
        <Coin n={t.coins} />
        <div className="exp">
          <span>EXP</span>
          <Bar value={n * 100} color="var(--blu)" />
          <span className="num">{m.lv >= 100 ? 'MAX' : `${Math.floor(m.exp)}/${T.expToNext(m.lv)}`}</span>
        </div>
        <div className="bond">
          <span>
            ความสนิท: <b>{T.BOND_TIERS[ti][1]}</b>{' '}
            <span className="sub">
              {Math.floor(m.bond)}
              {ti < 5 ? ' / ' + T.BOND_TIERS[ti + 1][0] : ''}
            </span>
          </span>
          <Hearts bond={m.bond} />
        </div>
      </header>

      <Scene onEvolve={onEvolve} />

      <section className="card needs">
        {(
          [
            ['ความอิ่ม', m.hunger, '#ff9f40'],
            ['พลังงาน', m.energy, '#3a86ff'],
            ['อารมณ์', m.mood, '#ff5a7a'],
          ] as const
        ).map(([l, v, c]) => (
          <div className="need" key={l}>
            <span>{l}</span>
            <Bar value={v} color={v < 20 ? '#e5484d' : c} />
            <span className="num">{Math.round(v)}</span>
          </div>
        ))}
        {m.buff > Date.now() && <div className="buff">บัฟโปรตีน: ชกได้พลังหมัด ×1.5 อีก {Math.ceil((m.buff - Date.now()) / 60000)} นาที</div>}
      </section>

      <section className="acts">
        {acts.map(([k, l, s, c, d, fn]) => (
          <button key={k} className="act" disabled={d} onClick={fn}>
            <span className="dot" style={{ background: c }}>
              <svg viewBox="0 0 24 24">{ICON[k]}</svg>
            </span>
            {l}
            <small>{s}</small>
          </button>
        ))}
      </section>

      <h2 className="gamehead">มินิเกม</h2>
      <section className="gamegrid">
        <button className="act wide" onClick={() => setRun(true)} disabled={!!m.act}>
          <span className="dot" style={{ background: '#e0a800' }}>
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="7" fill="none" stroke="#fff" strokeWidth="2.2" />
              <path d="M12 8.5v7M10 10.5h3a1.25 1.25 0 0 1 0 2.5h-2a1.25 1.25 0 0 0 0 2.5h3" stroke="#fff" strokeWidth="1.6" fill="none" />
            </svg>
          </span>
          วิ่งเก็บเหรียญ
          <small>
            ชาร์จแล้วพุ่ง · สถิติ {t.runner.best} ม. · วันนี้รับได้อีก {runnerLeft(t)} เหรียญ
          </small>
        </button>
        <button className="act wide" onClick={() => setBoss(true)} disabled={!!m.act}>
          <span className="dot" style={{ background: '#6f35fc' }}>
            <svg viewBox="0 0 24 24">
              <path d="M12 3l2.2 5.6L20 9.2l-4.4 3.9L17 19l-5-3-5 3 1.4-5.9L4 9.2l5.8-.6z" fill="#fff" />
            </svg>
          </span>
          ตีบอส
          <small>
            หลบ ยิง เก็บพลังงาน ปล่อยพลังตามธาตุ · บอสระดับ {t.boss.rank + 1} · ชนะแล้ว {t.boss.wins} ตัว
          </small>
        </button>
        <button className="act wide" onClick={() => setRoyale(true)} disabled={!!m.act}>
          <span className="dot" style={{ background: '#8e44ad' }}>
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="8" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="3 2" />
              <circle cx="12" cy="12" r="3.2" fill="#fff" />
            </svg>
          </span>
          แบทเทิลรอยัล
          <small>
            30 หรือ 60 ตัวในสนาม โซนหดเรื่อยๆ รอดตัวสุดท้ายชนะ · เหรียญและแรร์แคนดี้ไม่จำกัดต่อวัน · ชนะแล้ว {t.stats?.royaleWins ?? 0} ครั้ง
          </small>
        </button>
        <button className="act wide" onClick={() => setDefense(true)} disabled={!!m.act}>
          <span className="dot" style={{ background: '#2e8b57' }}>
            <svg viewBox="0 0 24 24">
              <path d="M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z" fill="#fff" />
            </svg>
          </span>
          ป้องกันฐาน
          <small>
            วางทีมโปเกมอนกันฝูงศัตรูไม่รู้จบ อัปเกรดได้ เซฟเล่นต่อได้ · เหรียญ แคนดี้ ซองการ์ดทุกด่าน · ดีสุด ด่าน {t.stats?.defBest ?? 0}
          </small>
        </button>
        <button className="act wide" onClick={() => setGacha(true)}>
          <span className="dot" style={{ background: '#e0a800' }}>
            <svg viewBox="0 0 24 24">
              <rect x="6" y="4" width="12" height="16" rx="2" fill="#fff" />
              <path d="M6 8h12" stroke="#e0a800" strokeWidth="1.6" strokeDasharray="2 1.5" />
            </svg>
          </span>
          เปิดซองการ์ด
          <small>
            ลุ้น R · SR ★ · SSR 👑 · UR 💎 · LEGENDARY 🔱 · มี {packsNow(t)} ซอง (ฟรีวันละ {T.GACHA.perDay} สะสมได้ไม่จำกัด ซื้อเพิ่มที่ร้านค้า)
          </small>
        </button>
        <button className="act wide" onClick={() => setGym(true)} disabled={!!m.act}>
          <span className="dot" style={{ background: '#c0392b' }}>
            <svg viewBox="0 0 24 24">
              <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" fill="#fff" />
            </svg>
          </span>
          ยิม
          <small>
            หอคอย 100 ชั้น เป่ายิ้งฉุบ · ชั้น {topFloor(t)}/100 · เข็มกลัด {badges(t)}/{GYMS.length}
          </small>
        </button>
        <button className="act" onClick={() => setMini('memory')} disabled={!!m.act}>
          <span className="dot" style={{ background: '#e5484d' }}>
            <svg viewBox="0 0 24 24">
              <rect x="4" y="5" width="7" height="10" rx="1.5" fill="#fff" />
              <rect x="13" y="9" width="7" height="10" rx="1.5" fill="none" stroke="#fff" strokeWidth="1.8" />
            </svg>
          </span>
          จับคู่การ์ด
          <small>ฝึกจิตใจ</small>
        </button>
        <button className="act" onClick={() => setMini('shadow')} disabled={!!m.act}>
          <span className="dot" style={{ background: '#3b4a63' }}>
            <svg viewBox="0 0 24 24">
              <path d="M9.5 9a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1 1-1.1 1.8M12 16.6v.4" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            </svg>
          </span>
          ทายเงา
          <small>สถิติ {t.mini.best}/{T.SHADOW.rounds}</small>
        </button>
        <button className="act" onClick={() => setMini('fish')} disabled={!!m.act}>
          <span className="dot" style={{ background: '#2b8fd6' }}>
            <svg viewBox="0 0 24 24">
              <path d="M4 12c3-4.5 8-4.5 11 0-3 4.5-8 4.5-11 0zM15 12l5-3.5v7z" fill="#fff" />
            </svg>
          </span>
          ตกปลา
          <small>หาโปเกมอนน้ำ</small>
        </button>
        <button className="act" onClick={() => setMini('whack')} disabled={!!m.act}>
          <span className="dot" style={{ background: '#d97a1e' }}>
            <svg viewBox="0 0 24 24">
              <path d="M5 9l7-4 3 5-7 4zM11 12l6 7" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          ตีให้ทัน
          <small>ฝึกพลังหมัด</small>
        </button>
        <button className="act" onClick={() => setEvotd(true)} disabled={!!m.act}>
          <span className="dot" style={{ background: '#6a8f2a' }}>
            <svg viewBox="0 0 24 24">
              <path d="M5 20V9l3-2 3 2v11M13 20v-7l3-2 3 2v7M3 20h18" stroke="#fff" strokeWidth="2" fill="none" strokeLinejoin="round" />
            </svg>
          </span>
          ป้อมวิวัฒนาการ
          <small>สร้างเขาวงกต วิวัฒนาการป้อม · ดีสุด ด่าน {t.stats?.evoBest ?? 0}</small>
        </button>
      </section>

      <button className="card fitbtn" onClick={() => setSheet('fit')}>
        <span className="dot">
          <svg viewBox="0 0 24 24">
            <path d="M3 12h4l2-6 4 12 2-6h6" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span>
          ส่งผลออกกำลังกายจริง
          <small>แคปจอจาก Fitness / Strava รับ EXP โบนัสและรางวัลสุ่ม · วันนี้เหลือ {claimsLeft(t)} ครั้ง</small>
        </span>
      </button>

      <section className="card train">
        <h2>
          ค่าการฝึก <span>{streak ? `ซ้อมต่อเนื่อง ${streak} วัน` : 'วันนี้ยังไม่ได้ซ้อม'}</span>
        </h2>
        {(
          [
            ['พลังหมัด', m.str, '#ff5148'],
            ['ความอึด', m.sta, '#2fb36b'],
            ['จิตใจ', m.mind, '#8a6cf0'],
          ] as const
        ).map(([l, v, c]) => (
          <div className="st" key={l}>
            <span>{l}</span>
            <Bar value={E.statProgress(v) * 100} color={c} />
            <b>Lv.{T.statLevel(v)}</b>
          </div>
        ))}
        {t.eggs.length > 0 && (
          <div className="eggs">
            {t.eggs.map((e, i) => (
              <div key={i} className="egg">
                <span className="eggicon" />
                <span>ไข่ใบที่ {i + 1}: เดิน/วิ่งอีก {Math.max(0, Math.ceil(e.need - e.got))} นาทีจะฟัก</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <Sheet open={sheet === 'feed'} title="ให้อาหาร" onClose={() => setSheet('')}>
        <div className="opts">
          {ITEMS.filter((i) => i.food).map((i) => {
            const have = i.free ? Infinity : t.inv[i.id] ?? 0
            return (
              <button
                key={i.id}
                className="opt"
                disabled={have <= 0}
                onClick={() => {
                  if (A.feed(i.id)) setSheet('')
                }}
              >
                {i.name}
                {!i.free && <span className="cnt">×{have}</span>}
                <small>{i.desc}</small>
              </button>
            )
          })}
        </div>
        <p className="hint">สเต๊กโปรตีนกับขนมหวานซื้อเพิ่มได้ที่ร้านค้า</p>
      </Sheet>

      <MedSheet open={sheet === 'med'} onDone={showResult} onClose={() => setSheet('')} />
      <WalkSheet open={sheet === 'walk'} onDone={showResult} onClose={() => setSheet('')} />
      <PunchSheet open={sheet === 'punch'} onClose={() => setSheet('')} />
      <FitSheet open={sheet === 'fit'} onClose={() => setSheet('')} />
      <Runner open={run} onClose={() => setRun(false)} />
      <Boss open={boss} onClose={() => setBoss(false)} />
      <Gym open={gym} onClose={() => setGym(false)} />
      <Gacha open={gacha} onClose={() => setGacha(false)} />
      <Royale open={royale} onClose={() => setRoyale(false)} />
      <Defense open={defense} onClose={() => setDefense(false)} />
      <EvoTD open={evotd} onClose={() => setEvotd(false)} />
      <Memory open={mini === 'memory'} onClose={() => setMini('')} />
      <Shadow open={mini === 'shadow'} onClose={() => setMini('')} />
      <Fishing open={mini === 'fish'} onClose={() => setMini('')} />
      <Whack open={mini === 'whack'} onClose={() => setMini('')} />
      <BagSheet open={sheet === 'bag'} onClose={() => setSheet('')} onEvolve={onEvolveMon} />

      <Sheet open={sheet === 'result'} title="เสร็จแล้ว!" onClose={() => setSheet('')}>
        <p className="result">{result}</p>
        <button className="btn red" onClick={() => setSheet('')}>
          โอเค
        </button>
      </Sheet>
    </div>
  )
}

function MedSheet({ open, onDone, onClose }: { open: boolean; onDone: (s: string | null) => void; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const running = m.act?.type === 'med'
  const now = useNow(200, open && running)
  const lastPhase = useRef('')
  const doneRef = useRef(false)
  const due = running && now - m.act!.start >= (m.act!.dur ?? 0)
  useEffect(() => {
    if (!running) doneRef.current = false
    else if (due && !doneRef.current) {
      doneRef.current = true
      onDone(A.finishActivity())
    }
  }, [running, due, onDone])
  if (!open) return <Sheet open={false} title="" />
  if (!running)
    return (
      <Sheet open title="นั่งสมาธิด้วยกัน" onClose={onClose}>
        <p className="hint">หายใจตามวงกลม: เข้า 4 · ค้าง 4 · ออก 6 วินาที คู่หูจะทำไปพร้อมกับคุณ</p>
        <div className="opts">
          {T.MED.options.map((min) => (
            <button key={min} className="opt" onClick={() => A.startActivity('med', min)}>
              {min} นาที
              <small>
                จิตใจ +{min * T.MED.mind} · สนิท +{min * T.MED.bond}
              </small>
            </button>
          ))}
        </div>
      </Sheet>
    )
  const a = m.act!
  const el = Math.min(now - a.start, a.dur ?? 0)
  const p = (el / 1000) % 14
  let sc: number, tx: string
  if (p < 4) [sc, tx] = [0.55 + (0.45 * p) / 4, 'หายใจเข้า']
  else if (p < 8) [sc, tx] = [1, 'ค้างไว้']
  else [sc, tx] = [1 - (0.45 * (p - 8)) / 6, 'หายใจออก']
  if (tx !== lastPhase.current) {
    lastPhase.current = tx
    beep(tx === 'หายใจเข้า' ? 330 : tx === 'ค้างไว้' ? 392 : 262, 0.25, 'sine', 0.025)
  }
  return (
    <Sheet open title="กำลังนั่งสมาธิ" locked>
      <div className="breath">
        <div className="circle" style={{ transform: `scale(${sc})` }} />
        <b>{tx}</b>
      </div>
      <div className="big">{mmss((a.dur ?? 0) - el)}</div>
      <button className="btn" onClick={() => onDone(A.finishActivity())}>
        หยุดก่อน
      </button>
    </Sheet>
  )
}

function WalkSheet({ open, onDone, onClose }: { open: boolean; onDone: (s: string | null) => void; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const running = m.act && m.act.type !== 'med'
  const now = useNow(1000, open && !!running)
  if (!open) return <Sheet open={false} title="" />
  if (!running)
    return (
      <Sheet open title="เดิน / วิ่งด้วยกัน" onClose={onClose}>
        <p className="hint">
          กดเริ่มแล้วออกไปเดินหรือวิ่งจริง ปิดแอปไว้ได้ เวลานับจากตอนกดเริ่ม (สูงสุด {T.WALK.maxMinutes} นาที) ทุก {T.WALK.encounterEveryMin} นาทีมีโอกาสเจอโปเกมอนป่า
        </p>
        <div className="opts">
          <button className="opt" onClick={() => A.startActivity('walk')}>
            เดิน<small>ความอึด +{T.WALK.walk.sta} / นาที</small>
          </button>
          <button className="opt" onClick={() => A.startActivity('run')}>
            วิ่ง<small>ความอึด +{T.WALK.run.sta} · พลังหมัด +{T.WALK.run.str} / นาที</small>
          </button>
        </div>
      </Sheet>
    )
  const a = m.act!
  const run = a.type === 'run'
  const el = Math.min(now - a.start, T.WALK.maxMinutes * 60000)
  const min = Math.floor(el / 60000)
  const W = run ? T.WALK.run : T.WALK.walk
  return (
    <Sheet open title={run ? 'กำลังวิ่งด้วยกัน' : 'กำลังเดินด้วยกัน'} locked>
      <div className="big">{mmss(el)}</div>
      <p className="hint center">{min < 1 ? 'อย่างน้อย 1 นาทีถึงได้รางวัล' : `ตอนนี้ได้ ความอึด +${min * W.sta} · EXP +${min * W.exp}`}</p>
      <button className="btn red" onClick={() => onDone(A.finishActivity())}>
        ถึงแล้ว จบ
      </button>
    </Sheet>
  )
}

function PunchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [hits, setHits] = useState(0)
  const [start, setStart] = useState(0)
  const [res, setRes] = useState('')
  const now = useNow(100, open && start > 0 && !res)
  const left = start ? T.PUNCH.seconds - (now - start) / 1000 : T.PUNCH.seconds
  const g = useGame()!
  const m = E.activeMon(g)
  const buff = m.buff > Date.now()

  useEffect(() => {
    if (open) {
      setHits(0)
      setStart(0)
      setRes('')
      ui.anim('punchmode')
    } else ui.anim('')
  }, [open])

  useEffect(() => {
    if (start && !res && left <= 0) setRes(A.punchResult(hits))
  }, [left, start, res, hits])

  const tap = () => {
    if (res) return onClose()
    if (!start) return setStart(Date.now())
    if (left <= 0) return
    setHits((h) => h + 1)
    ui.anim('punch', 200)
    beep(140 + Math.random() * 60, 0.05, 'square', 0.05)
    if ((hits + 1) % 10 === 0) ui.fx('!', '#ff5148', 1)
  }

  return (
    <Sheet open={open} title="ชกกระสอบ" onClose={start && !res ? undefined : onClose} locked={!!start && !res}>
      <p className="hint">
        รัวแตะปุ่มให้ได้มากที่สุดใน {T.PUNCH.seconds} วินาที{buff ? ' · บัฟโปรตีน ×1.5 ทำงานอยู่' : ''}
      </p>
      <div className="big">{hits}</div>
      <p className="hint center">{res || `${Math.max(0, left).toFixed(1)} วินาที`}</p>
      <button className="btn red punchbtn" onPointerDown={(e) => { e.preventDefault(); tap() }}>
        {res ? 'เสร็จแล้ว' : start ? 'ต่อย!' : 'เริ่ม!'}
      </button>
    </Sheet>
  )
}
