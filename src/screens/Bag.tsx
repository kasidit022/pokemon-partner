import { useEffect, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import { ITEMS, itemName, type Item } from '../engine/items'
import * as A from '../actions'
import { Sheet, Thumb } from '../components/common'

const GROUPS: [Item['group'], string][] = [
  ['food', 'อาหาร'],
  ['ball', 'บอล'],
  ['boost', 'ของพิเศษ'],
  ['held', 'ของสวมใส่'],
  ['evo', 'ไอเทมวิวัฒนาการ'],
]

/** Everything the trainer owns, with a way to use each item from one place. */
export default function BagSheet({ open, onClose, onEvolve }: { open: boolean; onClose: () => void; onEvolve: (monId: string) => void }) {
  const g = useGame()!
  const [msg, setMsg] = useState('')
  const [openId, setOpenId] = useState('')
  useEffect(() => {
    if (open) {
      setMsg('')
      setOpenId('')
    }
  }, [open])
  if (!open) return <Sheet open={false} title="" />

  const inv = g.trainer.inv
  const active = E.activeMon(g)
  const owned = ITEMS.filter((i) => !i.free && (inv[i.id] ?? 0) > 0)

  const eat = (i: Item) => {
    const ok = A.feed(i.id)
    setMsg(ok ? `${E.displayName(active)} กิน${i.name}แล้ว` : `${E.displayName(active)} ยังกินตอนนี้ไม่ได้ (อิ่มอยู่หรือกำลังหลับ)`)
  }

  const candy = (id: string) => {
    if (!A.useCandy(id)) return
    const m = g.mons.find((x) => x.id === id)!
    setMsg(`${E.displayName(m)} เลเวลอัปเป็น Lv.${m.lv}${E.eligibleEvos(m, inv).length ? ' · พร้อมวิวัฒนาการแล้ว!' : ''}`)
  }
  const byParty = [...g.mons].sort((a, b) => Number(b.id === active.id) - Number(a.id === active.id) || Number(b.loc === 'party') - Number(a.loc === 'party') || b.lv - a.lv)

  return (
    <Sheet open title="กระเป๋า" onClose={onClose}>
      {msg && <p className="toastline">{msg}</p>}
      {owned.length === 0 && <p className="hint">กระเป๋ายังว่าง ซื้อของได้ที่แท็บร้านค้า หรือรับจากการส่งผลออกกำลังกายจริง</p>}
      {GROUPS.map(([gid, label]) => {
        const list = owned.filter((i) => i.group === gid)
        if (!list.length) return null
        return (
          <section key={gid} className="bagsec">
            <h4>{label}</h4>
            {gid === 'held' && <p className="hint baghint">สวมให้โปเกมอนได้ที่หน้าปาร์ตี้: แตะตัวที่ต้องการ แล้วเลือกที่ช่อง "ของสวมใส่"</p>}
            {gid === 'ball' && <p className="hint baghint">ใช้ตอนเจอโปเกมอนป่าหลังเดินหรือวิ่ง จะมีปุ่มโยนบอลขึ้นมาเอง</p>}
            {list.map((i) => {
              const users = gid === 'evo' ? E.itemUsers(g, i.id) : []
              return (
                <div key={i.id} className="bagitem">
                  <div className="shoprow">
                    <div>
                      <b>{i.name}</b> <span className="sub">×{inv[i.id]}</span>
                      <small>{i.desc}</small>
                    </div>
                    {gid === 'food' && (
                      <button className="buy use" onClick={() => eat(i)}>
                        ให้กิน
                      </button>
                    )}
                    {(gid === 'evo' || gid === 'boost') && (
                      <button className="buy use" onClick={() => setOpenId(openId === i.id ? '' : i.id)}>
                        {openId === i.id ? 'ปิด' : 'ใช้'}
                      </button>
                    )}
                  </div>
                  {gid === 'boost' && openId === i.id && (
                    <div className="bagusers">
                      {byParty.map((mon) => (
                        <button key={mon.id} className="opt evoopt baguser" disabled={mon.lv >= 100} onClick={() => candy(mon.id)}>
                          <Thumb id={mon.sp} shiny={mon.shiny} rar={mon.rar} />
                          <span>
                            {E.displayName(mon)}
                            <small>
                              {mon.lv >= 100 ? 'Lv.100 เต็มแล้ว' : `Lv.${mon.lv} → Lv.${mon.lv + 1} · ${mon.loc === 'pc' ? 'อยู่ในกล่อง PC' : 'อยู่ในปาร์ตี้'}`}
                            </small>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {gid === 'evo' && openId === i.id && (
                    <div className="bagusers">
                      {users.length === 0 && (
                        <p className="hint baghint">
                          ยังไม่มีโปเกมอนที่ใช้ของชิ้นนี้ได้ ใช้ได้กับ: {E.itemSpecies(i.id).map((s) => s.en).join(', ') || 'ไม่มี'}
                        </p>
                      )}
                      {users.map(({ mon, evo, missing, busy }) => (
                        <button
                          key={mon.id + evo.to}
                          className="opt evoopt baguser"
                          disabled={!!missing || busy}
                          onClick={() => {
                            onClose()
                            onEvolve(mon.id)
                          }}
                        >
                          <Thumb id={mon.sp} shiny={mon.shiny} rar={mon.rar} />
                          <span>
                            {E.displayName(mon)} → {E.sp(evo.to).en}
                            <small>
                              {missing
                                ? `ต้องมี${itemName(missing)}ด้วย`
                                : busy
                                  ? 'กำลังทำกิจกรรมอยู่ จบก่อนนะ'
                                  : `Lv.${mon.lv} · ${mon.loc === 'pc' ? 'อยู่ในกล่อง PC' : 'อยู่ในปาร์ตี้'} · แตะเพื่อวิวัฒนาการ`}
                            </small>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        )
      })}
      <p className="hint">เบอร์รี่กับข้าวปั้นมีไม่จำกัด ใช้ได้จากปุ่ม "ให้อาหาร"</p>
    </Sheet>
  )
}
