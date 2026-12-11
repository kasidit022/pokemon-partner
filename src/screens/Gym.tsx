import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import * as G from '../engine/battle'
import * as A from '../actions'
import { line, TYPE_COLOR } from '../engine/lines'
import { itemName } from '../engine/items'
import { beep, chime } from '../media'
import { Bar, Coin, Sprite, TypeChip } from '../components/common'

type Phase = 'list' | 'fight' | 'over'
type Side = { team: G.Fighter[]; i: number }
const cur = (s: Side) => s.team[s.i]
const pips = (gauge: number) => {
  const n = Math.round((gauge / 100) * T.GYM.ultWins)
  return '●'.repeat(n) + '○'.repeat(T.GYM.ultWins - n)
}

/** The gym tower: a hundred floors of rock-paper-scissors, minions first and a leader every tenth floor. */
export default function Gym({ open, onClose }: { open: boolean; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const top = G.topFloor(g.trainer)
  const next = Math.min(T.GYM.floors, top + 1)
  const [phase, setPhase] = useState<Phase>('list')
  const [floor, setFloor] = useState(next)
  const [pick, setPick] = useState(next)
  const [, redraw] = useState(0)
  const [last, setLast] = useState<G.Round | null>(null)
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [ult, setUlt] = useState('')
  const [reward, setReward] = useState<G.GymReward | null>(null)
  const me = useRef<Side>({ team: [], i: 0 })
  const foe = useRef<Side>({ team: [], i: 0 })
  const lastMine = useRef<G.Move>()
  const round = useRef(0)
  const wait = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    if (!open) return
    setPhase('list')
    setNote('')
    setReward(null)
    setPick(Math.min(T.GYM.floors, G.topFloor(g.trainer) + 1))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  useEffect(() => () => clearTimeout(wait.current), [])

  const start = (f: number) => {
    const why = E.canTrain(E.activeMon(g))
    if (why) return setNote(line(why, m.bond))
    me.current = { team: G.myTeam(g.mons, m.id).map(G.fighterOf), i: 0 }
    foe.current = { team: G.floorTeam(f), i: 0 }
    lastMine.current = undefined
    round.current = 0
    setFloor(f)
    setLast(null)
    setUlt('')
    const y = G.GYMS[G.gymOf(f)]
    setText(G.isBoss(f) ? `${y.leader} หัวหน้า${y.name} ส่ง ${cur(foe.current).name} ออกมา!` : `ลูกน้อง${y.name} ส่ง ${cur(foe.current).name} ออกมา!`)
    setNote('')
    setBusy(false)
    setPhase('fight')
  }

  const end = (win: boolean) => {
    setReward(A.gymResult(floor, win))
    if (win) chime([523, 659, 784, 1046, 1319], 110)
    else beep(120, 0.5, 'sawtooth', 0.06)
    setPhase('over')
  }

  const play = (mv: G.Move) => {
    if (busy || phase !== 'fight') return
    const a = cur(me.current)
    const b = cur(foe.current)
    const y = G.GYMS[G.gymOf(floor)]
    const r = G.resolve(a, b, mv, G.aiMove(y.habit, G.floorRead(floor), lastMine.current))
    lastMine.current = mv
    round.current++
    setLast(r)
    setUlt(r.specA ? `${a.name} ท่าไม้ตาย!` : r.specB ? `${b.name} ท่าไม้ตาย!` : '')
    const parts = [r.win === 'draw' ? 'เสมอ! ต่างคนต่างเฉี่ยวกัน' : r.win === 'a' ? `ชนะรอบนี้!` : `แพ้รอบนี้`]
    if (r.toB) parts.push(`${b.name} โดน ${r.toB}`)
    if (r.toA) parts.push(`${a.name} โดน ${r.toA}`)
    if (r.specA || r.specB) chime(r.specA ? [784, 1046, 1568] : [300, 200, 150], 70)
    else if (r.win === 'a') beep(880, 0.08, 'square', 0.05)
    else if (r.win === 'b') beep(180, 0.15, 'sawtooth', 0.05)
    else beep(440, 0.05, 'sine', 0.04)
    // a fainted fighter makes way for the next one; the side with none left has lost
    let over: boolean | null = null
    if (b.hp <= 0) {
      if (foe.current.i + 1 >= foe.current.team.length) over = true
      else {
        foe.current.i++
        parts.push(`${b.name} หมดแรง! ${cur(foe.current).name} ออกมาแทน`)
      }
    }
    if (a.hp <= 0 && over === null) {
      if (me.current.i + 1 >= me.current.team.length) over = false
      else {
        me.current.i++
        parts.push(`${a.name} หมดแรง! ${cur(me.current).name} ลงสนาม`)
      }
    }
    setText(parts.join(' · '))
    redraw((n) => n + 1)
    if (over !== null) {
      setBusy(true)
      wait.current = setTimeout(() => end(over!), 1100)
    }
  }

  if (!open) return null
  const y = G.GYMS[G.gymOf(phase === 'list' ? pick : floor)]
  const a = cur(me.current)
  const b = cur(foe.current)
  const team = G.myTeam(g.mons, m.id)
  const boss = G.isBoss(pick)
  const cost = boss ? [T.GYM.energy, T.GYM.hunger] : T.GYM.minion

  return (
    <div className="runner mini" role="dialog" aria-label="ยิม">
      <div className="runtop">
        <span className="runstat">{phase === 'list' ? 'หอคอยยิม' : `ชั้น ${floor}${G.isBoss(floor) ? ' · บอส' : ''}`}</span>
        <span className="runstat sub">
          ผ่านแล้ว {top}/{T.GYM.floors} · เข็มกลัด {G.badges(g.trainer)}/{G.GYMS.length}
        </span>
        {phase === 'fight' ? (
          <button className="stopbtn" onClick={() => end(false)}>
            ยอมแพ้
          </button>
        ) : (
          <button className="x" onClick={onClose} aria-label="ปิด">
            ×
          </button>
        )}
      </div>

      <div className="runpanel">
        {phase === 'list' && (
          <>
            <p className="hint">
              เป่ายิ้งฉุบ: <b>ค้อน</b>ชนะกรรไกร · <b>กรรไกร</b>ชนะกระดาษ · <b>กระดาษ</b>ชนะค้อน · ชนะรอบไหนตีรอบนั้น เสมอเฉี่ยวกันทั้งคู่ · <b>ชนะครบ {T.GYM.ultWins} ครั้ง</b>เกจเต็ม ยิงท่าไม้ตายแรง ×{T.GYM.special} ทันที · ทีมของคุณ: {team.map((x) => `${E.displayName(x)} Lv.${x.lv}`).join(', ')}
            </p>
            <div className="towerbar" aria-label="ความคืบหน้าหอคอย">
              {G.GYMS.map((_, i) => {
                const done = Math.max(0, Math.min(T.GYM.bossEvery, top - i * T.GYM.bossEvery))
                return <span key={i} className={done >= T.GYM.bossEvery ? 'done' : done ? 'part' : ''} style={{ ['--p' as string]: `${done * 10}%` }} />
              })}
            </div>
            {note && <p className="toastline">{note}</p>}
            <div className="floorbox" style={{ ['--c' as string]: TYPE_COLOR[y.type] ?? '#888' }}>
              <b>
                ชั้น {pick} · {y.name} {boss ? `· บอส ${y.leader}` : '· ลูกน้อง'} <TypeChip t={y.type} />
              </b>
              <div className="foes">
                {G.floorSpecies(pick).map((id, k) => (
                  <Sprite key={k} id={id} />
                ))}
              </div>
              <small>
                {G.floorSpecies(pick).map((id, k) => `${E.sp(id).en} Lv.${G.floorLevel(pick, k)}`).join(' · ')}
                <br />
                {pick > top
                  ? `ชนะครั้งแรกได้ ${G.gymReward(g.trainer, pick, true).coins} เหรียญ${boss ? ` + เข็มกลัด + ${itemName(y.gift)} + ซองการ์ด` : ''}`
                  : `ผ่านแล้ว · สู้ซ้ำได้ ${G.gymReward(g.trainer, pick, true).coins} เหรียญ`}
                {' · '}ใช้พลังงาน {cost[0]} ความอิ่ม {cost[1]}
              </small>
              <div className="floorstep">
                <button className="btn small ghost" disabled={pick <= 1} onClick={() => setPick(Math.max(1, pick - 10))}>
                  −10
                </button>
                <button className="btn small ghost" disabled={pick <= 1} onClick={() => setPick(pick - 1)}>
                  −1
                </button>
                <button className="btn red" onClick={() => start(pick)}>
                  สู้ชั้น {pick}
                </button>
                <button className="btn small ghost" disabled={pick >= next} onClick={() => setPick(pick + 1)}>
                  +1
                </button>
                <button className="btn small ghost" disabled={pick >= next} onClick={() => setPick(Math.min(next, pick + 10))}>
                  +10
                </button>
              </div>
            </div>
            {G.GYMS.map((x, i) => {
              const f = (i + 1) * T.GYM.bossEvery
              return (
                <button key={i} className="opt evoopt gymrow" disabled={f - T.GYM.bossEvery + 1 > next} onClick={() => setPick(Math.min(next, f))}>
                  <Sprite id={x.team[2]} />
                  <span>
                    ชั้น {f - 9}–{f}. {x.name} {top >= f ? '★' : ''}
                    <small>
                      บอส {x.leader} · Lv.{G.floorLevel(f, 0)}–{G.floorLevel(f, 2)} · ของรางวัล {itemName(x.gift)}
                    </small>
                  </span>
                  <TypeChip t={x.type} />
                </button>
              )
            })}
            <p className="hint">ชั้นต้องผ่านตามลำดับ · ชั้นที่ผ่านแล้วสู้ซ้ำได้เหรียญ {T.GYM.rematch * 100}% · บอสดูมือเราด้วย ยิ่งชั้นสูงยิ่งชอบออกมือที่ชนะมือล่าสุดของเรา</p>
          </>
        )}

        {phase !== 'list' && a && b && (
          <div className={'duel' + (last && (last.specA || last.specB) ? ' shake' : '')} key={round.current} style={{ ['--c' as string]: TYPE_COLOR[y.type] ?? '#888' }}>
            {[b, a].map((f, k) => (
              <div key={k} className={'duelside' + (k ? ' mine' : '')}>
                <Sprite id={f.sp} />
                <div className="duelinfo">
                  <b>
                    {f.name} <span className="sub">Lv.{f.lv}</span>
                  </b>
                  <Bar value={f.hp} max={f.max} color={f.hp / f.max < 0.3 ? 'var(--red)' : 'var(--grn)'} />
                  <Bar value={f.gauge} color="var(--gold)" />
                  <small>
                    HP {f.hp}/{f.max} · {(k ? me : foe).current.team.map((x, j) => (x.hp <= 0 ? '○' : j === (k ? me : foe).current.i ? '◉' : '●')).join(' ')} · ชาร์จ <span className="pips">{pips(f.gauge)}</span>
                    {f.gauge >= 60 ? ' · ชนะอีกครั้งยิงท่าไม้ตาย!' : ''}
                  </small>
                </div>
              </div>
            ))}
          </div>
        )}

        {phase === 'fight' && (
          <>
            {last && (
              <div className="hands" key={'h' + round.current}>
                <span className={last.win === 'a' ? 'won' : last.win === 'b' ? 'lost' : ''}>{G.MOVE_ICON[last.ma]}</span>
                <i>vs</i>
                <span className={last.win === 'b' ? 'won' : last.win === 'a' ? 'lost' : ''}>{G.MOVE_ICON[last.mb]}</span>
              </div>
            )}
            {ult && (
              <p className="ultflash" key={'u' + round.current}>
                {ult}
              </p>
            )}
            <p className="toastline duelmsg">{text}</p>
            <div className="duelbtns">
              {G.MOVES.map((mv) => (
                <button key={mv} className={'btn' + (last?.ma === mv ? ' lastmv' : '')} disabled={busy} onPointerDown={() => play(mv)}>
                  <span className="hand">{G.MOVE_ICON[mv]}</span>
                  {G.MOVE_TH[mv]}
                  <small>{mv === 'rock' ? 'ชนะกรรไกร' : mv === 'paper' ? 'ชนะค้อน' : 'ชนะกระดาษ'}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {phase === 'over' && reward && (
          <>
            <p className="result">
              {reward.win ? (
                reward.first && G.isBoss(floor) ? (
                  <>
                    ชนะบอส <b>{y.leader}</b> ได้เข็มกลัด{y.name}!
                  </>
                ) : (
                  <>ผ่านชั้น {floor}!</>
                )
              ) : (
                <>แพ้ที่ชั้น {floor}... ฝึกเพิ่มแล้วกลับมาใหม่นะ</>
              )}
            </p>
            <ul className="loot">
              <li>
                <span>EXP{g.trainer.share && E.partyOf(g).length > 1 ? ' (ทั้งปาร์ตี้)' : ''}</span>
                <b>+{reward.exp * T.RATE.exp}</b>
              </li>
              {reward.win && (
                <li>
                  <span>เหรียญ{reward.first ? '' : ' (สู้ซ้ำ)'}</span>
                  <b>
                    <Coin n={reward.coins} />
                  </b>
                </li>
              )}
              {reward.gift && (
                <li className="drop">
                  <span>ของรางวัล: {itemName(reward.gift)}</span>
                  <b>+1</b>
                </li>
              )}
            </ul>
            {reward.win && floor < T.GYM.floors && (
              <button
                className="btn red"
                onClick={() => {
                  setPick(floor + 1)
                  start(floor + 1)
                }}
              >
                ขึ้นชั้น {floor + 1} ต่อ
              </button>
            )}
            {!reward.win && (
              <button className="btn red" onClick={() => start(floor)}>
                ลองชั้น {floor} อีกครั้ง
              </button>
            )}
            <button
              className="btn ghost"
              onClick={() => {
                setPick(Math.min(T.GYM.floors, G.topFloor(g.trainer) + 1))
                setPhase('list')
              }}
            >
              กลับหน้าหอคอย
            </button>
            {note && <p className="toastline">{note}</p>}
          </>
        )}
      </div>
    </div>
  )
}
