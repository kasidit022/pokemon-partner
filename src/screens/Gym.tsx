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

/** The eight gyms: rock-paper-scissors battles, three against three, beaten in order. */
export default function Gym({ open, onClose }: { open: boolean; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const won = G.badges(g.trainer)
  const [phase, setPhase] = useState<Phase>('list')
  const [gi, setGi] = useState(0)
  const [, redraw] = useState(0)
  const [last, setLast] = useState<G.Round | null>(null)
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [reward, setReward] = useState<G.GymReward | null>(null)
  const me = useRef<Side>({ team: [], i: 0 })
  const foe = useRef<Side>({ team: [], i: 0 })
  const wait = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    if (!open) return
    setPhase('list')
    setNote('')
    setReward(null)
  }, [open])
  useEffect(() => () => clearTimeout(wait.current), [])

  const start = (i: number) => {
    const why = E.canTrain(m)
    if (why) return setNote(line(why, m.bond))
    me.current = { team: G.myTeam(g.mons, m.id).map(G.fighterOf), i: 0 }
    foe.current = { team: G.gymTeam(i), i: 0 }
    setGi(i)
    setLast(null)
    setText(`${G.GYMS[i].leader} ส่ง ${cur(foe.current).name} ออกมา!`)
    setNote('')
    setBusy(false)
    setPhase('fight')
  }

  const end = (win: boolean) => {
    setReward(A.gymResult(gi, win))
    if (win) chime([523, 659, 784, 1046, 1319], 110)
    else beep(120, 0.5, 'sawtooth', 0.06)
    setPhase('over')
  }

  const play = (mv: G.Move) => {
    if (busy || phase !== 'fight') return
    const a = cur(me.current)
    const b = cur(foe.current)
    const r = G.resolve(a, b, mv, G.aiMove(b, a, G.GYMS[gi].habit))
    setLast(r)
    const parts = [`${a.name} ${G.MOVE_TH[r.ma]}${r.specA ? ' (ท่าไม้ตาย!)' : ''} · ${b.name} ${G.MOVE_TH[r.mb]}${r.specB ? ' (ท่าไม้ตาย!)' : ''}`]
    if (r.toB) parts.push(`${b.name} โดน ${r.toB}`)
    if (r.toA) parts.push(`${a.name} โดน ${r.toA}`)
    if (!r.toA && !r.toB) parts.push(r.ma === 'chg' && r.mb === 'chg' ? 'ต่างคนต่างชาร์จ' : 'ไม่มีใครโดน')
    if (r.win === 'a') beep(r.specA ? 1200 : 880, 0.08, 'square', 0.05)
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
      wait.current = setTimeout(() => end(over!), 900)
    }
  }

  if (!open) return null
  const gym = G.GYMS[gi]
  const a = cur(me.current)
  const b = cur(foe.current)
  const team = G.myTeam(g.mons, m.id)

  return (
    <div className="runner mini" role="dialog" aria-label="ยิม">
      <div className="runtop">
        <span className="runstat">{phase === 'list' ? 'ยิม' : gym.name}</span>
        <span className="runstat sub">เข็มกลัด {won}/{G.GYMS.length}</span>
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
              สู้ 3 ต่อ 3 แบบเป่ายิ้งฉุบ: <b>โจมตี</b>ชนะชาร์จ · <b>ชาร์จ</b>ชนะป้องกัน · <b>ป้องกัน</b>ชนะโจมตี ชาร์จจนเกจเต็มแล้วโจมตีจะเป็นท่าไม้ตายแรง ×{T.GYM.special} · ทีมของคุณ:{' '}
              {team.map((x) => `${E.displayName(x)} Lv.${x.lv}`).join(', ')}
            </p>
            {note && <p className="toastline">{note}</p>}
            {G.GYMS.map((y, i) => (
              <button key={i} className="opt evoopt gymrow" disabled={i > won} onClick={() => start(i)}>
                <Sprite id={y.team[2]} />
                <span>
                  {i + 1}. {y.name} {i < won ? '★' : ''}
                  <small>
                    {y.leader} · Lv.{G.gymLevel(i, 0)}–{G.gymLevel(i, 2)} · {i < won ? 'ชนะแล้ว สู้ซ้ำได้' : i === won ? `ชนะได้ ${itemName(y.gift)} + ${T.GYM.coins + i * T.GYM.coinsPerGym} เหรียญ` : 'ต้องชนะยิมก่อนหน้าก่อน'}
                  </small>
                </span>
                <TypeChip t={y.type} />
              </button>
            ))}
            <p className="hint">ใช้พลังงาน {T.GYM.energy} และความอิ่ม {T.GYM.hunger} ต่อครั้ง · ยิมที่ชนะแล้วสู้ซ้ำได้เหรียญ {T.GYM.rematch * 100}% วันละครั้ง</p>
          </>
        )}

        {phase !== 'list' && a && b && (
          <div className="duel" style={{ ['--c' as string]: TYPE_COLOR[gym.type] ?? '#888' }}>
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
                    HP {f.hp}/{f.max} · {(k ? me : foe).current.team.map((x, j) => (x.hp <= 0 ? '○' : j === (k ? me : foe).current.i ? '◉' : '●')).join(' ')}
                    {f.gauge >= 100 ? ' · เกจเต็ม!' : ''}
                  </small>
                </div>
              </div>
            ))}
          </div>
        )}

        {phase === 'fight' && (
          <>
            <p className="toastline duelmsg">{text}</p>
            <div className="duelbtns">
              {G.MOVES.map((mv) => (
                <button key={mv} className={'btn' + (mv === 'atk' ? ' red' : '') + (last?.ma === mv ? ' lastmv' : '')} disabled={busy} onPointerDown={() => play(mv)}>
                  {mv === 'atk' && a?.gauge >= 100 ? 'ท่าไม้ตาย!' : G.MOVE_TH[mv]}
                  <small>{mv === 'atk' ? 'ชนะชาร์จ' : mv === 'chg' ? 'ชนะป้องกัน +เกจ' : 'ชนะโจมตี'}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {phase === 'over' && reward && (
          <>
            <p className="result">
              {reward.win ? (reward.first ? <>ชนะ <b>{gym.name}</b> ได้เข็มกลัดที่ {gi + 1}!</> : <>ชนะ <b>{gym.name}</b> อีกครั้ง!</>) : <>แพ้ <b>{gym.leader}</b>... ฝึกเพิ่มแล้วกลับมาใหม่นะ</>}
            </p>
            <ul className="loot">
              <li>
                <span>EXP{g.trainer.share && E.partyOf(g).length > 1 ? ' (ทั้งปาร์ตี้)' : ''}</span>
                <b>+{reward.exp * T.RATE.exp}</b>
              </li>
              {reward.win && (
                <li>
                  <span>เหรียญ{!reward.first && !reward.coins ? ' (วันนี้รับค่าสู้ซ้ำไปแล้ว)' : ''}</span>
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
            <button className="btn red" onClick={() => setPhase('list')}>
              กลับไปเลือกยิม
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
