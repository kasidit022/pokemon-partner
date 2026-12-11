import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import * as E from '../engine/engine'
import { beep } from '../media'
import { Sprite } from '../components/common'

// The pen on the trainer page: the whole party wanders about and meets each other. Looks only, no rules.
type Actor = {
  id: string
  x: number // % of the pen's width
  y: number // % of the pen's height (feet)
  flip: boolean
  ms: number
  anim: string
  emote: string
  label: boolean
  busy: number // time until which it is walking or in the middle of something
}

const MEETINGS: [string, string, string][] = [
  // [animation, emote of the one who came over, emote of the other]
  ['hop', '♪', '♪'],
  ['purr', '♥', '♥'],
  ['giggle', '!', '?'],
  ['punch', '✦', '!'],
  ['eat', '…', '♪'],
]
const rand = (a: number, b: number) => a + Math.random() * (b - a)

export default function Farm() {
  const g = useGame()!
  const home = (gg: typeof g) => E.partyOf(gg).filter((m) => !m.camp) // those at the boxing camp are away
  const party = home(g)
  const key = party.map((m) => m.id + m.sp).join()
  const actors = useRef<Actor[]>([])
  const [, redraw] = useState(0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  // keep one actor for each party member
  useEffect(() => {
    const old = new Map(actors.current.map((a) => [a.id, a]))
    actors.current = home(g).map(
      (m, i, all) => old.get(m.id) ?? { id: m.id, x: ((i + 0.5) / all.length) * 80 + 10, y: rand(50, 92), flip: false, ms: 0, anim: '', emote: '', label: false, busy: 0 },
    )
    redraw((n) => n + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms))
    const show = () => redraw((n) => n + 1)
    const walk = (a: Actor, x: number, y: number) => {
      const d = Math.hypot(x - a.x, (y - a.y) * 0.6)
      if (d < 1) return 0
      a.ms = 500 + d * 55
      a.flip = x > a.x
      a.x = x
      a.y = y
      a.anim = 'run'
      a.busy = Date.now() + a.ms
      later(() => {
        if (a.anim === 'run') a.anim = ''
        show()
      }, a.ms)
      return a.ms
    }
    const react = (a: Actor, anim: string, emote: string, ms = 2200) => {
      a.anim = anim
      a.emote = emote
      a.busy = Date.now() + ms
      later(() => {
        a.anim = ''
        a.emote = ''
        show()
      }, ms)
    }
    const tick = setInterval(() => {
      const now = Date.now()
      const game = E.partyOf(g)
      const asleep = (a: Actor) => !!game.find((m) => m.id === a.id)?.sleeping
      const idle = actors.current.filter((a) => a.busy < now && !asleep(a))
      if (idle.length >= 2 && Math.random() < 0.3) {
        // one walks over to another, then they do something together
        const a = idle.splice(Math.floor(Math.random() * idle.length), 1)[0]
        const b = idle.splice(Math.floor(Math.random() * idle.length), 1)[0]
        const side = a.x < b.x ? -1 : 1
        const ms = walk(a, Math.max(6, Math.min(94, b.x + side * 13)), b.y)
        b.busy = now + ms + 2300
        const [anim, ea, eb] = MEETINGS[Math.floor(Math.random() * MEETINGS.length)]
        later(() => {
          a.flip = side < 0
          b.flip = side > 0
          react(a, anim, ea)
          react(b, anim === 'punch' ? 'giggle' : anim, eb)
          show()
        }, ms + 60)
      }
      for (const a of idle) if (Math.random() < 0.3) walk(a, rand(8, 92), rand(46, 96))
      show()
    }, 1100)
    return () => {
      clearInterval(tick)
      timers.current.forEach(clearTimeout)
      timers.current = []
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const tap = (a: Actor) => {
    a.label = true
    a.emote = '♥'
    if (a.busy < Date.now()) a.anim = 'hop'
    beep(880, 0.06, 'sine', 0.04)
    redraw((n) => n + 1)
    timers.current.push(
      setTimeout(() => {
        a.label = false
        a.emote = ''
        if (a.anim === 'hop') a.anim = ''
        redraw((n) => n + 1)
      }, 1800),
    )
  }

  return (
    <section className="farm" aria-label="คอกโปเกมอน">
      <div className="farmsky" />
      <div className="farmfence" />
      <div className="farmtree t1" />
      <div className="farmtree t2" />
      <div className="farmpond" />
      {actors.current.map((a) => {
        const m = party.find((p) => p.id === a.id)
        if (!m) return null
        return (
          <button
            key={a.id}
            className={'farmmon' + (a.flip ? ' flip' : '')}
            style={{ left: a.x + '%', top: a.y + '%', zIndex: Math.round(a.y), transitionDuration: a.ms + 'ms' }}
            onClick={() => tap(a)}
            aria-label={E.displayName(m)}
          >
            <span className="farmshadow" />
            <span className={'pet ' + (m.sleeping ? 'sleep' : a.anim || 'idle')}>
              <Sprite id={m.sp} shiny={m.shiny} rar={m.rar} />
            </span>
            {(a.emote || m.sleeping) && <span className="farmemote">{m.sleeping ? 'z' : a.emote}</span>}
            {a.label && (
              <span className="farmlabel">
                {E.displayName(m)} Lv.{m.lv}
              </span>
            )}
          </button>
        )
      })}
      {party.length < 2 && <div className="farmnote">มีแค่ตัวเดียว เลยยังเหงาอยู่ หาเพื่อนมาเพิ่มในปาร์ตี้สิ</div>}
    </section>
  )
}
