import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import * as T from '../engine/tuning'
import * as W from '../engine/town'
import * as A from '../actions'
import type { Game, Res, Town as TownT } from '../engine/types'
import { TYPE_TH } from '../engine/lines'
import { beep, chime } from '../media'
import { Coin, Sheet, Sprite, Thumb } from '../components/common'

const K = T.TOWN
type Part = 'land' | 'work' | 'build'
const ZONE_TH: Record<W.Zone, string> = { forest: 'ป่าไม้', quarry: 'เหมืองหิน' }
const OBSTACLE: Record<W.Zone, string[]> = { forest: ['🌳', '🪵', '🌿'], quarry: ['🪨', '⛰️', '🗻'] }
const TOOL_TH = { axe: 'ขวาน', pick: 'อีเต้อ' }
const resIcon = (r: Res) => W.RES.find((x) => x[0] === r)![2]
const costText = (c: W.Cost) =>
  (Object.entries(c) as [Res, number][])
    .filter(([, n]) => n)
    .map(([r, n]) => `${resIcon(r)}${n}`)
    .join(' ')
const typesText = (types: string[] | null) => (types ? types.map((t) => TYPE_TH[t] ?? t).join(' / ') : 'ทุกธาตุ')

export default function Town() {
  const g = useGame()!
  const town = g.trainer.town ?? W.ensureTown({ ...g.trainer })
  const [part, setPart] = useState<Part>('land')
  const [msg, setMsg] = useState('')
  const [clear, setClear] = useState<{ zone: W.Zone; i: number } | null>(null)

  // make sure the town exists and is up to date when the tab opens
  useEffect(() => A.townTick(), [])
  useEffect(() => {
    if (!g.trainer.town) A.townCollect()
  }, [g.trainer.town])

  const r = W.rank(town)
  const waiting = W.pending(town)
  const anyWaiting = waiting.some(([, n]) => n > 0)

  const collect = () => {
    const got = A.townCollect()
    const txt = costText(got)
    if (txt) chime([659, 880, 1175], 60, 'square')
    setMsg(txt ? `เก็บของเข้าคลัง ${txt}` : 'ยังไม่มีของให้เก็บ')
  }

  return (
    <div className="page town">
      <h2 className="title shoptitle">
        <span>
          {r.name} <span className="sub">คะแนนเมือง {r.score}{r.next ? ` / ${r.next}` : ''}</span>
        </span>
        <Coin n={g.trainer.coins} />
      </h2>
      <div className="stock">
        {W.RES.map(([k, name, icon]) => (
          <span key={k} title={name}>
            {icon} {Math.floor(town.stock[k])}
          </span>
        ))}
        <button className={'btn' + (anyWaiting ? ' red' : ' ghost')} onClick={collect}>
          เก็บทั้งหมด
          {anyWaiting ? ` (${waiting.filter(([, n]) => n).map(([k, n]) => `${resIcon(k)}${n}`).join(' ')})` : ''}
        </button>
      </div>
      {msg && <p className="toastline">{msg}</p>}
      <Visitors town={town} setMsg={setMsg} />

      <div className="seg">
        {(
          [
            ['land', 'พื้นที่'],
            ['work', 'งาน'],
            ['build', 'สร้างเมือง'],
          ] as [Part, string][]
        ).map(([k, l]) => (
          <button key={k} className={part === k ? 'on' : ''} onClick={() => setPart(k)}>
            {l}
          </button>
        ))}
      </div>

      {part === 'land' && <Land town={town} onClear={(zone, i) => setClear({ zone, i })} setMsg={setMsg} />}
      {part === 'work' && <Work g={g} town={town} setMsg={setMsg} />}
      {part === 'build' && <Build town={town} g={g} setMsg={setMsg} />}
      {clear && <Clear zone={clear.zone} plot={clear.i} onClose={() => setClear(null)} />}
    </div>
  )
}

