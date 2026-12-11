import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import * as M from '../engine/mini'
import * as A from '../actions'
import { line } from '../engine/lines'
import { itemName } from '../engine/items'
import { beep, chime, stillUrl } from '../media'
import { Coin, Sprite } from '../components/common'

// The three small games. Each is a full-screen panel with the same shape: ready, play, over.
type Phase = 'ready' | 'play' | 'over'
type Props = { open: boolean; onClose: () => void }

function Shell(p: { label: string; stats: ReactNode; phase: Phase; onStop: () => void; onClose: () => void; children: ReactNode }) {
  return (
    <div className="runner mini" role="dialog" aria-label={p.label}>
      <div className="runtop">
        {p.stats}
        {p.phase === 'play' ? (
          <button className="stopbtn" onClick={p.onStop}>
            เลิกเล่น
          </button>
        ) : (
          <button className="x" onClick={p.onClose} aria-label="ปิด">
            ×
          </button>
        )}
      </div>
      {p.children}
    </div>
  )
}

function Loot({ r, extra }: { r: M.MiniReward & { str?: number }; extra?: ReactNode }) {
  const g = useGame()!
  return (
    <ul className="loot">
      {extra}
      {r.item && (
        <li className="drop">
          <span>ได้{itemName(r.item)}!</span>
          <b>+1</b>
        </li>
      )}
      <li>
        <span>เหรียญ{r.capped ? ` (ครบโควตามินิเกมวันนี้ ${T.MINI.coinsPerDay})` : ''}</span>
        <b>
          <Coin n={r.coins} />
        </b>
      </li>
      <li>
        <span>EXP{g.trainer.share && E.partyOf(g).length > 1 ? ' (ทั้งปาร์ตี้)' : ''}</span>
        <b>+{r.exp * T.RATE.exp}</b>
      </li>
      <li>
        <span>{r.str !== undefined ? 'พลังหมัด' : 'จิตใจ'} · ความสนิท</span>
        <b>
          +{r.str ?? r.mind} · +{r.bond * T.RATE.bond}
        </b>
      </li>
    </ul>
  )
}

const Cost = ({ c }: { c: { energy: number; hunger: number } }) => {
  const g = useGame()!
  return (
    <p className="hint">
      ใช้พลังงาน {c.energy} และความอิ่ม {c.hunger} ต่อรอบ · วันนี้มินิเกมเล็กจ่ายเหรียญได้อีก {M.miniLeft(g.trainer)}
    </p>
  )
}

/** Why the partner cannot play, as a line to show, or '' if it can. */
function useRefusal() {
  const g = useGame()!
  const m = E.activeMon(g)
  return () => {
    const why = E.canTrain(m)
    return why ? line(why, m.bond) : ''
  }
}

