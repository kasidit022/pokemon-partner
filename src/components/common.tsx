import { lang, setLang } from '../i18n'
import { useEffect, useState, type ReactNode } from 'react'
import { animUrl, isBlack, stillUrl, thumbUrl } from '../media'
import { BOND_TIERS } from '../engine/tuning'
import { tierIndex } from '../engine/engine'
import { TYPE_COLOR, TYPE_TH } from '../engine/lines'

export function Sheet(props: { open: boolean; title: string; onClose?: () => void; locked?: boolean; children?: ReactNode }) {
  const { open, title, onClose, locked, children } = props
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !locked && onClose?.()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, locked, onClose])
  return (
    <>
      <div className={'veil' + (open ? ' on' : '')} onClick={() => !locked && onClose?.()} />
      <section className={'sheet' + (open ? ' on' : '')} role="dialog" aria-modal="true" aria-hidden={!open}>
        {open && (
          <>
            <h3>
              <span>{title}</span>
              {!locked && onClose && (
                <button className="x" onClick={onClose} aria-label="ปิด">
                  ×
                </button>
              )}
            </h3>
            {children}
          </>
        )}
      </section>
    </>
  )
}

/** Animated Gen 5 sprite, falling back to the static image. */
/** UR and legendary cards glow in special colours wherever they are drawn. */
const aura = (rar?: string) => (rar === 'UR' ? 'ur ' : rar === 'LEG' ? 'leg ' : '')

export function Sprite({ id, shiny, rar, className, style }: { id: number; shiny?: boolean; rar?: string; className?: string; style?: React.CSSProperties }) {
  const [src, setSrc] = useState(animUrl(id, shiny))
  useEffect(() => setSrc(animUrl(id, shiny)), [id, shiny])
  return (
    <img
      className={'px ' + (isBlack(id) ? 'blk ' : '') + aura(rar) + (className ?? '')}
      style={style}
      src={src}
      alt=""
      draggable={false}
      onError={() => src !== stillUrl(id, shiny) && setSrc(stillUrl(id, shiny))}
    />
  )
}

export function Thumb({ id, shiny, dark, rar }: { id: number; shiny?: boolean; dark?: boolean; rar?: string }) {
  const [src, setSrc] = useState(shiny ? stillUrl(id, true) : thumbUrl(id))
  useEffect(() => setSrc(shiny ? stillUrl(id, true) : thumbUrl(id)), [id, shiny])
  return (
    <img
      className={'px thumb ' + aura(rar) + (dark ? ' unknown' : isBlack(id) ? ' blk' : '')}
      src={src}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => src !== stillUrl(id) && setSrc(stillUrl(id))}
    />
  )
}

export function Bar({ value, color, max = 100 }: { value: number; color: string; max?: number }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className="bar">
      <i style={{ width: pct + '%', background: color }} />
    </div>
  )
}

export function Hearts({ bond }: { bond: number }) {
  const t = tierIndex(bond)
  return (
    <span className="hearts" aria-label={BOND_TIERS[t][1]}>
      {BOND_TIERS.slice(1).map((_, i) => (
        <svg key={i} viewBox="0 0 24 24">
          <path
            d="M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z"
            fill={i < t ? '#ff5a7a' : 'none'}
            stroke="#ff5a7a"
            strokeWidth="2"
          />
        </svg>
      ))}
    </span>
  )
}

export function TypeChip({ t }: { t: string }) {
  return (
    <span className="chip" style={{ background: TYPE_COLOR[t] ?? '#888' }}>
      {TYPE_TH[t] ?? t}
    </span>
  )
}

export function Coin({ n }: { n: number }) {
  return (
    <span className="coin">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#ffc93c" stroke="#d99a00" strokeWidth="2" />
        <path d="M12 7v10M9 9.5h4.5a1.75 1.75 0 0 1 0 3.5h-3a1.75 1.75 0 0 0 0 3.5H15" stroke="#9a6a00" strokeWidth="1.6" fill="none" />
      </svg>
      {n.toLocaleString()}
    </span>
  )
}

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
}

export function useNow(intervalMs: number, on = true) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs, on])
  return now
}

/** TH / EN switch. The labels are not Thai, so they stay as they are in both languages. */
export function LangSwitch() {
  return (
    <span className="langsw" role="group" aria-label="Language">
      {(['th', 'en'] as const).map((l) => (
        <button key={l} className={lang === l ? 'on' : ''} aria-pressed={lang === l} onClick={() => setLang(l)}>
          {l === 'th' ? 'TH' : 'EN'}
        </button>
      ))}
    </span>
  )
}
