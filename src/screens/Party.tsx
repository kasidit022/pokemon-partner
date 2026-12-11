import { useMemo, useState } from 'react'
import { store, ui, useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import { line, TYPE_TH } from '../engine/lines'
import type { Mon } from '../engine/types'
import { Bar, Hearts, Sheet, Sprite, Thumb, TypeChip, mmss, useNow } from '../components/common'
import * as Camp from '../engine/camp'
import { chime } from '../media'
import { ITEMS, itemName } from '../engine/items'
import * as A from '../actions'

export default function Party({ onEvolve, goHome }: { onEvolve: (monId: string) => void; goHome: () => void }) {
  const g = useGame()!
  const [sel, setSel] = useState<string | null>(null)
  const [sort, setSort] = useState<'dex' | 'lv' | 'bond' | 'new'>('new')
  const [type, setType] = useState('')
  const party = E.partyOf(g)
  const pc = useMemo(() => {
    const list = g.mons.filter((m) => m.loc === 'pc' && (!type || E.sp(m.sp).types.includes(type)))
    const by = { dex: (m: Mon) => m.sp, lv: (m: Mon) => -m.lv, bond: (m: Mon) => -m.bond, new: (m: Mon) => -m.caught }[sort]
    return list.sort((a, b) => by(a) - by(b) || a.sp - b.sp)
  }, [g, g.saved, sort, type])
  const mon = g.mons.find((m) => m.id === sel) ?? null
  const types = Object.keys(TYPE_TH)

  return (
    <div className="page">
      <h2 className="title">
        ปาร์ตี้ <span className="sub">{party.length}/{T.PARTY_MAX}</span>
      </h2>
      <div className="party">
        {party.map((m) => (
          <button key={m.id} className={'pcard' + (m.id === g.trainer.active ? ' active' : '')} onClick={() => setSel(m.id)}>
            <div className="pimg">
              <Sprite id={m.sp} shiny={m.shiny} rar={m.rar} />
            </div>
            <div className="pinfo">
              <b>
                {E.displayName(m)}
                {m.shiny && <span className="shiny">✦</span>}
              </b>
              <span className="sub">
                Lv.{m.lv} {m.id === g.trainer.active ? '· คู่หูหลัก' : ''}
                {m.sleeping ? ' · หลับอยู่' : ''}
                {m.camp ? ` · อยู่${Camp.AWAY_TH[Camp.kindOf(m)]}` : ''}
              </span>
              <Hearts bond={m.bond} />
              <div className="minibars">
                <Bar value={m.hunger} color={m.hunger < 20 ? '#e5484d' : '#ff9f40'} />
                <Bar value={m.energy} color="#3a86ff" />
                <Bar value={m.mood} color="#ff5a7a" />
              </div>
            </div>
          </button>
        ))}
      </div>

      <h2 className="title">
        กล่อง PC <span className="sub">{g.mons.filter((m) => m.loc === 'pc').length} ตัว</span>
      </h2>
      <div className="filters">
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="เรียงตาม">
          <option value="new">ล่าสุด</option>
          <option value="dex">เลขโปเกเด็กซ์</option>
          <option value="lv">เลเวล</option>
          <option value="bond">ความสนิท</option>
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="ธาตุ">
          <option value="">ทุกธาตุ</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {TYPE_TH[t]}
            </option>
          ))}
        </select>
      </div>
      {pc.length === 0 ? (
        <p className="hint">ยังว่างอยู่ ตัวที่เกินปาร์ตี้ 6 ตัวจะมาอยู่ที่นี่</p>
      ) : (
        <div className="grid">
          {pc.map((m) => (
            <button key={m.id} className="cell" onClick={() => setSel(m.id)}>
              <Thumb id={m.sp} shiny={m.shiny} rar={m.rar} />
              <span>{E.displayName(m)}</span>
              <small>Lv.{m.lv}</small>
            </button>
          ))}
        </div>
      )}

      <MonSheet mon={mon} onClose={() => setSel(null)} onEvolve={onEvolve} goHome={goHome} />
    </div>
  )
}