/* ---------- memory cards ---------- */
export function Memory({ open, onClose }: Props) {
  const C = T.MEMORY
  const g = useGame()!
  const m = E.activeMon(g)
  const refusal = useRefusal()
  const [phase, setPhase] = useState<Phase>('ready')
  const [deck, setDeck] = useState<number[]>([])
  const [up, setUp] = useState<number[]>([])
  const [done, setDone] = useState<number[]>([])
  const [left, setLeft] = useState(C.seconds)
  const [note, setNote] = useState('')
  const [reward, setReward] = useState<ReturnType<typeof M.memoryReward> | null>(null)
  const end = useRef(0)
  const wait = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    if (!open) return
    setPhase('ready')
    setReward(null)
    setNote('')
    setDeck([])
  }, [open])

  const finish = useCallback((pairs: number, secLeft: number) => {
    clearTimeout(wait.current)
    const r = A.miniResult('memory', M.memoryReward(g.trainer, pairs, secLeft), pairs > 0)
    setReward(r)
    if (r.clear) chime([659, 784, 1046, 1319])
    setPhase('over')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!open || phase !== 'play') return
    const t = setInterval(() => {
      const s = Math.max(0, (end.current - Date.now()) / 1000)
      setLeft(s)
      if (s <= 0) finish(doneRef.current.length / 2, 0)
    }, 100)
    return () => clearInterval(t)
  }, [open, phase, finish])

  const doneRef = useRef(done)
  doneRef.current = done

  const start = () => {
    const why = refusal()
    if (why) return setNote(why)
    setDeck(M.memoryDeck())
    setUp([])
    setDone([])
    setLeft(C.seconds)
    setNote('')
    setReward(null)
    end.current = Date.now() + C.seconds * 1000
    setPhase('play')
  }

  const flip = (i: number) => {
    if (phase !== 'play' || up.length >= 2 || up.includes(i) || done.includes(i)) return
    const now = [...up, i]
    setUp(now)
    beep(700, 0.04, 'sine', 0.03)
    if (now.length < 2) return
    if (deck[now[0]] === deck[now[1]]) {
      const d = [...done, ...now]
      setDone(d)
      setUp([])
      chime([880, 1175], 70, 'sine')
      if (d.length === deck.length) wait.current = setTimeout(() => finish(C.pairs, (end.current - Date.now()) / 1000), 500)
    } else wait.current = setTimeout(() => setUp([]), 750)
  }

  if (!open) return null
  return (
    <Shell
      label="มินิเกมจับคู่การ์ด"
      phase={phase}
      onStop={() => finish(done.length / 2, 0)}
      onClose={onClose}
      stats={
        <>
          <span className="runstat">คู่ {done.length / 2}/{C.pairs}</span>
          <span className={'runstat' + (left < 10 && phase === 'play' ? ' warn' : '')}>{Math.ceil(left)} วิ</span>
        </>
      }
    >
      <div className="runpanel">
        {phase !== 'ready' && (
          <div className="memgrid">
            {deck.map((id, i) => {
              const shown = up.includes(i) || done.includes(i)
              return (
                <button key={i} className={'memcard' + (shown ? ' up' : '') + (done.includes(i) ? ' ok' : '')} onClick={() => flip(i)} aria-label={shown ? E.sp(id).en : 'การ์ดคว่ำ'}>
                  {shown && <img className="px" src={stillUrl(id)} alt="" draggable={false} />}
                </button>
              )
            })}
          </div>
        )}

        {phase === 'ready' && (
          <>
            <div className="minihero">
              <Sprite id={m.sp} shiny={m.shiny} rar={m.rar} />
            </div>
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
              เริ่มเลย!
            </button>
            <button className="btn ghost" onClick={onClose}>
              กลับ
            </button>
            <ul className="runhelp">
              <li>
                เปิดการ์ดทีละ 2 ใบ หาโปเกมอนตัวเดียวกันให้ครบ <b>{C.pairs} คู่</b> ใน <b>{C.seconds} วินาที</b>
              </li>
              <li>
                ได้<b>จิตใจ</b> EXP และเหรียญตามจำนวนคู่ เปิดครบได้โบนัส ยิ่งเหลือเวลามากยิ่งได้เหรียญเพิ่ม
              </li>
            </ul>
            <Cost c={C} />
          </>
        )}

        {phase === 'over' && reward && (
          <>
            <p className="result">{reward.clear ? 'เปิดครบทุกคู่!' : `หาได้ ${done.length / 2} จาก ${C.pairs} คู่`}</p>
            <Loot r={reward} />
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
    </Shell>
  )
}

/* ---------- guess the shadow ---------- */
export function Shadow({ open, onClose }: Props) {
  const C = T.SHADOW
  const g = useGame()!
  const refusal = useRefusal()
  const [phase, setPhase] = useState<Phase>('ready')
  const [n, setN] = useState(0)
  const [q, setQ] = useState(() => M.shadowRound())
  const [picked, setPicked] = useState<number | null>(null) // 0 = time ran out
  const [correct, setCorrect] = useState(0)
  const [left, setLeft] = useState(C.seconds)
  const [note, setNote] = useState('')
  const [reward, setReward] = useState<ReturnType<typeof M.shadowReward> | null>(null)
  const end = useRef(0)
  const used = useRef<number[]>([])
  const score = useRef(0)
  const pickedRef = useRef<number | null>(null)
  const wait = useRef<ReturnType<typeof setTimeout>>()
  // every question of the round is drawn at the start, so that its pictures can load ahead of time
  const rounds = useRef<ReturnType<typeof M.shadowRound>[]>([])
  const pre = useRef<HTMLImageElement[]>([])
  const [shown, setShown] = useState(false) // the picture is on screen: only then does the clock run

  useEffect(() => {
    if (!open) return
    setPhase('ready')
    setReward(null)
    setNote('')
  }, [open])
  useEffect(() => () => clearTimeout(wait.current), [])

  const finish = useCallback(() => {
    clearTimeout(wait.current)
    const r = A.miniResult('shadow', M.shadowReward(g.trainer, score.current), score.current > 0, null, score.current)
    setReward(r)
    if (r.perfect) chime([659, 784, 1046, 1319])
    setPhase('over')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const ask = (i: number) => {
    setQ(rounds.current[i])
    setN(i)
    pickedRef.current = null
    setPicked(null)
    setLeft(C.seconds)
    setShown(false)
    end.current = Infinity
  }
  const onShown = () => {
    if (shown) return
    end.current = Date.now() + C.seconds * 1000
    setShown(true)
  }

  const answer = useCallback(
    (id: number) => {
      if (pickedRef.current !== null) return
      clearTimeout(wait.current)
      pickedRef.current = id
      setPicked(id)
      const right = id === q.sp
      if (right) {
        score.current++
        setCorrect(score.current)
        chime([880, 1175], 70, 'sine')
      } else beep(180, 0.2, 'sawtooth', 0.04)
      wait.current = setTimeout(() => (n + 1 >= C.rounds ? finish() : ask(n + 1)), right ? 450 : 1000)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, n, finish],
  )

  useEffect(() => {
    if (!open || phase !== 'play' || picked !== null) return
    // a picture that never arrives (no network) must not hold the round up
    if (!shown) {
      const late = setTimeout(onShown, 2500)
      return () => clearTimeout(late)
    }
    const t = setInterval(() => {
      const s = Math.max(0, (end.current - Date.now()) / 1000)
      setLeft(s)
      if (s <= 0) answer(0)
    }, 80)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phase, picked, answer, shown])

  const start = () => {
    const why = refusal()
    if (why) return setNote(why)
    used.current = []
    rounds.current = Array.from({ length: C.rounds }, () => {
      const r = M.shadowRound(used.current)
      used.current.push(r.sp)
      return r
    })
    pre.current = rounds.current.map((r) => {
      const im = new Image()
      im.src = stillUrl(r.sp)
      return im
    })
    score.current = 0
    setCorrect(0)
    setNote('')
    setReward(null)
    ask(0)
    setPhase('play')
  }

  if (!open) return null
  return (
    <Shell
      label="มินิเกมทายเงา"
      phase={phase}
      onStop={finish}
      onClose={onClose}
      stats={
        <>
          <span className="runstat">ข้อ {Math.min(n + 1, C.rounds)}/{C.rounds}</span>
          <span className="runstat">ถูก {correct}</span>
          <span className="runstat sub">สถิติ {Math.max(g.trainer.mini.best, correct)}</span>
        </>
      }
    >
      <div className="runpanel">
        {phase === 'play' && (
          <>
            <div className="shadowbox">
              <img key={q.sp} className={'px' + (picked === null ? ' dark' : '')} style={{ visibility: shown ? 'visible' : 'hidden' }} src={stillUrl(q.sp)} alt="" draggable={false} onLoad={onShown} onError={onShown} />
              <i style={{ width: (left / C.seconds) * 100 + '%' }} />
            </div>
            <div className="shadowopts">
              {q.options.map((id) => (
                <button
                  key={id}
                  className={'btn' + (picked !== null && id === q.sp ? ' right' : picked === id ? ' wrong' : '')}
                  disabled={picked !== null || !shown}
                  onPointerDown={() => answer(id)}
                >
                  {E.sp(id).en}
                </button>
              ))}
            </div>
            <p className="hint center">{!shown ? 'กำลังโหลดรูป...' : picked === null ? 'ตัวนี้คือใคร?' : picked === q.sp ? 'ถูกต้อง!' : picked === 0 ? `หมดเวลา! คำตอบคือ ${E.sp(q.sp).en}` : `ผิด! คำตอบคือ ${E.sp(q.sp).en}`}</p>
          </>
        )}

        {phase === 'ready' && (
          <>
            <div className="shadowbox">
              <img className="px dark" src={stillUrl(E.activeMon(g).sp)} alt="" draggable={false} />
            </div>
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
              เริ่มเลย!
            </button>
            <button className="btn ghost" onClick={onClose}>
              กลับ
            </button>
            <ul className="runhelp">
              <li>
                ดูเงาแล้วเลือกชื่อให้ถูกจาก 4 ตัวเลือก <b>{C.rounds} ข้อ</b> ข้อละ <b>{C.seconds} วินาที</b>
              </li>
              <li>
                ตอบถูกได้<b>จิตใจ</b> EXP และเหรียญ ถูกครบทุกข้อได้เหรียญเพิ่ม {C.perfectCoins} · ถูก <b>{C.candyFrom} ข้อขึ้นไปได้แรร์แคนดี้</b>แน่นอน
              </li>
            </ul>
            <Cost c={C} />
          </>
        )}

        {phase === 'over' && reward && (
          <>
            <p className="result">
              ตอบถูก <b>{correct}</b> จาก {C.rounds} ข้อ{reward.perfect ? ' · ถูกหมด!' : reward.best && correct > 0 ? ' · สถิติใหม่!' : ''}
            </p>
            <Loot r={reward} />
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
    </Shell>
  )
}

/* ---------- fishing ---------- */
type Reel = { fish: number; goal: number; zone: number; zv: number; prog: number; hold: boolean; t: number }
type Stage = 'wait' | 'bite' | 'reel'

export function Fishing({ open, onClose }: Props) {
  const C = T.FISH
  const g = useGame()!
  const m = E.activeMon(g)
  const refusal = useRefusal()
  const [phase, setPhase] = useState<Phase>('ready')
  const [stage, setStage] = useState<Stage>('wait')
  const [msg, setMsg] = useState('')
  const [note, setNote] = useState('')
  const [got, setGot] = useState<{ c: M.Catch | null; landed: boolean; r: M.MiniReward } | null>(null)
  const hook = useRef<M.Catch | null>(null)
  const caught = useRef<number[]>([]) // partners landed: they turn up to be caught once the game is left
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const reel = useRef<Reel>({ fish: 0.5, goal: 0.5, zone: 0.2, zv: 0, prog: C.start, hold: false, t: 0 })
  const stageRef = useRef(stage)
  stageRef.current = stage
  const fishEl = useRef<HTMLElement>(null)
  const zoneEl = useRef<HTMLElement>(null)
  const progEl = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    setPhase('ready')
    setGot(null)
    setNote('')
  }, [open])
  useEffect(() => () => clearTimeout(timer.current), [])

  const finish = useCallback((landed: boolean) => {
    clearTimeout(timer.current)
    const c = hook.current
    const r = A.miniResult('fish', M.fishReward(g.trainer, c, landed), !!c, landed ? c : null)
    setGot({ c, landed, r })
    if (landed && c?.kind === 'mon') caught.current.push(c.sp)
    if (landed) chime([659, 784, 1046, 1319])
    else if (c) beep(160, 0.3, 'sawtooth', 0.05)
    setPhase('over')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cast = useCallback(() => {
    clearTimeout(timer.current)
    hook.current = null
    setStage('wait')
    timer.current = setTimeout(
      () => {
        hook.current = M.rollFish()
        setStage('bite')
        setMsg('')
        chime([1319, 1568], 60, 'square')
        timer.current = setTimeout(() => finish(false), C.biteSec * 1000)
      },
      (C.waitSec[0] + Math.random() * (C.waitSec[1] - C.waitSec[0])) * 1000,
    )
  }, [C, finish])

  const start = () => {
    const why = refusal()
    if (why) return setNote(why)
    setNote('')
    setGot(null)
    setMsg('')
    setPhase('play')
    cast()
  }

  const press = (down: boolean) => {
    if (phase !== 'play') return
    const s = stageRef.current
    if (s === 'reel') reel.current.hold = down
    else if (!down) return
    else if (s === 'wait') {
      setMsg('เร็วไป! ปลาตกใจหนีไปแล้ว รอใหม่นะ')
      beep(200, 0.1, 'square', 0.03)
      cast()
    } else {
      clearTimeout(timer.current)
      reel.current = { fish: 0.5, goal: 0.5, zone: 0.35, zv: 0, prog: C.start, hold: true, t: 0 }
      setStage('reel')
      beep(880, 0.08, 'sine', 0.05)
    }
  }

  // the tug of war: hold to lift the zone, let go to let it sink; the fish darts about
  useEffect(() => {
    if (!open || phase !== 'play' || stage !== 'reel') return
    const fight = hook.current ? M.fishFight(hook.current) : 1
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__fish = reel
    let raf = 0
    let last = performance.now()
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = reel.current
      w.t -= dt
      if (w.t <= 0 || Math.abs(w.goal - w.fish) < 0.02) {
        w.goal = 0.06 + Math.random() * 0.88
        w.t = (0.5 + Math.random() * 1.2) / fight
      }
      const d = w.goal - w.fish
      w.fish += Math.sign(d) * Math.min(Math.abs(d), 0.5 * fight * dt)
      w.zv += (w.hold ? 2.6 : -2.2) * dt
      w.zv = Math.max(-0.9, Math.min(0.9, w.zv))
      w.zone += w.zv * dt
      const lo = C.zone / 2
      if (w.zone < lo) {
        w.zone = lo
        w.zv = Math.max(0, w.zv)
      } else if (w.zone > 1 - lo) {
        w.zone = 1 - lo
        w.zv = Math.min(0, w.zv)
      }
      const inside = Math.abs(w.fish - w.zone) <= lo
      w.prog += (inside ? C.fill : -C.drain * fight) * dt
      if (fishEl.current) fishEl.current.style.bottom = w.fish * 100 + '%'
      if (zoneEl.current) {
        zoneEl.current.style.bottom = (w.zone - lo) * 100 + '%'
        zoneEl.current.classList.toggle('on', inside)
      }
      if (progEl.current) progEl.current.style.height = Math.max(0, Math.min(1, w.prog)) * 100 + '%'
      if (w.prog >= 1) return finish(true)
      if (w.prog <= 0) return finish(false)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [open, phase, stage, C, finish])

  useEffect(() => {
    if (!open) return
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault()
        press(true)
      }
    }
    const up = (e: KeyboardEvent) => e.code === 'Space' && press(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  })

  const leave = () => {
    caught.current.forEach(A.bossEncounter)
    caught.current = []
    onClose()
  }

  if (!open) return null
  const c = got?.c
  return (
    <Shell
      label="มินิเกมตกปลา"
      phase={phase}
      onStop={() => finish(false)}
      onClose={leave}
      stats={<span className="runstat">ตกปลา</span>}
    >
      <div
        className={'pond' + (phase === 'play' ? ' ' + stage : '')}
        onPointerDown={(e) => {
          e.preventDefault()
          press(true)
        }}
        onPointerUp={() => press(false)}
        onPointerLeave={() => press(false)}
        onPointerCancel={() => press(false)}
      >
        <div className="pondsky" />
        <div className="pondwater" />
        <div className="pondbank" />
        <div className="pondmon">
          <Sprite id={m.sp} shiny={m.shiny} rar={m.rar} />
        </div>
        <div className="pondline" />
        <div className="bobber" />
        {phase === 'play' && stage === 'bite' && <div className="bite">!</div>}
        {phase === 'play' && stage === 'reel' && (
          <>
            <div className="reelbar">
              <i ref={zoneEl} className="reelzone" style={{ height: C.zone * 100 + '%' }} />
              <i ref={fishEl} className="reelfish" />
            </div>
            <div className="reelprog">
              <i ref={progEl} />
            </div>
          </>
        )}
        {phase === 'over' && got?.landed && c?.kind === 'mon' && (
          <div className="pondcatch">
            <Sprite id={c.sp} />
          </div>
        )}
      </div>

      <div className="runpanel">
        {phase === 'play' && (
          <p className="hint center">
            {stage === 'wait' ? msg || 'รอให้ทุ่นจม... อย่าเพิ่งแตะ' : stage === 'bite' ? 'กินเบ็ดแล้ว แตะเลย!' : 'กดค้างเพื่อยกกรอบขึ้น ปล่อยเพื่อให้ลง คุมปลาให้อยู่ในกรอบ'}
          </p>
        )}

        {phase === 'ready' && (
          <>
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
              เหวี่ยงเบ็ด!
            </button>
            <button className="btn ghost" onClick={leave}>
              กลับ
            </button>
            <ul className="runhelp">
              <li>
                รอจนขึ้น <b>!</b> แล้วแตะจอให้ทันใน {C.biteSec} วินาที แตะก่อนปลาจะหนี
              </li>
              <li>
                <b>กดค้าง</b>ให้กรอบลอยขึ้น <b>ปล่อย</b>ให้กรอบลง คุมปลาให้อยู่ในกรอบจนหลอดเต็ม
              </li>
              <li>
                ได้<b>โปเกมอนน้ำป่า</b>มาให้จับ เหรียญ หรือของ ตัวหายากดิ้นแรงกว่า
              </li>
            </ul>
            <Cost c={C} />
          </>
        )}

        {phase === 'over' && got && (
          <>
            <p className="result">
              {!c ? 'เก็บเบ็ดกลับบ้าน' : !got.landed ? 'หลุดไปแล้ว... ลองใหม่นะ' : c.kind === 'mon' ? (
                <>
                  ตกได้ <b>{E.sp(c.sp).en}</b>!
                </>
              ) : c.kind === 'coins' ? 'ตกได้ถุงเหรียญ!' : (
                <>
                  ตกได้ <b>{itemName(c.id)}</b>!
                </>
              )}
            </p>
            <Loot
              r={got.r}
              extra={
                got.landed && c?.kind === 'mon' ? (
                  <li className="drop">
                    <span>{E.sp(c.sp).en} โผล่มาให้จับ!</span>
                    <b>รออยู่ตอนกลับ</b>
                  </li>
                ) : got.landed && c?.kind === 'item' ? (
                  <li>
                    <span>{itemName(c.id)}</span>
                    <b>+1</b>
                  </li>
                ) : undefined
              }
            />
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
              ตกอีกรอบ
            </button>
            <button className="btn ghost" onClick={leave}>
              {caught.current.length ? `กลับไปจับ (${caught.current.length} ตัว)` : 'กลับ'}
            </button>
          </>
        )}
      </div>
    </Shell>
  )
}

/* ---------- tap game ---------- */
type Hole = { sp: number; bomb: boolean; until: number; hit: number } | null
const BOMB = 100 // Voltorb

export function Whack({ open, onClose }: Props) {
  const C = T.WHACK
  const g = useGame()!
  const m = E.activeMon(g)
  const refusal = useRefusal()
  const [phase, setPhase] = useState<Phase>('ready')
  const [holes, setHoles] = useState<Hole[]>(() => Array(9).fill(null))
  const [score, setScore] = useState(0)
  const [left, setLeft] = useState(C.seconds)
  const [note, setNote] = useState('')
  const [reward, setReward] = useState<ReturnType<typeof M.whackReward> | null>(null)
  const w = useRef({ holes: Array(9).fill(null) as Hole[], score: 0, end: 0, next: 0 })

  useEffect(() => {
    if (!open) return
    setPhase('ready')
    setReward(null)
    setNote('')
  }, [open])

  const finish = useCallback(() => {
    if (!w.current.end) return // already paid
    w.current.end = 0
    const n = w.current.score
    const r = A.miniResult('whack', M.whackReward(g.trainer, n, m.lv, Date.now(), Math.random, m.held), n > 0, null, n)
    setReward(r)
    if (n >= C.bondFrom) chime([659, 784, 1046, 1319])
    setPhase('over')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.lv, m.held])

  const start = () => {
    const why = refusal()
    if (why) return setNote(why)
    setNote('')
    setReward(null)
    const now = Date.now()
    w.current = { holes: Array(9).fill(null), score: 0, end: now + C.seconds * 1000, next: now + 500 }
    setHoles(w.current.holes)
    setScore(0)
    setLeft(C.seconds)
    setPhase('play')
  }

  useEffect(() => {
    if (!open || phase !== 'play') return
    const id = setInterval(() => {
      const s = w.current
      const now = Date.now()
      if (now >= s.end) return finish()
      // the game speeds up from the first second to the last
      const k = 1 - Math.max(0, s.end - now) / (C.seconds * 1000)
      const lerp = (a: number[]) => (a[0] + (a[1] - a[0]) * k) * 1000
      const hs = s.holes.map((h) => (h && now < (h.hit ? h.hit + 220 : h.until) ? h : null))
      if (now >= s.next) {
        const empty = hs.map((h, i) => (h ? -1 : i)).filter((i) => i >= 0)
        if (empty.length) {
          const bomb = Math.random() < C.bombChance
          hs[empty[Math.floor(Math.random() * empty.length)]] = { sp: bomb ? BOMB : 1 + Math.floor(Math.random() * E.DEX_MAX), bomb, until: now + lerp(C.showSec), hit: 0 }
        }
        s.next = now + lerp(C.gapSec)
      }
      s.holes = hs
      setHoles(hs)
      setLeft((s.end - now) / 1000)
    }, 60)
    return () => clearInterval(id)
  }, [open, phase, C, finish])

  const tap = (i: number) => {
    const s = w.current
    const h = s.holes[i]
    if (phase !== 'play' || !h || h.hit) return
    h.hit = Date.now()
    if (h.bomb) {
      s.score = Math.max(0, s.score - 3)
      s.end -= C.bombSec * 1000
      beep(140, 0.25, 'sawtooth', 0.06)
    } else {
      s.score++
      beep(700 + (s.score % 6) * 70, 0.05, 'square', 0.04)
    }
    setScore(s.score)
    setHoles([...s.holes])
  }

  if (!open) return null
  return (
    <Shell
      label="มินิเกมตีให้ทัน"
      phase={phase}
      onStop={finish}
      onClose={onClose}
      stats={
        <>
          <span className="runstat">ตีได้ {score}</span>
          <span className={'runstat' + (left < 6 && phase === 'play' ? ' warn' : '')}>{Math.max(0, Math.ceil(left))} วิ</span>
        </>
      }
    >
      <div className="runpanel">
        {phase === 'play' && (
          <div className="memgrid whack">
            {holes.map((h, i) => (
              <button key={i} className={'memcard up' + (h?.hit ? (h.bomb ? ' boom' : ' ok') : '')} onPointerDown={() => tap(i)} aria-label={h ? (h.bomb ? 'ระเบิด' : E.sp(h.sp).en) : 'หลุมว่าง'}>
                {h && <img className="px" src={stillUrl(h.sp)} alt="" draggable={false} />}
              </button>
            ))}
          </div>
        )}

        {phase === 'ready' && (
          <>
            <div className="minihero">
              <Sprite id={m.sp} shiny={m.shiny} rar={m.rar} />
            </div>
            {note && <p className="toastline">{note}</p>}
            <button className="btn red" onClick={start}>
              เริ่มเลย!
            </button>
            <button className="btn ghost" onClick={onClose}>
              กลับ
            </button>
            <ul className="runhelp">
              <li>
                โปเกมอนจะโผล่จากช่องทั้ง 9 <b>แตะให้ทัน</b>ก่อนมันมุดกลับ มีเวลา <b>{C.seconds} วินาที</b> ยิ่งท้ายเกมยิ่งเร็ว
              </li>
              <li>
                ห้ามแตะ <b>Voltorb</b>: โดนแล้วเสีย 3 แต้มและเวลา {C.bombSec} วินาที
              </li>
              <li>
                ได้<b>พลังหมัด</b> EXP และเหรียญตามแต้ม (เลเวล {m.lv} ได้เหรียญ +{Math.round(m.lv * T.LEVEL.coins * 100)}%) · ตีได้ {C.candyFrom} ขึ้นไปมีลุ้นแรร์แคนดี้
              </li>
            </ul>
            <Cost c={C} />
          </>
        )}

        {phase === 'over' && reward && (
          <>
            <p className="result">ตีได้ {score} ตัว!</p>
            <Loot r={reward} />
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
    </Shell>
  )
}
