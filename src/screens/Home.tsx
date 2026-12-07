import { useEffect, useRef, useState } from 'react'
import { store, ui, useGame, type UiEvent } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import { ITEMS } from '../engine/items'
import { line, TYPE_FX } from '../engine/lines'
import { beep } from '../media'
import * as A from '../actions'
import { Bar, Coin, Hearts, Sheet, Sprite, mmss, useNow } from '../components/common'
import { claimsLeft } from '../engine/workout'
import FitSheet from './Fit'
import BagSheet from './Bag'
import Runner from './Runner'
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
        } else {
          const [dg, dc] = TYPE_FX[E.sp(m.sp).types[0]] ?? TYPE_FX.normal
          const items: Fx[] = Array.from({ length: e.n ?? 3 }, (_, i) => ({
            id: ++fxId.current,
            glyph: e.glyph ?? dg,
            color: e.color ?? dc,
            left: 40 + Math.random() * 20,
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

  // idle chatter
  useEffect(() => {
    const t = setInterval(() => {
      const g2 = store.get()
      if (!g2 || document.querySelector('.sheet.on')) return
      const a = E.activeMon(g2)
      if (a.act || a.sleeping || Math.random() < 0.5) return
      ui.say(line(a.mood < 25 || a.hunger < 15 ? 'sad' : 'idle', a.bond))
    }, 20000)
    return () => clearInterval(t)
  }, [])

  const base = m.sleeping ? 'sleep' : m.act ? (m.act.type === 'med' ? 'med' : 'run') : m.mood < 25 || m.hunger < 15 ? 'sad' : 'idle'
  const cls = ['scene', phase, m.sleeping && 'sleeping', m.act?.type === 'med' && 'meditating', m.act && m.act.type !== 'med' && 'running', punchMode ? 'punching' : '']
    .filter(Boolean)
    .join(' ')
  const evos = E.eligibleEvos(m, g.trainer.inv)

  return (
    <section className={cls} style={{ background: `linear-gradient(${c1}, ${c2} 65%)` }} aria-label="ฉากคู่หู">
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
      <button className="pw" onClick={A.pet} aria-label="ลูบหัว">
        <div className={'pet ' + (anim || base)}>
          <Sprite id={m.sp} shiny={m.shiny} />
        </div>
      </button>
      <div className="dim" />
      <div className={'bub' + (bubble ? ' on' : '')}>{bubble}</div>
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
      <div className="tip">แตะตัวคู่หูเพื่อลูบหัว</div>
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

      <button className="card fitbtn" onClick={() => setRun(true)} disabled={!!m.act}>
        <span className="dot run">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="7" fill="none" stroke="#fff" strokeWidth="2.2" />
            <path d="M12 8.5v7M10 10.5h3a1.25 1.25 0 0 1 0 2.5h-2a1.25 1.25 0 0 0 0 2.5h3" stroke="#fff" strokeWidth="1.6" fill="none" />
          </svg>
        </span>
        <span>
          มินิเกม วิ่งเก็บเหรียญ
          <small>
            กระโดดข้ามสิ่งกีดขวาง เก็บเหรียญ · สถิติ {t.runner.best} ม. · วันนี้รับได้อีก {runnerLeft(t)} เหรียญ
          </small>
        </span>
      </button>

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
