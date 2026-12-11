import { Fragment, useEffect, useState } from 'react'
import { badges, GYMS, topFloor } from '../engine/battle'
import { migrate, store, useGame } from '../store'
import * as E from '../engine/engine'
import type { Game } from '../engine/types'
import { clearSprites, downloadAll } from '../media'
import Farm from './Farm'
import * as Camp from '../engine/camp'
import * as T from '../engine/tuning'
import { LangSwitch, mmss, Sheet, Thumb, useNow } from '../components/common'
import { itemName } from '../engine/items'
import { chime } from '../media'

declare const __APP_VERSION__: string

export default function Me() {
  const g = useGame()!
  const t = g.trainer
  const [prog, setProg] = useState<[number, number, number] | null>(null)
  const [msg, setMsg] = useState('')
  const [armed, setArmed] = useState(false)
  const [usage, setUsage] = useState('')
  const owned = new Set(g.mons.map((m) => m.sp)).size
  const st = t.stats ?? {}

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
      <AwayCard kind="camp" />
      <AwayCard kind="work" />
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

      <h2 className="title">สถิติ</h2>
      <section className="card">
        <div className="kv">
          {(
            [
              ['เลเวลสูงสุด', `Lv.${Math.max(...g.mons.map((m) => m.lv))}`],
              ['เข็มกลัดยิม', `${badges(t)} / ${GYMS.length}`],
              ['หอคอยยิม', `ชั้น ${topFloor(t)} / 100`],
              ['ยิม ชนะ · แพ้', `${st.gymWins ?? 0} · ${st.gymLosses ?? 0}`],
              ['บอสที่ชนะ', `${t.boss.wins} ตัว`],
              ['บอสระดับสูงสุดที่เปิด', `${t.boss.rank + 1}`],
              ['เจอ Arceus · รอดนานสุด', `${st.arceus ?? 0} ครั้ง · ${t.boss.arc ?? 0} วิ`],
              ['วิ่งเก็บเหรียญ ไกลสุด', `${Math.floor(t.runner.best)} ม.`],
              ['ทายเงา ดีสุด', `${t.mini.best} / ${T.SHADOW.rounds}`],
              ['ตีให้ทัน ดีสุด', `${st.whackBest ?? 0} ตัว`],
              ['จับคู่การ์ด เปิดครบ', `${st.memoryClear ?? 0} ครั้ง`],
              ['ตกปลา ตกได้', `${st.fishLanded ?? 0} ครั้ง`],
              ['แรร์แคนดี้ที่ใช้', `${st.candy ?? 0} เม็ด`],
              ['แบทเทิลรอยัล เล่น · ชนะ · อันดับดีสุด', `${st.royale ?? 0} · ${st.royaleWins ?? 0} · ${st.royaleBest ? '#' + st.royaleBest : '-'}`],
              ['แบทเทิลรอยัล ล้มรวม · มากสุดต่อเกม', `${st.royaleKills ?? 0} · ${st.royaleMostKills ?? 0}`],
              ['ซองที่เปิด · SR · SSR · UR · LEG', `${st.packs ?? 0} · ${st.packSR ?? 0} · ${st.packSSR ?? 0} · ${st.packUR ?? 0} · ${st.packLEG ?? 0}`],
              ['Pikachu สีดำ', t.black ? 'ได้แล้ว' : 'ยังไม่ได้'],
            ] as [string, string][]
          ).map(([k, v]) => (
            <Fragment key={k}>
              <span>{k}</span>
              <b>{v}</b>
            </Fragment>
          ))}
        </div>
        <p className="hint">ตัวเลขที่เพิ่งเริ่มนับ (ยิม Arceus ตีให้ทัน จับคู่การ์ด ตกปลา แคนดี้) นับตั้งแต่อัปเดตนี้เป็นต้นไป</p>
      </section>

      <h2 className="title">ตั้งค่า</h2>
      <section className="card">
        <div className="langrow">
          <span>
            ภาษา · Language
            <small>ไทย / English</small>
          </span>
          <LangSwitch />
        </div>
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

/** The boxing camp or the workplace: who is away, what they have earned, and a way to send one more. */
function AwayCard({ kind }: { kind: Camp.AwayKind }) {
  const g = useGame()!
  const t = g.trainer
  const C = kind === 'work' ? T.WORK : T.CAMP
  const name = Camp.AWAY_TH[kind]
  const away = Camp.inCamp(g, kind)
  const now = useNow(1000, away.length > 0)
  const [open, setOpen] = useState(false)
  const [pickId, setPickId] = useState('')
  const [msg, setMsg] = useState('')
  const canGo = g.mons.filter((m) => m.id !== t.active && !m.camp && !m.act).sort((a, b) => Number(b.loc === 'party') - Number(a.loc === 'party') || b.lv - a.lv)
  const full = away.length >= C.slots
  const send = kind === 'work' ? 'ส่งไปทำงาน' : 'ส่งเข้าค่ายมวย'
  return (
    <section className="card">
      <h4 className="camphead">
        {name} <span className="sub">{away.length}/{C.slots} ที่</span>
      </h4>
      <p className="hint">
        {kind === 'work'
          ? `ส่งตัวที่ไม่ใช่คู่หูหลักไปทำงานตามเวลาจริง ปิดแอปได้ ไม่เสียเหรียญ ชั่วโมงละ เหรียญ +${T.WORK.coinsPerHour} · EXP +${T.WORK.expPerHour} และมีลุ้นได้ไอเทมทุกชั่วโมง`
          : `ส่งตัวที่ไม่ใช่คู่หูหลักไปฝึกเองตามเวลาจริง ปิดแอปได้ ไม่เสียเหรียญ ชั่วโมงละ EXP +${T.CAMP.expPerHour} · พลังหมัด +${T.CAMP.strPerHour} · ความอึด +${T.CAMP.staPerHour}`}
      </p>
      <button
        className="btn red"
        disabled={full}
        onClick={() => {
          setPickId('')
          setMsg('')
          setOpen(true)
        }}
      >
        {full ? `${name}เต็มแล้ว (${C.slots} ที่)` : send}
      </button>
      {msg && !open && <p className="toastline">{msg}</p>}
      {away.map((m) => {
        const c = Camp.campGains(m, now)
        return (
          <div key={m.id} className="shoprow">
            <span>
              {E.displayName(m)} Lv.{m.lv}
              <small>
                {c.done ? 'ครบเวลาแล้ว' : `เหลือ ${mmss(c.left)}`} · {Camp.gainsText(c)}
              </small>
            </span>
            <button
              className="buy"
              onClick={() =>
                store.update((gg) => {
                  const r = Camp.collectCamp(m, Date.now(), gg)
                  setMsg(
                    `${E.displayName(m)} กลับมาแล้ว: ${Camp.gainsText(r)}${r.items.length ? ` · ได้ ${r.items.map(itemName).join(', ')}` : ''}${r.ups ? ` · เลเวลอัปเป็น ${m.lv}!` : ''}`,
                  )
                  if (r.ups) chime([660, 880, 1046])
                })
              }
            >
              รับกลับ
            </button>
          </div>
        )
      })}
      <Sheet open={open} title={send} onClose={() => setOpen(false)}>
        {msg && <p className="toastline">{msg}</p>}
        {canGo.length === 0 && <p className="hint">ยังไม่มีตัวที่ส่งได้ คู่หูหลักไปไม่ได้ ต้องมีโปเกมอนตัวอื่นที่ว่างอยู่ก่อน</p>}
        <div className="opts">
          {canGo.map((m) => (
            <div key={m.id} className="bagusers" style={{ gridColumn: '1 / -1' }}>
              <button className="opt evoopt baguser" onClick={() => setPickId(pickId === m.id ? '' : m.id)}>
                <Thumb id={m.sp} shiny={m.shiny} rar={m.rar} />
                <span>
                  {E.displayName(m)}
                  <small>
                    Lv.{m.lv} · {m.loc === 'pc' ? 'อยู่ในกล่อง PC' : 'อยู่ในปาร์ตี้'} · {pickId === m.id ? 'เลือกเวลาด้านล่าง' : 'แตะเพื่อเลือก'}
                  </small>
                </span>
              </button>
              {pickId === m.id && (
                <div className="opts camp">
                  {C.hours.map((h) => (
                    <button
                      key={h}
                      className="opt"
                      onClick={() => {
                        const why = Camp.campError(g, m, h, kind)
                        if (why) return setMsg(why === 'coins' ? 'เหรียญไม่พอ' : why === 'full' ? `${name}เต็มแล้ว` : 'ตัวนี้ยังไปไม่ได้ตอนนี้')
                        store.update((gg) => void Camp.sendToCamp(gg, m, h, Date.now(), kind))
                        setMsg(`ส่ง ${E.displayName(m)} ไป${name} ${h} ชั่วโมงแล้ว`)
                        setOpen(false)
                      }}
                    >
                      {h} ชม.
                      <small>{kind === 'work' ? `เหรียญ +${h * T.WORK.coinsPerHour}` : `EXP +${h * T.CAMP.expPerHour}`}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </Sheet>
    </section>
  )
}
