import { describe, expect, it } from 'vitest'
import { newGame } from './engine'
import { FIT, RUNNER } from './tuning'
import { applyRunner, runnerLeft, runnerReward } from './runner'
import { applyClaim, canClaim, claimsLeft, complete, parseWorkout, rollReward, workoutPoints, workoutTier } from './workout'

// Real OCR output (tesseract.js, eng) of the three sample screenshots, noise included; place names removed.
const FITNESS = `222 ull 4G @58
< Tue, 1 Dec Mh
. Outdoor Run
x 18:58-19:41
Workout Details >
Workout Time Distance
0:42:12 3.76KM
Active Kilocalories Total Kilocalories
181KCAL 244KCcAL
Elevation Gain Avg. Cadence
am 109sPM
Avg. Pace
11"13"/KM
Splits >
Time Pace
1 10:27 10:27"
2 08:29 8'29"
3 10:34 10'34"
4 10:21 13:35"
(@) [%] 0
Summary Workout Sharing`

const FITNESS2 = `22:27 ull 4G @58
< Tue, 27 Oct M
a Outdoor Run
x 19:19-20:05
Workout Details >
Workout Time Distance
0:45:50 4.21kM
Active Kilocalories Total Kilocalories
230KCAL 299KCAL
Avg. Cadence Avg. Pace
110sPM 10'52"/KM
Avg. Heart Rate
1448PM
Splits >
Time Pace Heart Rate
1 08:17 SZ 1288PM
2 09:58 9'58" 1568PM
5 07:59 36'24" 132BPM
Summary Workout Sharing`

const STRAVA = `2228 ull 4G @5%
\\ Run IN eee
Distance Avg Pace
5.47 km 11:03 /km
Moving Time Elevation Gain

1:00:30 6m
Calories Avg Heart Rate
397 Cal 134 bpm
With someone who didn't record? ( Add Others )
1 gave kudos 1 comment
Get smarter insights for
faster progress.`

const NOON = new Date(2026, 0, 10, 12).getTime()
const seq = (...v: number[]) => {
  let i = 0
  return () => v[i++ % v.length]
}

describe('parseWorkout', () => {
  it('reads an Apple Fitness summary (active calories, not total)', () => {
    const p = parseWorkout(FITNESS)
    expect(p.min).toBeCloseTo(42.2, 1)
    expect(p.kcal).toBe(181)
    expect(p.km).toBe(3.76)
    expect(p.kind).toBe('run')
  })
  it('reads a second Fitness layout', () => {
    const p = parseWorkout(FITNESS2)
    expect(Math.round(p.min!)).toBe(46)
    expect(p.kcal).toBe(230)
    expect(p.km).toBe(4.21)
  })
  it('reads a Strava activity (pace is not mistaken for time or distance)', () => {
    const p = parseWorkout(STRAVA)
    expect(p.min).toBeCloseTo(60.5, 1)
    expect(p.kcal).toBe(397)
    expect(p.km).toBe(5.47)
    expect(p.kind).toBe('run')
  })
  it('reads a short Strava time without hours', () => {
    expect(parseWorkout('Moving Time Elevation Gain\n25:30 6 m\nCalories\n150 Cal').min).toBeCloseTo(25.5)
  })
  it('returns nothing usable for unrelated text', () => {
    const p = parseWorkout('hello world 12345')
    expect(p.min).toBeUndefined()
    expect(p.kcal).toBeUndefined()
    expect(complete(p)).toBeNull()
  })
})

