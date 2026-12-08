import { useState } from 'react'
import { store, useGame } from '../store'
import { ITEMS } from '../engine/items'
import { Coin } from '../components/common'
import { chime } from '../media'
import BagSheet from './Bag'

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
  const buy = (id: string, price: number, name: string) => {
    if (t.coins < price) return setMsg('เหรียญไม่พอ ไปซ้อมกับคู่หูเพื่อหาเหรียญเพิ่มนะ')
    store.update((gg) => {
      gg.trainer.coins -= price
      gg.trainer.inv[id] = (gg.trainer.inv[id] ?? 0) + 1
    })
    chime([784, 1046], 70, 'square')
    setMsg(`ซื้อ${name}แล้ว`)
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
      {GROUPS.map(([gid, label]) => (
        <section key={gid} className="card shop">
          <h4>{label}</h4>
          {ITEMS.filter((i) => i.group === gid && !i.free).map((i) => (
            <div key={i.id} className="shoprow">
              <div>
                <b>{i.name}</b> <span className="sub">มี {t.inv[i.id] ?? 0}</span>
                <small>{i.desc}</small>
              </div>
              <button className="buy" disabled={t.coins < i.price} onClick={() => buy(i.id, i.price, i.name)}>
                {i.price}
              </button>
            </div>
          ))}
        </section>
      ))}
      <BagSheet open={bag} onClose={() => setBag(false)} onEvolve={onEvolve} />
    </div>
  )
}
