// Coin-run minigame: what a finished run pays. Pure rules, no React.
import type { Trainer } from './types'
import * as T from './tuning'
import { today } from './engine'

export type RunReward = { collected: number; coins: number; capped: boolean; exp: number; sta: number; bond: number; best: boolean }

/** Coins the minigame can still pay out today. */
export function runnerLeft(t: Trainer, now = Date.now()) {
  return t.runner.d === today(now) ? Math.max(0, T.RUNNER.coinsPerDay - t.runner.coins) : T.RUNNER.coinsPerDay
}

export function runnerReward(t: Trainer, collected: number, meters: number, now = Date.now()): RunReward {
  const R = T.RUNNER
  collected = Math.max(0, Math.floor(collected))
  const want = Math.floor(collected / R.collectPerCoin) * R.coinValue
  const coins = Math.min(want, runnerLeft(t, now))
  return {
    collected,
    coins,
    capped: coins < want,
    exp: Math.min(R.expMax, Math.round(meters * R.expPerMeter)),
    sta: Math.min(R.staMax, Math.round(meters * R.staPerMeter)),
    bond: meters >= R.minMeters ? R.bond : 0,
    best: meters > t.runner.best,
  }
}

export function applyRunner(t: Trainer, r: RunReward, meters: number, now = Date.now()) {
  const d = today(now)
  if (t.runner.d !== d) t.runner = { ...t.runner, d, coins: 0 }
  t.runner.coins += r.coins
  t.runner.best = Math.max(t.runner.best, Math.floor(meters))
  t.coins += r.coins
}
