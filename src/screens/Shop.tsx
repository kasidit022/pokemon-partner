import { useState } from 'react'
import { store, useGame } from '../store'
import { ITEMS } from '../engine/items'
import { Coin } from '../components/common'
import { chime } from '../media'
import BagSheet from './Bag'
import * as T from '../engine/tuning'
import { packsNow } from '../engine/gacha'
import * as A from '../actions'

const GROUPS: [string, string][] = [
  ['food', 'อาหาร'],
  ['ball', 'บอล'],
  ['boost', 'ของพิเศษ'],
  ['held', 'ของสวมใส่'],
  ['evo', 'ไอเทมวิวัฒนาการ'],
]

export default function Shop({ onEvolve }: { onEvolve: (monId: string) => void }) {
  const g = useGame()!
  const [msg, setMsg] = useState('')
  const [bag, setBag] = useState(false)
  const t = g.trainer
  const buy = (id: string, price: number, name: string, n = 1) => {
    if (t.coins < price * n) return setMsg('เหรียญไม่พอ ไปซ้อมกับคู่หูเพื่อหาเหรียญเพิ่มนะ')
    store.update((gg) => {
      gg.trainer.coins -= price * n
      gg.trainer.inv[id] = (gg.trainer.inv[id] ?? 0) + n
    })
    chime([784, 1046], 70, 'square')
    setMsg(`ซื้อ${name} ×${n} แล้ว`)
  }
  const packs = (n: 1 | 10) => {
    if (!A.buyPacks(n)) return setMsg('เหรียญไม่พอ ไปซ้อมกับคู่หูเพื่อหาเหรียญเพิ่มนะ')
    chime([659, 880, 1175], 70, 'square')
    setMsg(`ซื้อซองการ์ด ${n} ซองแล้ว · ไปเปิดได้ที่หน้าหลัก`)
  }
  return (
    <div className="page">
      <h2 className="title shoptitle">
        ร้านค้า <Coin n={t.coins} />
      </h2>
      <p className="hint">ได้เหรียญจากการนั่งสมาธิ เดิน/วิ่ง ชกกระสอบ และส่งผลออกกำลังกายจริง · เบอร์รี่กับข้าวปั้นให้ฟรีไม่จำกัด · แรร์แคนดี้ยังดรอปจากบอสและมินิเกมด้วย</p>
      <button className="btn bagopen" onClick={() => setBag(true)}>
        เปิดกระเป๋าเพื่อใช้ของที่ซื้อ
      </button>
      {msg && <p className="toastline">{msg}</p>}
      <section className="card shop">
        <h4>ซองการ์ด</h4>
        <div className="shoprow">
          <div>
            <b>ซองการ์ดคู่หู</b> <span className="sub">มี {packsNow(t)} ซอง</span>
            <small>ซองละ 1 ใบ ลุ้น R · SR ★ · SSR 👑 · UR 💎 · LEGENDARY 🔱 · ซื้อสะสมได้ไม่จำกัด</small>
          </div>
          <span className="buys">
            <button className="buy" disabled={t.coins < T.GACHA.price} onClick={() => packs(1)}>
              {T.GACHA.price}
            </button>
            <button className="buy" disabled={t.coins < T.GACHA.price10} onClick={() => packs(10)}>
              ×10 · {T.GACHA.price10}
            </button>
          </span>
        </div>
      </section>
      {GROUPS.map(([gid, label]) => (
        <section key={gid} className="card shop">
          <h4>{label}</h4>
          {ITEMS.filter((i) => i.group === gid && !i.free).map((i) => (
            <div key={i.id} className="shoprow">
              <div>
                <b>{i.name}</b> <span className="sub">มี {t.inv[i.id] ?? 0}</span>
                <small>{i.desc}</small>
              </div>
              <span className="buys">
                <button className="buy" disabled={t.coins < i.price} onClick={() => buy(i.id, i.price, i.name)}>
                  {i.price}
                </button>
                <button className="buy" disabled={t.coins < i.price * 10} onClick={() => buy(i.id, i.price, i.name, 10)}>
                  ×10
                </button>
              </span>
            </div>
          ))}
        </section>
      ))}
      <BagSheet open={bag} onClose={() => setBag(false)} onEvolve={onEvolve} />
    </div>
  )
}
