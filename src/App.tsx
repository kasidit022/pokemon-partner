import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { store, ui, useGame } from './store'
import * as E from './engine/engine'
import { line } from './engine/lines'
import Home from './screens/Home'
import Party from './screens/Party'
import Dex from './screens/Dex'
import Shop from './screens/Shop'
import Me from './screens/Me'
import Town from './screens/Town'
import { townTick } from './actions'
import Onboarding from './screens/Onboarding'
import { Away, Evolve, Hatch, Wild } from './screens/Overlays'

type Tab = 'home' | 'party' | 'town' | 'dex' | 'shop' | 'me'
const TABS: [Tab, string, JSX.Element][] = [
  ['home', 'หน้าหลัก', <path key="h" d="M4 11l8-7 8 7v9h-5v-6h-6v6H4z" />],
  ['party', 'ปาร์ตี้', <><circle key="a" cx="12" cy="12" r="8" fill="none" strokeWidth="2.2" /><path key="b" d="M4 12h16" fill="none" strokeWidth="2.2" /><circle key="c" cx="12" cy="12" r="2.6" /></>],
  ['town', 'เมือง', <><path key="a" d="M3 21V10l5-4 5 4v11z" /><path key="b" d="M13 21v-8l4-3 4 3v8z" /></>],
  ['dex', 'โปเกเด็กซ์', <><rect key="a" x="5" y="3" width="14" height="18" rx="3" /><circle key="b" cx="12" cy="9" r="3" fill="var(--card)" /></>],
  ['shop', 'ร้านค้า', <path key="s" d="M4 9l2-5h12l2 5v2a3 3 0 0 1-5 1 3 3 0 0 1-6 0 3 3 0 0 1-5-1zM6 13v8h12v-8" />],
  ['me', 'เทรนเนอร์', <><circle key="a" cx="12" cy="8" r="4" /><path key="b" d="M4 21c1-5 15-5 16 0z" /></>],
]

/** Short notes on top of every screen, such as free card packs. */
function Toasts() {
  const [list, setList] = useState<{ id: number; text: string }[]>([])
  useEffect(
    () =>
      ui.on((e) => {
        if (e.type !== 'toast') return
        const id = Math.random()
        setList((l) => [...l.slice(-2), { id, text: e.text }])
        setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3500)
      }),
    [],
  )
  return (
    <div className="toasts" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="toast">
          {t.text}
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const g = useGame()
  const [tab, setTab] = useState<Tab>('home')
  const [evolveId, setEvolveId] = useState<string | null>(null)
  const [away, setAway] = useState(0)
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()

  // first load: apply the time that passed, greet, ask for persistent storage
  useEffect(() => {
    void store.load().then(() => {
      const gg = store.get()
      if (!gg) return
      const a = E.activeMon(gg)
      const hours = (Date.now() - a.last) / 36e5
      store.update((x) => E.tickAll(x))
      if (hours >= 3) setAway(hours)
      setTimeout(() => ui.say(line(hours > 8 ? 'miss' : 'hello', a.bond)), 600)
    })
    void navigator.storage?.persist?.()
  }, [])

  // keep the world ticking
  useEffect(() => {
    const tick = () => {
      store.update((x) => E.tickAll(x))
      townTick()
    }
    const t = setInterval(tick, 30000)
    const vis = () => {
      if (document.hidden) void store.flush()
      else tick()
    }
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('pagehide', () => void store.flush())
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [])

  // home-screen badge: how many party Pokémon are hungry
  useEffect(() => {
    if (!g) return
    const n = E.partyOf(g).filter((m) => m.hunger < 25).length
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
    try {
      if (n) void nav.setAppBadge?.(n)?.catch(() => {})
      else void nav.clearAppBadge?.()?.catch(() => {})
    } catch {
      /* unsupported */
    }
  }, [g, g?.saved])

  if (!store.isLoaded()) return <div className="loading">กำลังโหลด...</div>
  if (!g) return <Onboarding />

  return (
    <div className="app">
      <main>
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
          <filter id="blk" colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values="1.098 -1.365 1.267 0 -0.05  -0.003 0.041 0.962 0 -0.05  0.003 0.077 0.945 0 -0.04  0 0 0 1 0" />
          </filter>
        </svg>
        {tab === 'home' && <Home onEvolve={() => setEvolveId(g.trainer.active)} onEvolveMon={setEvolveId} />}
        {tab === 'party' && <Party onEvolve={setEvolveId} goHome={() => setTab('home')} />}
        {tab === 'town' && <Town />}
        {tab === 'dex' && <Dex />}
        {tab === 'shop' && <Shop onEvolve={setEvolveId} />}
        {tab === 'me' && <Me />}
      </main>
      <nav className="tabs">
        {TABS.map(([k, l, icon]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)} aria-current={tab === k}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {icon}
            </svg>
            <span>{l}</span>
          </button>
        ))}
      </nav>
      {away > 0 && <Away hours={away} onClose={() => setAway(0)} />}
      <Evolve monId={evolveId} onDone={() => setEvolveId(null)} />
      {g.trainer.wild.length ? <Wild /> : <Hatch />}
      <Toasts />
      {needRefresh && (
        <button className="update" onClick={() => updateServiceWorker(true)}>
          มีเวอร์ชันใหม่ — แตะเพื่ออัปเดต
        </button>
      )}
    </div>
  )
}
