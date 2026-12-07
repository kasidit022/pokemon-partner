import { useEffect, useState } from 'react'
import { useGame } from '../store'
import * as T from '../engine/tuning'
import * as W from '../engine/workout'
import { itemName } from '../engine/items'
import * as A from '../actions'
import { Coin, Sheet } from '../components/common'

type Step = 'pick' | 'read' | 'confirm' | 'done'
const KINDS: [W.WorkoutKind, string][] = [
  ['run', 'วิ่ง'],
  ['walk', 'เดิน'],
  ['ride', 'ปั่นจักรยาน'],
  ['other', 'อื่นๆ'],
]
const ERR: Record<W.ClaimError, string> = {
  limit: `วันนี้รับรางวัลครบ ${T.FIT.perDay} ครั้งแล้ว พรุ่งนี้ค่อยมาใหม่นะ`,
  dup: 'การออกกำลังกายครั้งนี้เคยรับรางวัลไปแล้ว',
  short: `ต้องออกกำลังกายอย่างน้อย ${T.FIT.minMinutes} นาทีถึงจะได้รางวัล`,
}

/** Upload a Fitness / Strava summary screenshot → read it → confirm the numbers → random reward. */
export default function FitSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const g = useGame()!
  const [step, setStep] = useState<Step>('pick')
  const [pct, setPct] = useState(0)
  const [note, setNote] = useState('')
  const [hash, setHash] = useState('')
  const [min, setMin] = useState('')
  const [kcal, setKcal] = useState('')
  const [km, setKm] = useState('')
  const [kind, setKind] = useState<W.WorkoutKind>('run')
  const [reward, setReward] = useState<W.Reward | null>(null)
  const left = W.claimsLeft(g.trainer)

  useEffect(() => {
    if (!open) return
    setStep('pick')
    setNote('')
    setHash('')
    setMin('')
    setKcal('')
    setKm('')
    setKind('run')
    setReward(null)
  }, [open])

  const onFile = async (f: File) => {
    setStep('read')
    setPct(0)
    setNote('')
    try {
      const { readText, fileHash } = await import('../ocr')
      const [text, h] = await Promise.all([readText(f, setPct), fileHash(f)])
      const p = W.parseWorkout(text)
      setHash(h)
      setMin(p.min ? String(Math.round(p.min)) : '')
      setKcal(p.kcal ? String(p.kcal) : '')
      setKm(p.km ? String(p.km) : '')
      setKind(p.kind)
      setNote(p.min || p.kcal ? 'ตรวจตัวเลขให้ตรงกับในภาพ แก้ได้ถ้าอ่านผิด' : 'อ่านตัวเลขจากภาพนี้ไม่ออก กรอกเองได้เลย')
    } catch {
      setNote('อ่านภาพไม่สำเร็จ (ครั้งแรกต้องต่อเน็ตเพื่อโหลดตัวอ่านข้อความ) กรอกเองได้เลย')
    }
    setStep('confirm')
  }

  const w = W.complete({ min: Number(min), kcal: Number(kcal), km: Number(km), kind })
  const claim = () => {
    if (!w) return
    const res = A.claimWorkout(w, hash)
    if ('error' in res) return setNote(ERR[res.error])
    setReward(res.reward)
    setStep('done')
  }

  if (!open) return <Sheet open={false} title="" />

  if (step === 'done' && reward) {
    const tier = T.FIT.tiers[reward.tier]
    return (
      <Sheet open title="รางวัลจากการออกกำลังกาย" onClose={onClose}>
        <div className={'fittier t' + reward.tier}>
          <b>{tier.name}</b>
          <span>{reward.points} คะแนน</span>
        </div>
        <ul className="loot">
          <li>
            <span>EXP</span>
            <b>+{reward.exp}</b>
          </li>
          <li>
            <span>เหรียญ</span>
            <b>
              <Coin n={reward.coins} />
            </b>
          </li>
          <li>
            <span>ความสนิท</span>
            <b>+{reward.bond}</b>
          </li>
          <li>
            <span>ความอึด{reward.str ? ' · พลังหมัด' : ''}</span>
            <b>
              +{reward.sta}
              {reward.str ? ` · +${reward.str}` : ''}
            </b>
          </li>
          {reward.loot.map((l) => (
            <li key={l.id} className="drop">
              <span>{itemName(l.id)}</span>
              <b>×{l.n}</b>
            </li>
          ))}
          {reward.egg && (
            <li className="drop">
              <span>ไข่โปเกมอน</span>
              <b>×1</b>
            </li>
          )}
        </ul>
        <button className="btn red" onClick={onClose}>
          เยี่ยม!
        </button>
      </Sheet>
    )
  }

  if (step === 'read')
    return (
      <Sheet open title="กำลังอ่านภาพ" locked>
        <div className="big">{Math.round(pct * 100)}%</div>
        <p className="hint center">ภาพถูกอ่านในเครื่องนี้ ไม่ได้ส่งออกไปไหน ครั้งแรกจะใช้เวลาโหลดนานหน่อย</p>
      </Sheet>
    )

  if (step === 'confirm')
    return (
      <Sheet open title="ตรวจผลการออกกำลังกาย" onClose={onClose}>
        {note && <p className="hint">{note}</p>}
        <div className="fitgrid">
          <label className="field">
            เวลา (นาที)
            <input inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d]/g, ''))} />
          </label>
          <label className="field">
            แคลอรี่ (kcal)
            <input inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value.replace(/[^\d]/g, ''))} />
          </label>
          <label className="field">
            ระยะทาง (กม.)
            <input inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value.replace(/[^\d.]/g, ''))} />
          </label>
          <label className="field">
            ประเภท
            <select value={kind} onChange={(e) => setKind(e.target.value as W.WorkoutKind)}>
              {KINDS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        {w && (
          <p className="result">
            {W.workoutPoints(w)} คะแนน · ระดับ <b>{T.FIT.tiers[W.workoutTier(W.workoutPoints(w))].name}</b>
          </p>
        )}
        <button className="btn red" disabled={!w} onClick={claim}>
          รับรางวัลสุ่ม
        </button>
      </Sheet>
    )

  return (
    <Sheet open title="ส่งผลออกกำลังกายจริง" onClose={onClose}>
      <p className="hint">
        แคปหน้าจอสรุปการออกกำลังกายจากแอป Fitness หรือ Strava แล้วเลือกภาพนั้น คู่หูจะได้ EXP โบนัสและรางวัลสุ่มตามแคลอรี่และเวลา (วันละ {T.FIT.perDay} ครั้ง ·
        วันนี้เหลือ {left})
      </p>
      {note && <p className="hint">{note}</p>}
      <label className={'btn red filebtn' + (left ? '' : ' off')}>
        เลือกภาพแคปจอ
        <input
          type="file"
          accept="image/*"
          disabled={!left}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void onFile(f)
          }}
        />
      </label>
      <button className="btn ghost" disabled={!left} onClick={() => setStep('confirm')}>
        กรอกตัวเลขเอง
      </button>
    </Sheet>
  )
}
