import { useSyncExternalStore } from 'react'
import { get, set } from 'idb-keyval'
import type { Game } from './engine/types'
import { gain } from './engine/engine'

const KEY = 'pokemon-partner-v1'
let game: Game | null = null
let ver = 0
let loaded = false
const subs = new Set<() => void>()
let saveT: ReturnType<typeof setTimeout> | undefined

function emit() {
  ver++
  subs.forEach((f) => f())
}

async function persist() {
  if (!game) return
  const snap = JSON.parse(JSON.stringify(game))
  try {
    await set(KEY, snap)
  } catch {
    try {
      localStorage.setItem(KEY, JSON.stringify(snap))
    } catch {
      /* storage unavailable: keep playing in memory */
    }
  }
}

/** Fill fields added in later versions so old saves keep working. */
export function migrate(g: Game): Game {
  const t = g.trainer
  t.inv ??= {}
  t.seen ??= []
  t.eggs ??= []
  t.wild ??= []
  t.eggStreak ??= 0
  t.free ??= true
  t.sound ??= true
  t.fit ??= { d: '', n: 0, keys: [] }
  t.runner ??= { d: '', coins: 0, best: 0 }
  t.boss ??= { d: '', n: 0, wins: 0, rank: 0 }
  t.share ??= true
  t.mini ??= { d: '', coins: 0, best: 0 }
  for (const m of g.mons) {
    m.log ??= []
    m.act ??= null
    m.buff ??= 0
    m.nick ??= ''
    m.camp ??= null
    m.play ??= { d: '', strokes: 0, hugs: 0, balls: 0, wishes: 0 }
    m.wish ??= null
    m.wishNext ??= 0
    gain(m, {}) // the level curve got gentler: cash in EXP a save already holds
  }
  return g
}

export const store = {
  get: () => game,
  isLoaded: () => loaded,
  async load() {
    let g: Game | undefined
    try {
      g = await get(KEY)
    } catch {
      /* fall through */
    }
    if (!g) {
      try {
        const s = localStorage.getItem(KEY)
        if (s) g = JSON.parse(s)
      } catch {
        /* ignore */
      }
    }
    game = g ? migrate(g) : null
    loaded = true
    emit()
  },
  replace(g: Game | null) {
    game = g ? migrate(g) : null
    if (game) game.saved = Date.now()
    emit()
    if (game) void persist()
    else {
      void set(KEY, undefined).catch(() => {})
      try {
        localStorage.removeItem(KEY)
      } catch {
        /* ignore */
      }
    }
  },
  update(fn: (g: Game) => void) {
    if (!game) return
    fn(game)
    game.saved = Date.now()
    emit()
    clearTimeout(saveT)
    saveT = setTimeout(persist, 400)
  },
  flush: persist,
}

export function useGame() {
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => ver,
  )
  return game
}

/* ---- transient UI effects (speech, animation, particles) ---- */
export type UiEvent =
  | { type: 'say'; text: string }
  | { type: 'anim'; name: string; ms: number }
  | { type: 'fx'; glyph?: string; color?: string; n?: number }
  | { type: 'toast'; text: string }
const uiSubs = new Set<(e: UiEvent) => void>()
export const ui = {
  on(f: (e: UiEvent) => void) {
    uiSubs.add(f)
    return () => {
      uiSubs.delete(f)
    }
  },
  say: (text: string) => uiSubs.forEach((f) => f({ type: 'say', text })),
  anim: (name: string, ms = 1000) => uiSubs.forEach((f) => f({ type: 'anim', name, ms })),
  fx: (glyph?: string, color?: string, n = 3) => uiSubs.forEach((f) => f({ type: 'fx', glyph, color, n })),
  toast: (text: string) => uiSubs.forEach((f) => f({ type: 'toast', text })),
}
