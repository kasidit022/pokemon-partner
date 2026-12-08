import { useMemo, useState } from 'react'
import { store, useGame } from '../store'
import * as E from '../engine/engine'
import { Sheet, Sprite, Thumb, TypeChip, Bar } from '../components/common'
import type { Species } from '../engine/types'

const STAT_TH: Record<string, string> = { hp: 'HP', atk: 'โจมตี', def: 'ป้องกัน', spa: 'โจมตีพิเศษ', spd: 'ป้องกันพิเศษ', spe: 'ความเร็ว' }

function chainOf(id: number) {
  let root = E.sp(id)
  while (root.from && root.from <= E.DEX_MAX) root = E.sp(root.from)
  const stages: Species[][] = [[root]]
  for (;;) {
    const next = stages[stages.length - 1].flatMap((s) => s.evos.filter((e) => e.to <= E.DEX_MAX).map((e) => E.sp(e.to)))
    if (!next.length) break
    stages.push(next)
  }
  return stages
}

export default function Dex() {
  const g = useGame()!
  const [q, setQ] = useState('')
  const [show, setShow] = useState<'all' | 'owned'>('all')
  const [sel, setSel] = useState<number | null>(null)
  const owned = useMemo(() => new Set(g.mons.map((m) => m.sp)), [g, g.saved])
  const seen = new Set(g.trainer.seen)
  const free = g.trainer.free
  const list = E.DEX.filter((s) => {
    if (show === 'owned' && !owned.has(s.id)) return false
    const known = free || seen.has(s.id) || owned.has(s.id)
    if (!q) return true
    return known && (s.en.toLowerCase().includes(q.toLowerCase()) || s.ja.includes(q) || String(s.id) === q)
  })

  return (
    <div className="page">
      <h2 className="title">
        โปเกเด็กซ์ <span className="sub">มีแล้ว {owned.size} · เคยเห็น {new Set([...seen, ...owned]).size} / {E.DEX_MAX}</span>
      </h2>
      <div className="filters">
        <input type="search" placeholder="ค้นหาชื่อหรือเลข" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={show} onChange={(e) => setShow(e.target.value as 'all' | 'owned')} aria-label="แสดง">
          <option value="all">ทั้งหมด</option>
          <option value="owned">ที่มีแล้ว</option>
        </select>
      </div>
      <div className="grid">
        {list.map((s) => {
          const known = free || seen.has(s.id) || owned.has(s.id)
          return (
            <button key={s.id} className={'cell' + (owned.has(s.id) ? ' owned' : '')} onClick={() => known && setSel(s.id)} disabled={!known}>
              <Thumb id={s.id} dark={!known} />
              <span>{known ? s.en : '???'}</span>
              <small>#{String(s.id).padStart(3, '0')}</small>
            </button>
          )
        })}
      </div>
      <DexSheet id={sel} onClose={() => setSel(null)} onPick={setSel} />
    </div>
  )
}

function DexSheet({ id, onClose, onPick }: { id: number | null; onClose: () => void; onPick: (id: number) => void }) {
  const g = useGame()!
  const [shiny, setShiny] = useState(false)
  const [done, setDone] = useState('')
  if (!id) return <Sheet open={false} title="" />
  const s = E.sp(id)
  const stages = chainOf(id)
  const count = g.mons.filter((m) => m.sp === id).length
  const close = () => {
    setDone('')
    setShiny(false)
    onClose()
  }
  return (
    <Sheet open title={`#${String(s.id).padStart(3, '0')} ${s.en}`} onClose={close}>
      <div className="monhead">
        <div className="bigsprite">
          <Sprite id={s.id} shiny={shiny} />
        </div>
        <div>
          <div>
            {s.en} <span className="ja">{s.ja}</span>
          </div>
          <div className="sub">{s.genus}</div>
          <div className="chips">
            {s.types.map((t) => (
              <TypeChip key={t} t={t} />
            ))}
          </div>
          <div className="sub">{count ? `เลี้ยงอยู่ ${count} ตัว` : 'ยังไม่มี'}</div>
        </div>
      </div>
      <div className="stats">
        {Object.entries(s.stats).map(([k, v]) => (
          <div className="st" key={k}>
            <span>{STAT_TH[k]}</span>
            <Bar value={v} max={160} color="#3a86ff" />
            <b>{v}</b>
          </div>
        ))}
      </div>
      {stages.length > 1 && (
        <>
          <h4>สายวิวัฒนาการ</h4>
          <div className="chain">
            {stages.map((row, i) => (
              <div className="stage" key={i}>
                {row.map((x) => {
                  const ev = x.from ? E.sp(x.from).evos.find((e) => e.to === x.id) : null
                  return (
                    <button key={x.id} className={'evo' + (x.id === id ? ' cur' : '')} onClick={() => onPick(x.id)}>
                      <Thumb id={x.id} />
                      <span>{x.en}</span>
                      {ev && <small>{E.evoText(ev)}</small>}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </>
      )}
      {g.trainer.free && (
        <>
          <label className="check">
            <input type="checkbox" checked={shiny} onChange={(e) => setShiny(e.target.checked)} /> ร่างไชนี่
          </label>
          <button
            className="btn red"
            onClick={() => {
              store.update((gg) => {
                const m = E.addMon(gg, E.newMon(id, { shiny }))
                E.log(m, 'รับเลี้ยงจากโปเกเด็กซ์')
                setDone(m.loc === 'party' ? 'เข้าปาร์ตี้แล้ว!' : 'ปาร์ตี้เต็ม เลยส่งไปกล่อง PC แล้ว')
              })
            }}
          >
            รับเลี้ยง {s.en}
          </button>
          {done && <p className="hint center">{done}</p>}
        </>
      )}
    </Sheet>
  )
}
