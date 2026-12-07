import { useState } from 'react'
import { store, useGame } from '../store'
import { ITEMS } from '../engine/items'
import { Coin } from '../components/common'
import { chime } from '../media'

const GROUPS: [string, string][] = [
  ['food', 'อาหาร'],
  ['ball', 'บอล'],
  ['evo', 'ไอเทมวิวัฒนาการ'],
]

export default function Shop() {
  const g = useGame()!
  const [msg, setMsg] = useState('')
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
      <p className="hint">ได้เหรียญจากการนั่งสมาธิ เดิน/วิ่ง และชกกระสอบ · เบอร์รี่กับข้าวปั้นให้ฟรีไม่จำกัด</p>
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
    </div>
  )
}
