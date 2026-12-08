import { useEffect, useState } from 'react'
import { migrate, store, useGame } from '../store'
import * as E from '../engine/engine'
import type { Game } from '../engine/types'
import { clearSprites, downloadAll } from '../media'
import Farm from './Farm'
import * as Camp from '../engine/camp'
import * as T from '../engine/tuning'
import { mmss, Sheet, Thumb, useNow } from '../components/common'

declare const __APP_VERSION__: string

export default function Me() {
  const g = useGame()!
  const t = g.trainer
  const [prog, setProg] = useState<[number, number, number] | null>(null)
  const [msg, setMsg] = useState('')
  const [armed, setArmed] = useState(false)
  const [usage, setUsage] = useState('')
  const away = Camp.inCamp(g)
  const [campOpen, setCampOpen] = useState(false)
  const [campMon, setCampMon] = useState('')
  const [campMsg, setCampMsg] = useState('')
  const canGo = g.mons.filter((m) => m.id !== t.active && !m.camp && !m.act).sort((a, b) => Number(b.loc === 'party') - Number(a.loc === 'party') || b.lv - a.lv)
  const full = away.length >= T.CAMP.slots
  const now = useNow(1000, away.length > 0)
  const owned = new Set(g.mons.map((m) => m.sp)).size

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => e.usage && setUsage((e.usage / 1048576).toFixed(1) + ' MB'))
  }, [prog])

  const exportData = async () => {
    const json = JSON.stringify(store.get())
    const name = `pokemon-partner-${E.today()}.json`
    const file = new File([json], name, { type: 'application/json' })
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'สำรองข้อมูลคู่หู' })
        return setMsg('ส่งไฟล์สำรองแล้ว')
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    setMsg('ดาวน์โหลดไฟล์สำรองแล้ว')
  }

  const importData = async (f: File) => {
    try {
      const j = JSON.parse(await f.text()) as Game
      if (!j || j.v !== 1 || !j.trainer || !Array.isArray(j.mons) || !j.mons.length || typeof j.mons[0].sp !== 'number') throw new Error()
      store.replace(migrate(j))
      setMsg(`กู้คืนแล้ว: ${j.mons.length} ตัว`)
    } catch {
      setMsg('ไฟล์นี้ไม่ใช่ข้อมูลสำรองของแอปนี้')
    }
  }

  return (
    <div className="page">
      <h2 className="title">
        คอกของ {t.name || 'เทรนเนอร์'} <span className="sub">แตะเพื่อทักทาย</span>
      </h2>
      <Farm />
      <section className="card">
        <h4 className="camphead">
          ค่ายมวย <span className="sub">{away.length}/{T.CAMP.slots} ที่</span>
        </h4>
        <p className="hint">
          ส่งตัวที่ไม่ใช่คู่หูหลักไปฝึกเองตามเวลาจริง ปิดแอปได้ ชั่วโมงละ EXP +{T.CAMP.expPerHour} · พลังหมัด +{T.CAMP.strPerHour} · ความอึด +{T.CAMP.staPerHour}
        </p>
        <button
          className="btn red"
          disabled={full}
          onClick={() => {
            setCampMon('')
            setCampMsg('')
            setCampOpen(true)
          }}
        >
          {full ? `ค่ายเต็มแล้ว (${T.CAMP.slots} ที่)` : 'ส่งเข้าค่ายมวย'}
        </button>
        {campMsg && !campOpen && <p className="toastline">{campMsg}</p>}
        {away.length === 0 ? null : (
          away.map((m) => {
            const c = Camp.campGains(m, now)
            return (
              <div key={m.id} className="shoprow">
                <span>
                  {E.displayName(m)} Lv.{m.lv}
                  <small>
                    {c.done ? 'ฝึกครบแล้ว' : `เหลือ ${mmss(c.left)}`} · EXP +{c.exp} · พลังหมัด +{c.str} · ความอึด +{c.sta}
                  </small>
                </span>
                <button
                  className="buy"
                  onClick={() =>
                    store.update(() => {
                      const r = Camp.collectCamp(m)
                      setCampMsg(`${E.displayName(m)} กลับมาแล้ว: EXP +${r.exp}${r.ups ? ` · เลเวล ${m.lv}` : ''}`)
                    })
                  }
                >
                  รับกลับ
                </button>
              </div>
            )
          })
        )}
      </section>
      <Sheet open={campOpen} title="ส่งเข้าค่ายมวย" onClose={() => setCampOpen(false)}>
        {campMsg && <p className="toastline">{campMsg}</p>}
        {canGo.length === 0 && <p className="hint">ยังไม่มีตัวที่ส่งได้ คู่หูหลักไปค่ายไม่ได้ ต้องมีโปเกมอนตัวอื่นที่ว่างอยู่ก่อน</p>}
        <div className="opts">
          {canGo.map((m) => (
            <div key={m.id} className="bagusers" style={{ gridColumn: '1 / -1' }}>
              <button className="opt evoopt baguser" onClick={() => setCampMon(campMon === m.id ? '' : m.id)}>
                <Thumb id={m.sp} shiny={m.shiny} />
                <span>
                  {E.displayName(m)}
                  <small>
                    Lv.{m.lv} · {m.loc === 'pc' ? 'อยู่ในกล่อง PC' : 'อยู่ในปาร์ตี้'} · {campMon === m.id ? 'เลือกเวลาด้านล่าง' : 'แตะเพื่อเลือก'}
                  </small>
                </span>
              </button>
              {campMon === m.id && (
                <div className="opts camp">
                  {T.CAMP.hours.map((h) => (
                    <button
                      key={h}
                      className="opt"
                      disabled={t.coins < Camp.campFee(h)}
                      onClick={() => {
                        const why = Camp.campError(g, m, h)
                        if (why) return setCampMsg(why === 'coins' ? 'เหรียญไม่พอ' : why === 'full' ? 'ค่ายเต็มแล้ว' : 'ตัวนี้ยังไปไม่ได้ตอนนี้')
                        store.update((gg) => void Camp.sendToCamp(gg, m, h))
                        setCampMsg(`ส่ง ${E.displayName(m)} เข้าค่ายมวย ${h} ชั่วโมงแล้ว`)
                        setCampOpen(false)
                      }}
                    >
                      {h} ชม.
                      <small>{Camp.campFee(h)} เหรียญ</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="hint">มีเหรียญ {t.coins} · ค่ายรับได้ {T.CAMP.slots} ตัว (ตอนนี้ {away.length})</p>
      </Sheet>
      <h2 className="title">เทรนเนอร์</h2>
      <section className="card">
        <label className="field">
          ชื่อเทรนเนอร์
          <input type="text" maxLength={20} value={t.name} onChange={(e) => store.update((gg) => void (gg.trainer.name = e.target.value.slice(0, 20)))} />
        </label>
        <div className="kv">
          <span>ซ้อมต่อเนื่อง</span>
          <b>{E.currentStreak(t)} วัน</b>
          <span>โปเกมอนที่เลี้ยง</span>
          <b>{g.mons.length} ตัว</b>
          <span>โปเกเด็กซ์</span>
          <b>{owned} / {E.DEX_MAX}</b>
          <span>เริ่มเล่นเมื่อ</span>
          <b>{new Date(t.created).toLocaleDateString('th-TH')}</b>
        </div>
      </section>

      <h2 className="title">ตั้งค่า</h2>
      <section className="card">
        <label className="check">
          <input type="checkbox" checked={t.free} onChange={(e) => store.update((gg) => void (gg.trainer.free = e.target.checked))} />
          <span>
            โหมดเลือกได้อิสระ
            <small>รับเลี้ยงตัวไหนก็ได้จากโปเกเด็กซ์ ปิดเพื่อเล่นแบบต้องจับเองจากการเดิน/วิ่ง และฟักไข่</small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={t.share} onChange={(e) => store.update((gg) => void (gg.trainer.share = e.target.checked))} />
          <span>
            แชร์ EXP ทั้งปาร์ตี้
            <small>EXP ที่คู่หูตัวหลักได้ ทุกตัวในปาร์ตี้ได้เท่ากันเต็มจำนวน ไม่หาร (ความสนิทและค่าการฝึกยังเป็นของตัวที่ลงมือ)</small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={t.sound} onChange={(e) => store.update((gg) => void (gg.trainer.sound = e.target.checked))} />
          <span>เสียง</span>
        </label>
      </section>

      <section className="card">
        <h4>สไปรต์</h4>
        <p className="hint">ดาวน์โหลดภาพโปเกมอนทั้งหมดเก็บไว้ในเครื่อง (~6 MB) เพื่อเล่นได้แม้ไม่มีเน็ต</p>
        {prog && (
          <>
            <div className="bar">
              <i style={{ width: (prog[0] / prog[1]) * 100 + '%', background: 'var(--grn)' }} />
            </div>
            <p className="hint">
              {prog[0]} / {prog[1]}
              {prog[2] ? ` · โหลดไม่สำเร็จ ${prog[2]}` : ''}
            </p>
          </>
        )}
        <div className="btnrow">
          <button
            className="btn red"
            disabled={!!prog && prog[0] < prog[1]}
            onClick={async () => {
              setProg([0, 1, 0])
              const r = await downloadAll((d, tot, f) => setProg([d, tot, f]))
              setMsg(r.failed ? `เสร็จแล้ว แต่ ${r.failed} ไฟล์โหลดไม่ได้ ลองกดอีกครั้ง` : 'ดาวน์โหลดสไปรต์ครบแล้ว เล่นออฟไลน์ได้')
            }}
          >
            ดาวน์โหลดสไปรต์ทั้งหมด
          </button>
          <button
            className="btn"
            onClick={async () => {
              await clearSprites()
              setProg(null)
              setMsg('ล้างแคชสไปรต์แล้ว')
            }}
          >
            ล้างแคชสไปรต์
          </button>
        </div>
      </section>

      <section className="card">
        <h4>สำรองข้อมูล</h4>
        <p className="hint">ข้อมูลอยู่ในเครื่องนี้เท่านั้น ถ้าลบแอปออกจากหน้าจอโฮม ข้อมูลจะหาย ควรสำรองไว้เป็นระยะ</p>
        <div className="btnrow">
          <button className="btn" onClick={exportData}>
            ส่งออกไฟล์สำรอง
          </button>
          <label className="btn filebtn">
            นำเข้าไฟล์สำรอง
            <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} />
          </label>
          <button
            className="btn ghost"
            onClick={() => {
              if (!armed) return setArmed(true)
              store.replace(null)
            }}
          >
            {armed ? 'แน่ใจ? แตะอีกครั้งเพื่อลบทั้งหมด' : 'เริ่มใหม่ทั้งหมด'}
          </button>
        </div>
        {msg && <p className="toastline">{msg}</p>}
      </section>
      <p className="hint center">
        เวอร์ชัน {__APP_VERSION__}
        {usage && ` · ใช้พื้นที่ ${usage}`}
        <br />
        ภาพโปเกมอนโหลดจาก PokeAPI · ทำไว้เล่นส่วนตัว ไม่ได้เกี่ยวข้องกับ Nintendo / Game Freak / The Pokémon Company
      </p>
    </div>
  )
}
