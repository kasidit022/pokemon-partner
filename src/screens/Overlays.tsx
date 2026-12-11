import { useEffect, useRef, useState } from 'react'
import { store, ui, useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import * as K from '../engine/gacha'
import type { Evo } from '../engine/types'
import { itemName } from '../engine/items'
import { beep, chime } from '../media'
import { Sheet, Sprite } from '../components/common'

/* ---------- Evolution: choose branch, then the classic flashing sequence ---------- */
export function Evolve({ monId, onDone }: { monId: string | null; onDone: () => void }) {
  const g = useGame()!
  const mon = g.mons.find((m) => m.id === monId) ?? null
  const [evo, setEvo] = useState<Evo | null>(null)
  const [phase, setPhase] = useState<'choose' | 'anim' | 'done'>('choose')
  const [flip, setFlip] = useState(false)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const options = mon ? E.eligibleEvos(mon, g.trainer.inv) : []
  const fromSp = useRef(0)

  const clear = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }
  useEffect(() => {
    setEvo(null)
    setPhase('choose')
    setFlip(false)
    return clear
  }, [monId])

  if (!mon) return null
  const close = () => {
    clear()
    onDone()
  }

  const start = (e: Evo) => {
    setEvo(e)
    setPhase('anim')
    fromSp.current = mon.sp
    let t = 0
    let gap = 420
    let on = false
    for (let i = 0; i < 14; i++) {
      t += gap
      gap = Math.max(110, gap * 0.85)
      timers.current.push(
        setTimeout(() => {
          on = !on
          setFlip(on)
          beep(on ? 660 : 520, 0.06, 'square', 0.03)
        }, t),
      )
    }
    timers.current.push(
      setTimeout(() => {
        store.update((gg) => {
          const m = gg.mons.find((x) => x.id === mon.id)!
          E.evolve(gg, m, e)
        })
        setFlip(true)
        setPhase('done')
        chime([523, 659, 784, 1046], 120)
      }, t + 500),
    )
  }

  if (phase === 'choose') {
    if (options.length === 0) {
      return (
        <Sheet open title="วิวัฒนาการ" onClose={close}>
          <p className="hint">ตอนนี้ยังไม่มีเงื่อนไขไหนครบ</p>
        </Sheet>
      )
    }
    return (
      <Sheet open title={`${E.displayName(mon)} กำลังจะวิวัฒนาการ`} onClose={close}>
        <p className="hint">{options.length > 1 ? 'เลือกร่างที่ต้องการ' : 'พร้อมแล้วหรือยัง?'}</p>
        <div className="opts">
          {options.map((o) => (
            <button key={o.to} className="opt evoopt" onClick={() => start(o)}>
              <Sprite id={o.to} shiny={mon.shiny} rar={mon.rar} />
              <span>
                {E.sp(o.to).en}
                <small>
                  {E.evoText(o)}
                  {o.kind === 'item' && ` (ใช้ไป 1 ชิ้น)`}
                  {o.kind === 'trade' && ` (ใช้ลิงก์เคเบิล${o.held ? ' + ' + itemName(o.held) : ''})`}
                </small>
              </span>
            </button>
          ))}
        </div>
        <button className="btn" onClick={close}>
          ยังก่อน
        </button>
      </Sheet>
    )
  }

  const shownId = phase === 'done' ? evo!.to : flip ? evo!.to : fromSp.current
  return (
    <div className="evoscreen" role="dialog" aria-label="วิวัฒนาการ">
      <p>{phase === 'done' ? `ยินดีด้วย! กลายเป็น ${E.sp(evo!.to).en} แล้ว!` : `เอ๊ะ? ${E.displayName(mon)} กำลังวิวัฒนาการ!`}</p>
      <div className={'evosprite' + (phase === 'anim' ? ' flashing' + (flip ? ' white' : '') : ' reveal')}>
        <Sprite id={shownId} shiny={mon.shiny} rar={mon.rar} />
      </div>
      {phase === 'done' && <div className="confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ left: (i * 41) % 100 + '%', animationDelay: (i % 8) * 0.12 + 's', background: ['#ffc93c', '#ff5a7a', '#3a86ff', '#2fb36b'][i % 4] }} />)}</div>}
      {phase === 'anim' ? (
        <button
          className="btn ghost light"
          onClick={() => {
            clear()
            setPhase('choose')
            setFlip(false)
            ui.say('...ยังไม่วิวัฒนาการก็ได้')
            close()
          }}
        >
          ยกเลิก (B)
        </button>
      ) : (
        <button className="btn red" onClick={close}>
          เยี่ยมเลย!
        </button>
      )}
    </div>
  )
}

/* ---------- Wild encounters waiting from walks ---------- */
export function Wild() {
  const g = useGame()!
  const queue = g.trainer.wild
  const [state, setState] = useState<'idle' | 'throw' | 'caught' | 'broke' | 'fled'>('idle')
  const [shake, setShake] = useState(0)
  const shinyRef = useRef<boolean | null>(null)
  if (!queue.length) return null
  const id = queue[0]
  if (shinyRef.current === null) shinyRef.current = E.rollShiny()
  const shiny = shinyRef.current
  const s = E.sp(id)
  const active = E.activeMon(g)
  const inv = g.trainer.inv
  const next = () => {
    shinyRef.current = null
    setState('idle')
    setShake(0)
    store.update((gg) => void gg.trainer.wild.shift())
  }
  const throwBall = (ball: 'pokeball' | 'greatball') => {
    if ((inv[ball] ?? 0) <= 0) return
    store.update((gg) => void gg.trainer.inv[ball]--)
    setState('throw')
    const ok = Math.random() < E.catchChance(id, active.bond, ball === 'greatball' ? 1.5 : 1)
    const shakes = ok ? 3 : 1 + Math.floor(Math.random() * 3)
    for (let i = 1; i <= shakes; i++) setTimeout(() => { setShake(i); beep(300, 0.05) }, 500 + i * 600)
    setTimeout(() => {
      if (ok) {
        store.update((gg) => {
          const m = E.addMon(gg, E.newMon(id, { shiny, lv: Math.max(2, Math.min(40, active.lv - 3 + Math.floor(Math.random() * 6))) }))
          E.log(m, 'จับได้ระหว่างเดินกับ ' + E.displayName(active))
        })
        setState('caught')
        chime([523, 659, 784, 1046], 110)
      } else if (Math.random() < 0.3) {
        setState('fled')
      } else setState('broke')
    }, 700 + shakes * 600)
  }
  return (
    <div className="wild" role="dialog" aria-label="โปเกมอนป่า">
      <div className="wildscene">
        {state !== 'throw' && state !== 'caught' && <Sprite id={id} shiny={shiny} className="wildmon" />}
        {(state === 'throw' || state === 'caught') && <div className={'ball' + (shake ? ' shake' + (shake % 2) : '')} key={shake} />}
      </div>
      <p className="wildtext">
        {state === 'idle' && `${s.en}${shiny ? ' (ไชนี่!)' : ''} ป่าโผล่มา!`}
        {state === 'broke' && `${s.en} ออกมาจากบอลแล้ว!`}
        {state === 'fled' && `${s.en} หนีไปแล้ว...`}
        {state === 'caught' && `จับ ${s.en} ได้แล้ว!`}
        {state === 'throw' && '...'}
      </p>
      {queue.length > 1 && <p className="hint center light">ยังมีอีก {queue.length - 1} ตัวรออยู่</p>}
      <div className="btnrow">
        {(state === 'idle' || state === 'broke') && (
          <>
            <button className="btn red" disabled={(inv.pokeball ?? 0) <= 0} onClick={() => throwBall('pokeball')}>
              โยนโปเกบอล ×{inv.pokeball ?? 0}
            </button>
            <button className="btn gold" disabled={(inv.greatball ?? 0) <= 0} onClick={() => throwBall('greatball')}>
              โยนซูเปอร์บอล ×{inv.greatball ?? 0}
            </button>
            <button className="btn ghost light" onClick={next}>
              ปล่อยไป
            </button>
          </>
        )}
        {(state === 'caught' || state === 'fled') && (
          <button className="btn red" onClick={next}>
            ต่อไป
          </button>
        )}
      </div>
      {(state === 'idle' || state === 'broke') && (inv.pokeball ?? 0) + (inv.greatball ?? 0) === 0 && <p className="hint center light">บอลหมดแล้ว ซื้อเพิ่มได้ที่ร้านค้า</p>}
    </div>
  )
}

/* ---------- Egg hatching ---------- */
export function Hatch() {
  const g = useGame()!
  const idx = g.trainer.eggs.findIndex((e) => e.got >= e.need)
  const [cracked, setCracked] = useState(false)
  if (idx < 0) return null
  const egg = g.trainer.eggs[idx]
  return (
    <div className="wild" role="dialog" aria-label="ไข่ฟัก">
      <div className="wildscene">{cracked ? <Sprite id={egg.sp} shiny={egg.shiny} className="wildmon" /> : <div className="bigegg" />}</div>
      <p className="wildtext">{cracked ? `${E.sp(egg.sp).en}${egg.shiny ? ' (ไชนี่!)' : ''} ฟักออกมาแล้ว!` : 'เอ๊ะ? ไข่กำลังจะฟัก!'}</p>
      <div className="btnrow">
        {!cracked ? (
          <button
            className="btn red"
            onClick={() => {
              setCracked(true)
              chime([392, 523, 659, 784], 120)
            }}
          >
            ดูเลย!
          </button>
        ) : (
          <button
            className="btn red"
            onClick={() => {
              store.update((gg) => {
                const e = gg.trainer.eggs.splice(idx, 1)[0]
                const m = E.addMon(gg, E.newMon(e.sp, { shiny: e.shiny, lv: 1, bond: 100 }))
                E.log(m, 'ฟักออกจากไข่')
                K.addPacks(gg.trainer, T.PACKS.egg, 'ไข่ฟัก')
              })
              setCracked(false)
            }}
          >
            รับเลี้ยง
          </button>
        )}
      </div>
    </div>
  )
}

/* ---------- Summary when returning after a while ---------- */
export function Away({ hours, onClose }: { hours: number; onClose: () => void }) {
  const g = useGame()!
  const party = E.partyOf(g)
  return (
    <Sheet open title={`ระหว่างที่ไม่อยู่ ${hours >= 24 ? Math.floor(hours / 24) + ' วัน' : Math.round(hours) + ' ชม.'}`} onClose={onClose}>
      <ul className="away">
        {party.map((m) => {
          const notes = [m.hunger < 25 && 'หิวแล้ว', m.energy < 20 && 'เหนื่อย', m.mood < 25 && 'งอนอยู่', m.sleeping && 'ยังหลับอยู่'].filter(Boolean)
          return (
            <li key={m.id}>
              <b>{E.displayName(m)}</b>
              <span>{notes.length ? notes.join(' · ') : 'สบายดี'}</span>
            </li>
          )
        })}
      </ul>
      <button className="btn red" onClick={onClose}>
        ไปดูกัน
      </button>
    </Sheet>
  )
}
