import { useState } from 'react'
import { store } from '../store'
import * as E from '../engine/engine'
import { LangSwitch, Sprite, Thumb } from '../components/common'

const STARTERS = [1, 4, 7, 152, 155, 158, 252, 255, 258, 25, 133]

export default function Onboarding() {
  const [name, setName] = useState('')
  const [pick, setPick] = useState<number | null>(null)
  const [all, setAll] = useState(false)
  const pool = all ? E.DEX.filter((s) => !s.legend && !s.from) : STARTERS.map(E.sp)

  return (
    <div className="page onboard">
      <div className="langtop">
        <LangSwitch />
      </div>
      <h1 className="hero">คู่หูโปเกมอน</h1>
      <p className="hint">เลี้ยง ฝึก และเติบโตไปด้วยกัน</p>
      <label className="field">
        ชื่อเทรนเนอร์
        <input type="text" maxLength={20} value={name} placeholder="เช่น Kasidit" onChange={(e) => setName(e.target.value)} />
      </label>
      <h2 className="title">เลือกคู่หูตัวแรก</h2>
      {pick && (
        <div className="pickshow">
          <Sprite id={pick} />
          <b>{E.sp(pick).en}</b>
        </div>
      )}
      <div className={all ? 'grid' : 'starters'}>
        {pool.map((s) => (
          <button key={s.id} className={'cell' + (pick === s.id ? ' picked' : '')} onClick={() => setPick(s.id)}>
            <Thumb id={s.id} />
            <span>{s.en}</span>
          </button>
        ))}
      </div>
      {!all && (
        <button className="btn" onClick={() => setAll(true)}>
          ดูทั้งหมด
        </button>
      )}
      <button className="btn red sticky" disabled={!pick} onClick={() => pick && store.replace(E.newGame(name.trim() || 'เทรนเนอร์', pick))}>
        {pick ? `เริ่มเลยกับ ${E.sp(pick).en}!` : 'เลือกคู่หูก่อน'}
      </button>
    </div>
  )
}