function MonSheet({ mon, onClose, onEvolve, goHome }: { mon: Mon | null; onClose: () => void; onEvolve: (id: string) => void; goHome: () => void }) {
  const g = useGame()!
  const [armed, setArmed] = useState(false)
  const [msg, setMsg] = useState('')
  const now = useNow(1000, !!mon?.camp)
  if (!mon) return <Sheet open={false} title="" />
  const s = E.sp(mon.sp)
  const isActive = mon.id === g.trainer.active
  const partyFull = E.partyOf(g).length >= T.PARTY_MAX
  const evos = E.eligibleEvos(mon, g.trainer.inv)
  const close = () => {
    setArmed(false)
    setMsg('')
    onClose()
  }
  const activeBusy = !!E.activeMon(g).act
  const camp = Camp.campGains(mon, now)
  const CAMP_WHY: Record<string, string> = {
    active: 'คู่หูหลักไปไม่ได้ ตั้งตัวอื่นเป็นคู่หูหลักก่อน',
    busy: 'ตัวนี้ยังไม่ว่าง',
    full: 'ที่เต็มแล้ว รับตัวที่ไปอยู่กลับมาก่อน',
    coins: 'เหรียญไม่พอ',
  }

  return (
    <Sheet open title={E.displayName(mon)} onClose={close}>
      <div className="monhead">
        <div className="bigsprite">
          <Sprite id={mon.sp} shiny={mon.shiny} rar={mon.rar} />
        </div>
        <div>
          <div>
            #{String(s.id).padStart(3, '0')} {s.en} <span className="ja">{s.ja}</span>
          </div>
          <div className="chips">
            {s.types.map((t) => (
              <TypeChip key={t} t={t} />
            ))}
          </div>
          <div className="sub">
            Lv.{mon.lv} · {E.tierName(mon.bond)} ({Math.floor(mon.bond)})
          </div>
          <div className="sub">
            พลังหมัด Lv.{T.statLevel(mon.str)} · ความอึด Lv.{T.statLevel(mon.sta)} · จิตใจ Lv.{T.statLevel(mon.mind)}
          </div>
        </div>
      </div>
      <label className="field">
        ของสวมใส่
        <select value={mon.held ?? ''} onChange={(e) => A.setHeld(mon.id, e.target.value)}>
          <option value="">ไม่สวมอะไร</option>
          {ITEMS.filter((i) => i.group === 'held' && (i.id === mon.held || (g.trainer.inv[i.id] ?? 0) > 0)).map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} · {i.desc.replace('สวมแล้ว', '')}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        ชื่อเล่น
        <input
          type="text"
          maxLength={16}
          placeholder={s.en}
          value={mon.nick}
          onChange={(e) => store.update(() => void (mon.nick = e.target.value.slice(0, 16)))}
        />
      </label>
      <div className="btnrow">
        {!isActive && !mon.camp && (
          <button
            className="btn red"
            onClick={() => {
              if (activeBusy) return setMsg('คู่หูตัวปัจจุบันยังทำกิจกรรมอยู่ จบกิจกรรมก่อนนะ')
              store.update((gg) => {
                if (mon.loc === 'pc') {
                  if (E.partyOf(gg).length >= T.PARTY_MAX) {
                    const swap = E.activeMon(gg)
                    swap.loc = 'pc'
                  }
                  mon.loc = 'party'
                }
                gg.trainer.active = mon.id
              })
              close()
              goHome()
              setTimeout(() => {
                ui.anim('hop', 1100)
                ui.say(line('joined', mon.bond))
              }, 300)
            }}
          >
            ตั้งเป็นคู่หูหลัก
          </button>
        )}
        {evos.length > 0 && !mon.act && !mon.camp && (
          <button className="btn gold" onClick={() => onEvolve(mon.id)}>
            ✦ วิวัฒนาการ
          </button>
        )}
        {mon.loc === 'party' ? (
          <button
            className="btn"
            disabled={isActive}
            onClick={() => {
              store.update(() => void (mon.loc = 'pc'))
              close()
            }}
          >
            ย้ายไปกล่อง PC
          </button>
        ) : (
          <button
            className="btn"
            disabled={partyFull}
            onClick={() => {
              store.update(() => void (mon.loc = 'party'))
              close()
            }}
          >
            {partyFull ? 'ปาร์ตี้เต็มแล้ว' : 'ย้ายเข้าปาร์ตี้'}
          </button>
        )}
        <button className="btn" onClick={() => store.update(() => void (mon.fav = !mon.fav))}>
          {mon.fav ? '★ รายการโปรด' : '☆ เพิ่มรายการโปรด'}
        </button>
        <button
          className="btn ghost"
          disabled={isActive || mon.fav || !!mon.camp || g.mons.length <= 1}
          onClick={() => {
            if (!armed) return setArmed(true)
            store.update((gg) => {
              gg.mons = gg.mons.filter((x) => x.id !== mon.id)
            })
            close()
          }}
        >
          {armed ? 'แน่ใจ? แตะอีกครั้งเพื่อปล่อย' : 'ปล่อยกลับธรรมชาติ'}
        </button>
      </div>
      <h4>{mon.camp ? Camp.AWAY_TH[camp.kind] : 'ค่ายมวย · ทำงาน'}</h4>
      {mon.camp ? (
        <>
          <Bar value={(camp.hours / mon.camp.hours) * 100} color="var(--red)" />
          <p className="hint">
            {camp.done ? 'ครบเวลาแล้ว' : `เหลืออีก ${mmss(camp.left)}`} · ได้แล้ว {Camp.gainsText(camp)}
          </p>
          <button
            className={'btn' + (camp.done ? ' red' : '')}
            onClick={() => {
              store.update((gg) => {
                const r = Camp.collectCamp(mon, Date.now(), gg)
                setMsg(`กลับมาแล้ว: ${Camp.gainsText(r)}${r.items.length ? ` · ได้ ${r.items.map(itemName).join(', ')}` : ''}${r.ups ? ` · เลเวลอัปเป็น ${mon.lv}!` : ''}`)
                if (r.ups) chime([660, 880, 1046])
              })
            }}
          >
            {camp.done ? 'รับกลับบ้าน' : 'รับกลับก่อนเวลา (ได้เท่าที่ทำไป)'}
          </button>
        </>
      ) : (
        (['camp', 'work'] as Camp.AwayKind[]).map((kind) => (
          <div key={kind}>
            <p className="hint">
              {kind === 'work'
                ? `ไปทำงาน: ชั่วโมงละ เหรียญ +${T.WORK.coinsPerHour} · EXP +${T.WORK.expPerHour} และลุ้นไอเทม (รับได้ ${T.WORK.slots} ตัว)`
                : `ค่ายมวย: ชั่วโมงละ EXP +${T.CAMP.expPerHour} · พลังหมัด +${T.CAMP.strPerHour} · ความอึด +${T.CAMP.staPerHour} (รับได้ ${T.CAMP.slots} ตัว)`}
            </p>
            <div className="opts camp">
              {(kind === 'work' ? T.WORK : T.CAMP).hours.map((h) => (
                <button
                  key={h}
                  className="opt"
                  onClick={() => {
                    const why = Camp.campError(g, mon, h, kind)
                    if (why) return setMsg(CAMP_WHY[why])
                    store.update((gg) => void Camp.sendToCamp(gg, mon, h, Date.now(), kind))
                    setMsg(`ส่ง ${E.displayName(mon)} ไป${Camp.AWAY_TH[kind]} ${h} ชั่วโมงแล้ว`)
                  }}
                >
                  {h} ชม.
                  <small>{kind === 'work' ? 'ทำงาน' : 'ฝึกมวย'} · ฟรี</small>
                </button>
              ))}
            </div>
          </div>
        ))
      )}
      {msg && <p className="hint">{msg}</p>}
      {(isActive || mon.fav) && <p className="hint">ปล่อยคู่หูหลักหรือตัวในรายการโปรดไม่ได้</p>}
      <h4>บันทึกล่าสุด</h4>
      <ul className="log">
        {mon.log.slice(0, 15).map((l, i) => {
          const d = new Date(l.t)
          return (
            <li key={i}>
              <span>{l.x}</span>
              <time>
                {d.getDate()}/{d.getMonth() + 1} {String(d.getHours()).padStart(2, '0')}:{String(d.getMinutes()).padStart(2, '0')}
              </time>
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}
