// Small games: memory cards, guess the shadow, fishing. What they deal out and what they pay. Pure rules, no React.
import type { Trainer } from './types'
import * as T from './tuning'
import { DEX, depth, pick, sp, today } from './engine'

export type MiniReward = { coins: number; capped: boolean; exp: number; mind: number; bond: number; item?: string }

/** Coins the small games can still pay out today. */
export function miniLeft(t: Trainer, now = Date.now()) {
  return t.mini.d === today(now) ? Math.max(0, T.MINI.coinsPerDay - t.mini.coins) : T.MINI.coinsPerDay
}
const paid = (t: Trainer, want: number, now: number) => {
  const coins = Math.min(Math.max(0, Math.floor(want)), miniLeft(t, now))
  return { coins, capped: coins < Math.floor(want) }
}

const candy = (chance: number, rnd: () => number) => (rnd() < chance ? { item: 'rare-candy' } : {})

export function applyMini(t: Trainer, coins: number, now = Date.now()) {
  const d = today(now)
  if (t.mini.d !== d) t.mini = { ...t.mini, d, coins: 0 }
  t.mini.coins += coins
  t.coins += coins
}

function shuffle<A>(a: A[], rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/* ---------- memory cards ---------- */
/** A shuffled deck: `pairs` different species, each twice. */
export function memoryDeck(pairs = T.MEMORY.pairs, rnd = Math.random) {
  const ids = shuffle(DEX.map((s) => s.id), rnd).slice(0, pairs)
  return shuffle([...ids, ...ids], rnd)
}

/** Pays by the pairs found; clearing the board adds a bonus and coins for the time left. */
export function memoryReward(t: Trainer, pairs: number, secLeft: number, now = Date.now(), rnd = Math.random): MiniReward & { clear: boolean } {
  const M = T.MEMORY
  pairs = Math.max(0, Math.min(M.pairs, Math.floor(pairs)))
  const clear = pairs >= M.pairs
  const want = pairs * M.coinsPerPair + (clear ? M.clearCoins + Math.floor(Math.max(0, secLeft) / M.secPerCoin) : 0)
  return { ...paid(t, want, now), exp: pairs * M.expPerPair + (clear ? M.clearExp : 0), mind: pairs * M.mindPerPair, bond: pairs >= 2 ? M.bond : 0, clear, ...(clear ? candy(T.CANDY.memoryClear, rnd) : {}) }
}

/* ---------- guess the shadow ---------- */
/** One question: the species to guess and four names to choose from, of which it is one. */
export function shadowRound(not: number[] = [], rnd = Math.random) {
  const pool = DEX.filter((s) => !not.includes(s.id))
  const answer = pool[Math.floor(rnd() * pool.length)].id
  const others = shuffle(DEX.filter((s) => s.id !== answer).map((s) => s.id), rnd).slice(0, 3)
  return { sp: answer, options: shuffle([answer, ...others], rnd) }
}

export function shadowReward(t: Trainer, correct: number, now = Date.now()): MiniReward & { perfect: boolean; best: boolean } {
  const S = T.SHADOW
  correct = Math.max(0, Math.min(S.rounds, Math.floor(correct)))
  const perfect = correct >= S.rounds
  return {
    ...paid(t, correct * S.coins + (perfect ? S.perfectCoins : 0), now),
    exp: correct * S.exp,
    mind: correct * S.mind,
    bond: correct >= 3 ? S.bond : 0,
    perfect,
    best: correct > t.mini.best,
    ...(correct >= S.candyFrom ? { item: 'rare-candy' } : {}),
  }
}

/* ---------- tap game ---------- */
/** Pays by the partners tapped (bombs already taken off); a high-level partner brings home more coins. */
export function whackReward(t: Trainer, hits: number, lv = 0, now = Date.now(), rnd = Math.random, held?: string): MiniReward & { str: number } {
  const K = T.WHACK
  hits = Math.max(0, Math.floor(hits))
  return {
    ...paid(t, (hits / K.hitsPerCoin) * T.levelCoins(lv, held), now),
    exp: hits * K.exp,
    mind: 0,
    str: hits * K.str,
    bond: hits >= K.bondFrom ? K.bond : 0,
    ...(hits >= K.candyFrom ? candy(K.candyChance, rnd) : {}),
  }
}

/* ---------- fishing ---------- */
export type Catch = { kind: 'mon'; sp: number } | { kind: 'coins'; n: number } | { kind: 'item'; id: string }

/** Water partners that can be on the line: mostly first stages, the rare ones rarely. */
export function fishPool() {
  return DEX.filter((s) => s.types.includes('water') && !s.legend && !s.baby).map((s) => {
    const d = depth(s.id)
    return [s.id, ((s.capture + 10) / 265) * (d === 0 ? 1 : d === 1 ? 0.15 : 0.03)] as const
  })
}

/** What is on the line, decided at the bite. */
export function rollFish(rnd = Math.random): Catch {
  const F = T.FISH
  const r = rnd()
  if (r < F.monChance) return { kind: 'mon', sp: pick(fishPool(), rnd) }
  if (r < F.monChance + F.coinChance) return { kind: 'coins', n: F.coins[0] + Math.floor(rnd() * (F.coins[1] - F.coins[0] + 1)) }
  if (rnd() < T.CANDY.fish) return { kind: 'item', id: 'rare-candy' }
  return { kind: 'item', id: F.items[Math.floor(rnd() * F.items.length)] }
}

/** How hard the catch pulls: 1 is ordinary; a rare partner fights harder. */
export function fishFight(c: Catch) {
  if (c.kind !== 'mon') return c.kind === 'coins' ? 0.8 : 1
  return 1 + T.FISH.fightEase * (0.6 - (sp(c.sp).capture / 255) * 0.8 + depth(c.sp) * 0.15)
}

export function fishReward(t: Trainer, c: Catch | null, landed: boolean, now = Date.now()): MiniReward {
  const F = T.FISH
  if (!c || !landed) return { coins: 0, capped: false, exp: c ? F.missExp : 0, mind: 0, bond: 0 }
  return { ...(c.kind === 'coins' ? paid(t, c.n, now) : { coins: 0, capped: false }), exp: F.exp, mind: 0, bond: F.bond }
}
