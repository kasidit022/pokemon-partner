// Real-workout bonus: read a workout summary (Apple Fitness / Strava screenshot text),
// score it from calories and time, and roll random rewards. Pure rules, no React.
import type { Game, Trainer } from './types'
import * as T from './tuning'
import { eggSpecies, pick, rollShiny, today } from './engine'

export type WorkoutKind = 'run' | 'walk' | 'ride' | 'other'
export type Workout = { min: number; kcal: number; km: number; kind: WorkoutKind }
export type Parsed = { min?: number; kcal?: number; km?: number; kind: WorkoutKind }

const num = (s: string) => Number(s.replace(/,/g, '').replace(/[oO]/g, '0').replace(/[lI|]/g, '1'))

/** Pulls time, calories and distance out of the OCR text of a workout summary screen. */
export function parseWorkout(raw: string): Parsed {
  const text = raw.replace(/\r/g, '').replace(/[’‘`´]/g, "'").replace(/[”“]/g, '"')
  const out: Parsed = { kind: 'other' }

  // Duration: the first clock value after the time label ("Workout Time", "Moving Time", ...).
  const label = text.search(/(workout|moving|elapsed|total)\s*time|duration/i)
  const after = label >= 0 ? text.slice(label) : ''
  const hms = /(\d{1,2})\s*[:;.]\s*(\d{2})\s*[:;.]\s*(\d{2})(?!\d)/
  const ms = /(?:^|[^\d:])(\d{1,3}):(\d{2})(?![\d:'"]|\s*\/)/
  const a = after.match(hms) ?? (label >= 0 ? null : text.match(hms))
  if (a) out.min = (+a[1] * 3600 + +a[2] * 60 + +a[3]) / 60
  else {
    const b = after.match(ms)
    if (b) out.min = (+b[1] * 60 + +b[2]) / 60
  }

  // Calories: Fitness lists Active first, then Total; Strava has a single value. Use the first.
  const kc = text.match(/(\d[\d,oOlI|]{0,5})\s*(?:k\s*cal|cal)(?![a-z])/i)
  if (kc) out.kcal = num(kc[1])

  // Distance: "3.76KM" / "5.47 km" (pace values like 11'13''/KM never have a decimal right before km).
  const km = text.match(/(\d{1,3})[.,](\d{1,2})\s*km(?![a-z])/i)
  if (km) out.km = Number(`${km[1]}.${km[2]}`)

  if (/\b(run|running|jog)/i.test(text)) out.kind = 'run'
  else if (/\b(walk|hike|hiking)/i.test(text)) out.kind = 'walk'
  else if (/\b(ride|cycl|bike)/i.test(text)) out.kind = 'ride'

  if (out.min !== undefined && !(out.min > 0 && out.min <= T.FIT.maxMinutes)) delete out.min
  if (out.kcal !== undefined && !(out.kcal > 0 && out.kcal <= T.FIT.maxKcal)) delete out.kcal
  return out
}

/** Fills the missing half from the other one so a partial read can still be scored. */
export function complete(p: { min?: number; kcal?: number; km?: number; kind?: WorkoutKind }): Workout | null {
  let { min, kcal } = p
  if (!(min! > 0) && !(kcal! > 0)) return null
  if (!(min! > 0)) min = kcal! / T.FIT.kcalPerMinGuess
  if (!(kcal! > 0)) kcal = min! * T.FIT.kcalPerMinGuess
  return {
    min: Math.min(T.FIT.maxMinutes, Math.round(min!)),
    kcal: Math.min(T.FIT.maxKcal, Math.round(kcal!)),
    km: p.km && p.km > 0 ? p.km : 0,
    kind: p.kind ?? 'other',
  }
}

export const workoutPoints = (w: Workout) => Math.round(w.kcal * T.FIT.pointsPerKcal + w.min * T.FIT.pointsPerMin)

export function workoutTier(points: number) {
  let i = 0
  T.FIT.tiers.forEach((t, k) => {
    if (points >= t.from) i = k
  })
  return i
}

/** Two screenshots of the same workout give the same key, so it can only be claimed once. */
// (Distance is left out: it is the value OCR misses most often, and it would change the key.)
export const workoutKey = (w: Workout) => `${w.min}|${w.kcal}`

export type Loot = { id: string; n: number }
export type Reward = {
  points: number
  tier: number
  exp: number
  coins: number
  bond: number
  sta: number
  str: number
  loot: Loot[]
  egg: boolean
}

const STONES = ['fire-stone', 'water-stone', 'thunder-stone', 'leaf-stone', 'moon-stone', 'sun-stone']

export function rollReward(w: Workout, rnd = Math.random): Reward {
  const points = workoutPoints(w)
  const tier = workoutTier(points)
  const F = T.FIT
  const t = F.tiers[tier]
  const moving = w.kind === 'run' || w.kind === 'walk' || w.kind === 'ride'
  const r: Reward = {
    points,
    tier,
    exp: Math.round(points * F.expPerPoint * (0.9 + rnd() * 0.3)),
    coins: Math.round(points * F.coinsPerPoint * (0.8 + rnd() * 0.5)),
    bond: Math.min(F.bondMax, Math.round(w.min * F.bondPerMin)),
    sta: Math.round(w.min * (moving ? F.staPerMin : F.staPerMin / 2)),
    str: Math.round(w.min * (w.kind === 'run' ? F.strPerMinRun : moving ? 0 : F.strPerMinOther)),
    loot: [],
    egg: rnd() < t.egg,
  }
  const add = (id: string, n = 1) => {
    const have = r.loot.find((l) => l.id === id)
    if (have) have.n += n
    else r.loot.push({ id, n })
  }
  for (let i = 0; i < t.rolls; i++) {
    const names = Object.keys(t.table)
    const name = names[pick(names.map((k, idx) => [idx, t.table[k]] as const), rnd)]
    if (name === 'stone') add(STONES[Math.floor(rnd() * STONES.length)])
    else if (name === 'coins') r.coins += F.jackpot
    else add(name, name === 'pokeball' || name === 'sweet' ? 2 : 1)
  }
  return r
}

export type FitState = Trainer['fit']

export function claimsLeft(t: Trainer, now = Date.now()) {
  return t.fit.d === today(now) ? Math.max(0, T.FIT.perDay - t.fit.n) : T.FIT.perDay
}

export type ClaimError = 'limit' | 'dup' | 'short'

export function canClaim(t: Trainer, w: Workout, hash: string, now = Date.now()): ClaimError | null {
  if (claimsLeft(t, now) <= 0) return 'limit'
  if (w.min < T.FIT.minMinutes) return 'short'
  if (t.fit.keys.includes(workoutKey(w)) || (hash && t.fit.keys.includes(hash))) return 'dup'
  return null
}

/** Records the claim and hands out everything except partner EXP/bond/stats (the caller applies those). */
export function applyClaim(g: Game, w: Workout, hash: string, r: Reward, now = Date.now(), rnd = Math.random) {
  const t = g.trainer
  const d = today(now)
  if (t.fit.d !== d) t.fit = { ...t.fit, d, n: 0 }
  t.fit.n++
  t.fit.keys.unshift(workoutKey(w))
  if (hash) t.fit.keys.unshift(hash)
  if (t.fit.keys.length > T.FIT.remember) t.fit.keys.length = T.FIT.remember
  t.coins += r.coins
  for (const l of r.loot) t.inv[l.id] = (t.inv[l.id] ?? 0) + l.n
  if (r.egg) t.eggs.push({ sp: eggSpecies(rnd), need: T.EGG_MINUTES, got: 0, shiny: rollShiny(rnd) })
}