/* ---------- pokemon asking to move in ---------- */
function Visitors({ town, setMsg }: { town: TownT; setMsg: (s: string) => void }) {
  if (!town.visitors.length) return null
  return (
    <section className="card visitors">
      {town.visitors.map((v, i) => (
        <div key={i} className="visitor">
          <Sprite id={v.sp} />
          <div>
            <b>{E.sp(v.sp).en}</b> อยากย้ายมาอยู่ในเมือง!
            <small>มาเพราะ {W.build(v.why)?.name ?? ''}</small>
          </div>
          <span className="buys">
            <button
              className="buy"
              onClick={() => {
                A.townVisitor(i, true)
                chime([523, 659, 784, 1046], 90)
                setMsg(`${E.sp(v.sp).en} ย้ายเข้าเมืองแล้ว ไปทำงานได้เลย`)
              }}
            >
              รับเข้าเมือง
            </button>
            <button className="buy ghostbuy" onClick={() => A.townVisitor(i, false)}>
              ไม่รับ
            </button>
          </span>
        </div>
      ))}
    </section>
  )
}

/* ---------- land: plots to clear, and the tools ---------- */
function Land({ town, onClear, setMsg }: { town: TownT; onClear: (z: W.Zone, i: number) => void; setMsg: (s: string) => void }) {
  const tap = (zone: W.Zone, i: number) => {
    const e = W.clearError(town, zone, i)
    if (e === 'done') return setMsg(`แปลงนี้เคลียร์แล้ว ส่งโปเกมอนไปทำงานได้ที่แท็บงาน`)
    if (e === 'locked') return setMsg(`เคลียร์ป่าให้ได้ ${K.quarryAfter} แปลงก่อน เหมืองหินถึงจะเปิด`)
    if (e === 'tool') return setMsg(`ต้องใช้${zone === 'forest' ? 'ขวาน' : 'อีเต้อ'}ขั้น ${K.plotTool[i]} อัปเกรดด้านล่างก่อนนะ`)
    const why = A.townCanClear()
    if (why) return setMsg(why)
    setMsg('')
    onClear(zone, i)
  }
  const upgrade = (which: 'axe' | 'pick') => {
    if (A.townUpgrade(which)) {
      chime([523, 784, 1046], 80, 'square')
      setMsg(`อัปเกรด${TOOL_TH[which]}แล้ว!`)
    } else setMsg('วัตถุดิบไม่พอ')
  }
  return (
    <>
      {(['forest', 'quarry'] as W.Zone[]).map((zone) => {
        const open = W.zoneOpen(town, zone)
        return (
          <section key={zone} className={'card zone ' + zone}>
            <h4>
              {ZONE_TH[zone]} <span className="sub">เคลียร์แล้ว {town[zone].length}/{K.plots}</span>
            </h4>
            {!open && <p className="hint">เคลียร์ป่าให้ได้ {K.quarryAfter} แปลงก่อน เหมืองหินถึงจะเปิด</p>}
            <div className="plots">
              {Array.from({ length: K.plots }, (_, i) => {
                const e = W.clearError(town, zone, i)
                return (
                  <button key={i} className={'plot' + (e === 'done' ? ' done' : e ? ' locked' : '')} onClick={() => tap(zone, i)}>
                    <span className="ob">{e === 'done' ? (zone === 'forest' ? '🪓' : '⛏️') : e === 'tool' || e === 'locked' ? '🔒' : OBSTACLE[zone][i % 3]}</span>
                    <small>{e === 'done' ? 'พร้อมทำงาน' : e === 'tool' ? `เครื่องมือขั้น ${K.plotTool[i]}` : e === 'locked' ? 'ยังปิดอยู่' : `HP ${W.plotHp(zone, i)}`}</small>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
      <section className="card shop">
        <h4>เครื่องมือ</h4>
        {(['axe', 'pick'] as const).map((w) => {
          const lv = town.tools[w]
          const c = W.toolCost(lv)
          return (
            <div key={w} className="shoprow">
              <div>
                <b>
                  {TOOL_TH[w]} ขั้น {lv}
                </b>
                <small>
                  ใช้เคลียร์{w === 'axe' ? 'ป่า' : 'เหมืองหิน'} · แรงทุบ ×{K.tool[lv - 1]}
                  {c ? ` · ขั้นถัดไป ×${K.tool[lv]}` : ' · ขั้นสูงสุดแล้ว'}
                </small>
              </div>
              {c && (
                <button className="buy" disabled={!W.afford(town, c)} onClick={() => upgrade(w)}>
                  {costText(c)}
                </button>
              )}
            </div>
          )
        })}
      </section>
      <p className="hint">
        เคลียร์แปลงด้วยคู่หูหลัก (ใช้พลังงาน {K.clearEnergy} ความอิ่ม {K.clearHunger}) · แตะตอนวงหดเข้ากรอบทองแรง ×{K.sweet} · ใต้แปลงอาจมีของซ่อน: เหรียญ ซองการ์ด แรร์แคนดี้ ไข่
      </p>
    </>
  )
}

/* ---------- work: who does what ---------- */
function Work({ g, town, setMsg }: { g: Game; town: TownT; setMsg: (s: string) => void }) {
  const [pickJob, setPickJob] = useState<W.JobId | null>(null)
  const n = W.workersOf(g).length
  const cap = W.workerCap(town)
  return (
    <>
      <p className="hint">
        คนงาน {n}/{cap} ตัว · สร้างบ้านเพิ่มเพื่อรับคนงานเพิ่ม · คู่หูหลักทำงานไม่ได้ · ของรอเก็บได้สูงสุด {K.capHours} ชม.
      </p>
      <div className="btnpair">
        <button
          className="btn red"
          onClick={() => {
            const k = A.townAuto()
            setMsg(`จัดคนงานแล้ว ${k} ตัว`)
          }}
        >
          จัดคนงานอัตโนมัติ
        </button>
        <button className="btn ghost" onClick={() => A.townUnassignAll()}>
          เรียกกลับทั้งหมด
        </button>
      </div>
      {W.JOBS.map((j) => {
        const s = W.slots(town, j.id)
        const ws = W.workersOf(g, j.id)
        const rate = W.jobRate(g, j.id)
        return (
          <section key={j.id} className={'card job' + (s ? '' : ' off')}>
            <div className="jobhead">
              <span className="jobicon">{j.icon}</span>
              <div>
                <b>{j.name}</b> <span className={'tag' + (j.types ? ' el' : '')}>{j.types ? `เฉพาะธาตุ ${typesText(j.types)}` : 'งานทั่วไป'}</span>
                <small>
                  {j.where}
                  {j.effect ? ` · ${j.effect}` : ''}
                </small>
              </div>
              <span className="sub">
                {ws.length}/{s}
              </span>
            </div>
            {s > 0 && (
              <>
                <div className="workers">
                  {ws.map((m) => (
                    <span key={m.id} className="worker">
                      <Thumb id={m.sp} shiny={m.shiny} rar={m.rar} />
                      <small>Lv.{m.lv}</small>
                    </span>
                  ))}
                  <button className="addworker" onClick={() => setPickJob(j.id)}>
                    เลือกคนงาน
                  </button>
                </div>
                {j.res && (
                  <small className="sub">
                    ผลิต {resIcon(j.res)} {rate.toFixed(1)} / ชม. · รอเก็บ {Math.floor(town.buf[j.id] ?? 0)}
                  </small>
                )}
              </>
            )}
          </section>
        )
      })}
      <Picker g={g} id={pickJob} onClose={() => setPickJob(null)} />
    </>
  )
}

const WHY_TH: Record<Exclude<W.WorkError, null>, string> = {
  active: 'คู่หูหลัก',
  busy: 'ไม่ว่าง',
  type: 'ธาตุไม่ตรง',
  full: 'ที่เต็ม',
  house: 'บ้านไม่พอ',
}
function Picker({ g, id, onClose }: { g: Game; id: W.JobId | null; onClose: () => void }) {
  if (!id) return <Sheet open={false} title="" />
  const j = W.job(id)!
  const list = [...g.mons].sort((a, b) => Number(W.canDo(b, j)) - Number(W.canDo(a, j)) || b.lv - a.lv)
  return (
    <Sheet open title={`${j.icon} ${j.name}`} onClose={onClose}>
      <p className="hint">
        {j.types ? `เฉพาะธาตุ ${typesText(j.types)}` : 'งานทั่วไป: ตัวไหนก็ทำได้ ธาตุนอร์มอลทำได้เร็วขึ้น'} · แตะเพื่อส่งไปหรือเรียกกลับ
      </p>
      <div className="pickgrid">
        {list.map((m) => {
          const here = m.job === id
          const e = here ? null : W.workError(g, m, id)
          const other = m.job && !here ? W.job(m.job) : null
          return (
            <button
              key={m.id}
              className={'pickmon' + (here ? ' on' : '') + (e ? ' no' : '')}
              disabled={!!e && e !== 'full'}
              onClick={() => (here ? A.townUnassign(m.id) : A.townAssign(m.id, id))}
            >
              <Thumb id={m.sp} shiny={m.shiny} rar={m.rar} />
              <b>{E.displayName(m)}</b>
              <small>
                Lv.{m.lv} · {E.sp(m.sp).types.map((t) => TYPE_TH[t] ?? t).join('/')}
              </small>
              <small>{here ? '✓ ทำงานนี้อยู่' : e ? WHY_TH[e] : other ? `ย้ายจาก${other.name}` : ''}</small>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}

/* ---------- build: the town grid ---------- */
const GROUPS: [W.Build['group'], string][] = [
  ['home', 'บ้าน'],
  ['work', 'อาคารทำงาน'],
  ['nature', 'ดึงดูดโปเกมอน'],
  ['deco', 'ตกแต่ง'],
]
function Build({ town, g, setMsg }: { town: TownT; g: Game; setMsg: (s: string) => void }) {
  const [sel, setSel] = useState<string | null>(null) // what to build
  const [picked, setPicked] = useState<number | null>(null) // a building to move or take down
  const [moving, setMoving] = useState(false)
  // a few workers stroll around town on free tiles
  const free: [number, number][] = []
  for (let y = 0; y < K.grid.h; y++) for (let x = 0; x < K.grid.w; x++) if (W.at(town, x, y) < 0) free.push([x, y])
  const walkers = W.workersOf(g)
    .slice(0, 8)
    .map((m, i) => ({ m, at: free[(i * 7 + m.sp * 3) % Math.max(1, free.length)] }))

  const tile = (x: number, y: number) => {
    const i = W.at(town, x, y)
    if (moving && picked !== null) {
      if (i < 0 && A.townMove(picked, x, y)) beep(660, 0.05, 'sine', 0.04)
      setMoving(false)
      setPicked(null)
      return
    }
    if (i >= 0) {
      setSel(null)
      setPicked(i === picked ? null : i)
      return
    }
    setPicked(null)
    if (!sel) return setMsg('เลือกสิ่งที่จะสร้างจากรายการด้านล่างก่อน แล้วแตะช่องว่าง')
    const b = W.build(sel)!
    if (!W.afford(town, b.cost)) return setMsg(`วัตถุดิบไม่พอสร้าง${b.name} (ต้องใช้ ${costText(b.cost)})`)
    if (A.townPlace(sel, x, y)) {
      chime([784, 1046], 60, 'square')
      setMsg(`สร้าง${b.name}แล้ว`)
    }
  }
  const p = picked !== null ? town.built[picked] : null
  const pb = p ? W.build(p.id) : null

  return (
    <>
      <p className="hint">
        คนงาน {W.workersOf(g).length}/{W.workerCap(town)} · บ้านเพิ่มที่อยู่คนงาน อาคารทำงานเพิ่มที่ทำงาน ของ<b>ดึงดูดโปเกมอน</b>ทำให้โปเกมอนป่าย้ายเข้ามาอยู่ · แตะของที่สร้างแล้วเพื่อย้ายหรือเก็บคืน (ได้วัตถุดิบคืนครบ)
      </p>
      <div className="towngrid" style={{ gridTemplateColumns: `repeat(${K.grid.w}, 1fr)` }}>
        {Array.from({ length: K.grid.w * K.grid.h }, (_, k) => {
          const x = k % K.grid.w
          const y = Math.floor(k / K.grid.w)
          const i = W.at(town, x, y)
          const b = i >= 0 ? W.build(town.built[i].id) : null
          const w = walkers.find((v) => v.at && v.at[0] === x && v.at[1] === y)
          return (
            <button key={k} className={'tile' + (i >= 0 && i === picked ? ' picked' : '') + (moving && i < 0 ? ' target' : '')} style={b?.tile ? { background: b.tile } : undefined} onClick={() => tile(x, y)} aria-label={b?.name ?? 'ช่องว่าง'}>
              {b?.icon}
              {w && !b && <Thumb id={w.m.sp} shiny={w.m.shiny} />}
            </button>
          )
        })}
      </div>
      {p && pb && (
        <div className="pickedbar">
          <b>
            {pb.icon} {pb.name}
          </b>
          <button className="btn" onClick={() => setMoving(true)}>
            {moving ? 'แตะช่องว่างที่จะย้ายไป' : 'ย้าย'}
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              A.townRemove(picked!)
              setPicked(null)
              setMoving(false)
              setMsg(`เก็บ${pb.name}คืน ได้วัตถุดิบคืน ${costText(pb.cost)}`)
            }}
          >
            เก็บคืน
          </button>
        </div>
      )}
      {GROUPS.map(([gid, label]) => (
        <section key={gid} className="card shop">
          <h4>{label}</h4>
          <div className="palette">
            {W.BUILDS.filter((b) => b.group === gid).map((b) => (
              <button key={b.id} className={'pal' + (sel === b.id ? ' on' : '') + (W.afford(town, b.cost) ? '' : ' poor')} onClick={() => (setSel(sel === b.id ? null : b.id), setPicked(null))}>
                <span className="palicon" style={b.tile ? { background: b.tile } : undefined}>
                  {b.icon}
                </span>
                <b>{b.name}</b>
                <small>{costText(b.cost)}</small>
                <small className="sub">
                  {b.house ? `ที่อยู่คนงาน +${b.house}` : b.jobs ? `${W.job(b.jobs[0])!.name} +${b.jobs[1]} ที่` : b.habitat ? `ดึงดูด${typesText(b.habitat)}` : `คะแนน +${b.score}`}
                </small>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

/* ---------- clearing a plot: tap as the ring closes on the gold frame ---------- */
const RING_SEC = 1.1
const SWEET: [number, number] = [0.7, 0.86]
function Clear({ zone, plot, onClose }: { zone: W.Zone; plot: number; onClose: () => void }) {
  const g = useGame()!
  const m = E.activeMon(g)
  const town = g.trainer.town!
  const max = W.plotHp(zone, plot)
  const [hp, setHp] = useState(max)
  const [pops, setPops] = useState<{ id: number; s: string; sweet: boolean }[]>([])
  const [done, setDone] = useState<W.Cleared | null>(null)
  const [shake, setShake] = useState(0)
  const ring = useRef<HTMLDivElement>(null)
  const t0 = useRef(performance.now())
  const popId = useRef(0)

  useEffect(() => {
    let raf = 0
    const f = (now: number) => {
      const k = (((now - t0.current) / 1000) % RING_SEC) / RING_SEC
      if (ring.current) {
        ring.current.style.transform = `scale(${1.9 - k * 1.5})`
        ring.current.classList.toggle('sweet', k >= SWEET[0] && k <= SWEET[1])
      }
      raf = requestAnimationFrame(f)
    }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [])

  const hit = () => {
    if (done) return
    const k = (((performance.now() - t0.current) / 1000) % RING_SEC) / RING_SEC
    const sweet = k >= SWEET[0] && k <= SWEET[1]
    const d = W.tapDamage(m, zone, W.toolOf(town, zone), sweet)
    const left = Math.max(0, hp - d)
    setHp(left)
    setShake((s) => s + 1)
    const id = ++popId.current
    setPops((p) => [...p.slice(-5), { id, s: (sweet ? 'เยี่ยม! ' : '') + Math.round(d), sweet }])
    setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 700)
    if (sweet) chime([880, 1175], 40, 'square')
    else beep(zone === 'forest' ? 220 : 140, 0.08, 'square', 0.05)
    if (left <= 0) {
      const r = A.townClear(zone, plot)
      setDone(r)
      chime([523, 659, 784, 1046, 1319], 90)
    }
  }

  const find = done?.find
  const findTxt = !find
    ? null
    : find.kind === 'res'
      ? `เจอ${done!.res === 'wood' ? 'ไม้' : 'หิน'}ซ่อนอยู่อีก ${find.n}!`
      : find.kind === 'coins'
        ? `เจอถุงเหรียญ ${find.n} เหรียญ!`
        : find.kind === 'pack'
          ? 'เจอซองการ์ด!'
          : find.kind === 'candy'
            ? 'เจอแรร์แคนดี้!'
            : 'เจอไข่โปเกมอน!'

  return (
    <div className="runner mini" role="dialog" aria-label="เคลียร์พื้นที่">
      <div className="runtop">
        <span className="runstat">
          เคลียร์{ZONE_TH[zone]} แปลงที่ {plot + 1}
        </span>
        <button className="x" onClick={onClose} aria-label="ปิด">
          ×
        </button>
      </div>
      <div className="runpanel clearpanel">
        {!done ? (
          <>
            <div className="hpline">
              <i style={{ width: (hp / max) * 100 + '%' }} />
            </div>
            <button className="clearfield" onPointerDown={hit}>
              <span key={shake} className="bigob shake">
                {OBSTACLE[zone][plot % 3]}
              </span>
              <span className="goldframe" />
              <span ref={ring} className="closering" />
              {pops.map((p) => (
                <em key={p.id} className={'tappop' + (p.sweet ? ' sweet' : '')}>
                  {p.s}
                </em>
              ))}
            </button>
            <div className="clearme">
              <Sprite id={m.sp} shiny={m.shiny} rar={m.rar} />
              <small>
                {E.displayName(m)} · {TOOL_TH[zone === 'forest' ? 'axe' : 'pick']} ขั้น {W.toolOf(town, zone)}
              </small>
            </div>
            <p className="hint center">แตะตอนวงหดเข้ากรอบทอง แรง ×{K.sweet} · พลังหมัดและเลเวลช่วยให้ทุบแรงขึ้น</p>
          </>
        ) : (
          <>
            <p className="result">
              เคลียร์แปลงที่ {plot + 1} แล้ว!
            </p>
            <ul className="loot">
              <li>
                <span>{done.res === 'wood' ? 'ไม้' : 'หิน'}</span>
                <b>
                  {resIcon(done.res)} +{done.n}
                </b>
              </li>
              {findTxt && (
                <li className="drop">
                  <span>{findTxt}</span>
                  <b>★</b>
                </li>
              )}
              <li>
                <span>ที่ทำงานใหม่</span>
                <b>{zone === 'forest' ? 'ตัดไม้ใหญ่ +1 · เก็บกิ่งไม้ +1' : 'ขุดหิน +1 · เก็บก้อนหิน +1'}</b>
              </li>
            </ul>
            <button className="btn red" onClick={onClose}>
              เยี่ยม!
            </button>
          </>
        )}
      </div>
    </div>
  )
}
