import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import * as K from '../engine/gacha'
import * as A from '../actions'
import type { Rar } from '../engine/types'
import { beep, chime } from '../media'
import { Coin, Sprite, TypeChip } from '../components/common'

type Stage = 'pack' | 'card' | 'shown'
const RAR_TH: Record<Rar, string> = { R: 'R', SR: 'SR ★', SSR: 'SSR 👑', UR: 'UR 💎', LEG: 'LEGENDARY 🔱' }
const ORDER: Rar[] = ['LEG', 'UR', 'SSR', 'SR', 'R']
const cls = (r: Rar) => (r === 'R' ? '' : ' ' + r.toLowerCase())
const fanfare = (r: Rar) => {
  if (r === 'LEG') chime([392, 523, 659, 784, 1046, 1319, 1568, 2093], 110)
  else if (r === 'UR') chime([523, 784, 1046, 1319, 1568, 2093], 95, 'triangle')
  else if (r === 'SSR') chime([523, 659, 784, 1046, 1319, 1568], 90)
  else if (r === 'SR') chime([659, 880, 1175], 90)
  else chime([523, 659], 80, 'sine')
}

/** Card packs: drag a finger along the top of the pack to tear it open, then tap the card to turn it over. */
export default function Gacha({ open, onClose }: { open: boolean; onClose: () => void }) {
  const g = useGame()!
  const [pack, setPack] = useState<ReturnType<typeof A.gachaPeek>>(null)
  const [stage, setStage] = useState<Stage>('pack')
  const [tear, setTear] = useState(0) // 0..1: how far the top is torn
  const [msg, setMsg] = useState('')
  const [many, setMany] = useState<ReturnType<typeof A.gachaMany> | null>(null)
  const [sellR, setSellR] = useState(true)
  const drag = useRef<{ x0: number; w: number } | null>(null)
  const left = K.packsNow(g.trainer)

  const next = () => {
    setPack(A.gachaPeek())
    setStage('pack')
    setTear(0)
  }
  useEffect(() => {
    if (!open) return
    setMsg('')
    next()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const rip = () => {
    if (stage !== 'pack' || !pack) return
    setTear(1)
    chime([220, 330, 440], 40, 'sawtooth')
    setTimeout(() => setStage('card'), 350)
  }
  const down = (e: React.PointerEvent) => {
    if (stage !== 'pack' || !pack) return
    const r = e.currentTarget.getBoundingClientRect()
    drag.current = { x0: e.clientX, w: r.width }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* the drag still works while the finger stays on the pack */
    }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || stage !== 'pack') return
    const p = Math.max(0, Math.min(1, Math.abs(e.clientX - d.x0) / (d.w * 0.75)))
    if (p > tear + 0.08) beep(300 + p * 500, 0.03, 'sawtooth', 0.02)
    setTear(p)
    if (p >= 1) {
      drag.current = null
      rip()
    }
  }
  const up = () => {
    if (drag.current && tear < 1) setTear(0)
    drag.current = null
  }

  const flip = () => {
    if (stage !== 'card' || !pack) return
    setStage('shown')
    fanfare(pack.rar)
  }
  const take = (keep: boolean) => {
    if (!pack) return
    const s = E.sp(pack.sp)
    A.gachaTake(keep)
    setMsg(keep ? `${s.en}${T.RAR_MARK[pack.rar]} เข้าทีมแล้ว` : `แลก ${s.en} เป็น ${T.GACHA.sell[pack.rar]} เหรียญ`)
    next()
  }

  const bulk = (n: number) => {
    const got = A.gachaMany(n, sellR)
    if (!got.length) return
    fanfare(ORDER.find((r) => got.some((p) => p.rar === r)) ?? 'R')
    // the best cards first
    setMany([...got].sort((a, b) => ORDER.indexOf(a.rar) - ORDER.indexOf(b.rar)))
    setMsg('')
    next()
  }

  if (!open) return null
  const s = pack ? E.sp(pack.sp) : null
  const have = pack ? g.mons.filter((m) => m.sp === pack.sp) : []
  const glow = pack ? cls(pack.rar) : ''
  const pl = K.pityLeft(g.trainer)

  return (
    <div className="runner mini" role="dialog" aria-label="เปิดซองการ์ด">
      <div className="runtop">
        <span className="runstat">ซองการ์ด</span>
        <span className="runstat sub">
          เหลือ {left} ซอง · <Coin n={g.trainer.coins} />
        </span>
        <button className="x" onClick={onClose} aria-label="ปิด">
          ×
        </button>
      </div>
      <div className="runpanel gacha">
        {msg && <p className="toastline">{msg}</p>}
        {!many && (
          <p className="pitybar">
            <span>
              การันตี SR ใน <b>{pl.sr}</b>
            </span>
            <span>
              SSR ใน <b>{pl.ssr}</b>
            </span>
            <span>
              UR 💎 ใน <b>{pl.ur}</b>
            </span>
            <span>
              LEGENDARY 🔱 ใน <b>{pl.leg}</b> ซอง
            </span>
          </p>
        )}
        {many && (
          <>
            <p className="result">
              เปิด {many.length} ซอง · เก็บ {many.filter((p) => p.kept).length} ตัว · ได้ <Coin n={many.reduce((a, p) => a + p.coins, 0)} />
            </p>
            <div className="pullgrid">
              {many.map((p, i) => (
                <div key={i} className={'pull' + cls(p.rar) + (p.kept ? '' : ' sold')}>
                  <Sprite id={p.sp} shiny={p.shiny} rar={p.rar} />
                  <b>{E.sp(p.sp).en}</b>
                  <small>
                    {RAR_TH[p.rar]}
                    {p.shiny ? ' ✦' : ''}
                    {p.kept ? '' : ` · ขาย ${p.coins}`}
                  </small>
                </div>
              ))}
            </div>
            <button className="btn red" onClick={() => setMany(null)}>
              ตกลง
            </button>
          </>
        )}
        {!many && left > 1 && pack && stage === 'pack' && (
          <div className="bulkbox">
            <label>
              <input type="checkbox" checked={sellR} onChange={(e) => setSellR(e.target.checked)} /> ขายใบ R อัตโนมัติ (เก็บแค่ SR ขึ้นไป)
            </label>
            <div className="btnpair">
              <button className="btn" onClick={() => bulk(10)}>
                เปิดรวด 10
              </button>
              <button className="btn" onClick={() => bulk(left)}>
                เปิดทั้งหมด ({left})
              </button>
            </div>
          </div>
        )}
        {!many && !pack && (
          <>
            <p className="result">ซองหมดแล้ว</p>
            <p className="hint center">
              ได้ซองฟรีวันละ {T.GACHA.perDay} ซอง ไม่ได้เปิดก็สะสมไว้ได้ไม่จำกัด ซื้อเพิ่มได้ที่ร้านค้า · โอกาส LEGENDARY {T.GACHA.leg * 100}% · UR {T.GACHA.ur * 100}% · SSR {T.GACHA.ssr * 100}% · SR {T.GACHA.sr * 100}% · การันตี SR ทุก {T.GACHA.pity} · SSR ทุก {T.GACHA.pitySSR} · UR ทุก {T.GACHA.pityUR} · LEGENDARY ทุก {T.GACHA.pityLEG} ซอง
            </p>
            <button className="btn ghost" onClick={onClose}>
              กลับ
            </button>
          </>
        )}

        {!many && pack && stage === 'pack' && (
          <>
            <div className={'pack' + glow} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              <div className="packtop" style={{ transform: `translateY(${-tear * 26}px) rotate(${tear * 14}deg)`, opacity: 1 - tear * 0.7 }}>
                <i style={{ width: tear * 100 + '%' }} />
              </div>
              <div className="packbody">
                <span className="packball" />
                <b>PARTNER PACK</b>
                <small>1 ใบ</small>
              </div>
            </div>
            <p className="hint center">ใช้นิ้วปาดไปด้านข้างตามรอยปรุเพื่อฉีกซอง</p>
            <button className="btn ghost" onClick={rip}>
              ฉีกซองเลย
            </button>
          </>
        )}

        {!many && pack && s && stage !== 'pack' && (
          <>
            <button className={'gcard' + (stage === 'shown' ? ' up' : '') + (stage === 'shown' ? glow : '')} onClick={flip} aria-label={stage === 'shown' ? s.en : 'แตะเพื่อพลิกการ์ด'}>
              <span className="gback">
                <span className="packball" />
              </span>
              <span className="gface">
                <em>{RAR_TH[pack.rar]}</em>
                {stage === 'shown' && <Sprite id={pack.sp} shiny={pack.shiny} rar={pack.rar} />}
                <b>
                  {s.en}
                  {T.RAR_MARK[pack.rar]}
                  {pack.shiny ? ' ✦' : ''}
                </b>
                <span className="chips">
                  {s.types.map((t) => (
                    <TypeChip key={t} t={t} />
                  ))}
                </span>
                <small>
                  {K.isSpecial(pack.rar) ? (
                    <>
                      Lv.100 · ค่าพลังเต็มทุกช่อง · ร่างไชนี่สีพิเศษ · ดาเมจและ HP +{Math.round((T.rarBonus(pack.rar) - 1) * 100)}%
                    </>
                  ) : (
                    <>
                      Lv.{T.adoptLevel(E.depth(pack.sp))} · {pack.rar === 'R' ? 'ค่าพลังปกติ' : `ดาเมจและ HP ในยิม +${Math.round((T.rarBonus(pack.rar) - 1) * 100)}%`}
                    </>
                  )}
                </small>
              </span>
            </button>
            {stage === 'card' && <p className="hint center">แตะการ์ดเพื่อพลิก</p>}
            {stage === 'shown' && (
              <>
                <p className="hint center">
                  {have.length ? `มี ${s.en} อยู่แล้ว ${have.length} ตัว (${have.map((m) => `${m.rar ?? 'R'} Lv.${m.lv}`).join(', ')})` : `ยังไม่มี ${s.en} ในทีม`}
                </p>
                <div className="btnpair">
                  <button className="btn red" onClick={() => take(true)}>
                    เก็บไว้
                  </button>
                  <button className="btn ghost" onClick={() => take(false)}>
                    แลก {T.GACHA.sell[pack.rar]} เหรียญ
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