describe('scoring', () => {
  it('ranks a harder workout higher', () => {
    const easy = complete(parseWorkout(FITNESS))!
    const hard = complete(parseWorkout(STRAVA))!
    expect(workoutPoints(hard)).toBeGreaterThan(workoutPoints(easy))
    expect(workoutTier(workoutPoints(easy))).toBe(1)
    expect(workoutTier(workoutPoints(hard))).toBe(3)
  })
  it('estimates the missing value', () => {
    expect(complete({ min: 30 })!.kcal).toBe(30 * FIT.kcalPerMinGuess)
    expect(complete({ kcal: 300 })!.min).toBe(300 / FIT.kcalPerMinGuess)
  })
  it('gives more rolls and only known items at higher tiers', () => {
    const lo = rollReward({ min: 10, kcal: 40, km: 0, kind: 'walk' }, seq(0.5))
    const hi = rollReward({ min: 60, kcal: 400, km: 5, kind: 'run' }, seq(0.5))
    expect(hi.exp).toBeGreaterThan(lo.exp)
    expect(hi.coins).toBeGreaterThan(lo.coins)
    expect(lo.egg).toBe(false)
    expect(rollReward({ min: 60, kcal: 400, km: 5, kind: 'run' }, seq(0.01)).egg).toBe(true)
  })
})

describe('claims', () => {
  it('limits claims per day and blocks the same workout twice', () => {
    const g = newGame('t', 25, NOON)
    const w = complete(parseWorkout(FITNESS))!
    expect(canClaim(g.trainer, w, 'h:1', NOON)).toBeNull()
    const coins = g.trainer.coins
    const r = rollReward(w, seq(0.5))
    applyClaim(g, w, 'h:1', r, NOON, seq(0.5))
    expect(g.trainer.coins).toBe(coins + r.coins)
    expect(claimsLeft(g.trainer, NOON)).toBe(FIT.perDay - 1)
    expect(canClaim(g.trainer, w, 'h:2', NOON)).toBe('dup')
    expect(canClaim(g.trainer, { ...w, kcal: 999 }, 'h:1', NOON)).toBe('dup')
    const w2 = complete(parseWorkout(STRAVA))!
    for (let i = 1; i < FIT.perDay; i++) applyClaim(g, { ...w2, min: w2.min + i }, '', rollReward(w2, seq(0.5)), NOON, seq(0.5))
    expect(canClaim(g.trainer, w2, 'h:3', NOON)).toBe('limit')
    expect(canClaim(g.trainer, w2, 'h:3', NOON + 864e5)).toBeNull()
  })
  it('refuses very short workouts', () => {
    const g = newGame('t', 25, NOON)
    expect(canClaim(g.trainer, { min: 2, kcal: 20, km: 0, kind: 'walk' }, '', NOON)).toBe('short')
  })
})

describe('coin-run minigame', () => {
  it('pays collected coins up to the daily cap and tracks the best distance', () => {
    const g = newGame('t', 25, NOON)
    const paid = Math.floor(121 / RUNNER.collectPerCoin) * RUNNER.coinValue
    const r1 = runnerReward(g.trainer, 121, 200, NOON)
    expect(r1).toMatchObject({ collected: 121, coins: paid, capped: false, exp: 24, sta: 6, bond: RUNNER.bond, best: true })
    applyRunner(g.trainer, r1, 200, NOON)
    expect(g.trainer.coins).toBe(300 + paid)
    expect(runnerLeft(g.trainer, NOON)).toBe(RUNNER.coinsPerDay - paid)
    const r2 = runnerReward(g.trainer, 50000, 5000, NOON)
    expect(r2.coins).toBe(RUNNER.coinsPerDay - paid)
    expect(r2.capped).toBe(true)
    expect(r2.exp).toBe(RUNNER.expMax)
    expect(r2.sta).toBe(RUNNER.staMax)
    applyRunner(g.trainer, r2, 5000, NOON)
    expect(g.trainer.runner.best).toBe(5000)
    expect(runnerReward(g.trainer, 30, 100, NOON)).toMatchObject({ coins: 0, capped: true, best: false })
    expect(runnerLeft(g.trainer, NOON + 864e5)).toBe(RUNNER.coinsPerDay)
  })
  it('gives no bond for a run that ends at once', () => {
    const g = newGame('t', 25, NOON)
    expect(runnerReward(g.trainer, 0, 5, NOON).bond).toBe(0)
  })
})