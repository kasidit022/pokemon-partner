import { describe, expect, it } from 'vitest'
import { build, canBuild, freshEvo, grow, growCost, startEvoWave, stepEvo, type EWorld } from './EvoTD'
import { flowField, SPAWN } from '../engine/evotd'
import { EVOTD } from '../engine/tuning'

// A snake maze: three rows of towers with the gap at alternating ends; damage towers every other cell, walls between.
const KEYS = ['fire', 'electric', 'water', 'psychic', 'grass', 'ghost', 'dragon', 'rock']
function plan() {
  const out: { c: number; r: number; key: string }[] = []
  let k = 0
  for (const [r, gap] of [
    [4, 11],
    [8, 0],
    [12, 11],
  ] as const)
    for (let c = 0; c < EVOTD.cols; c++) if (c !== gap) out.push({ c, r, key: c % 2 ? KEYS[k++ % KEYS.length] : 'wall' })
  return out
}
function run(cap = 120, bonus = 1) {
  const w: EWorld = freshEvo(Object.fromEntries(KEYS.map((k) => [k, bonus])))
  const todo = plan()
  while (!w.over && w.wave <= cap) {
    for (let n = 0; n < 60; n++) {
      const p = todo[0]
      if (p && canBuild(w, p.c, p.r)) {
        if (!build(w, p.c, p.r, p.key)) break
        todo.shift()
        continue
      } else if (p) {
        todo.shift()
        continue
      }
      const t = w.towers.filter((t) => t.st.eff !== 'wall').sort((a, b) => growCost(a) - growCost(b))[0]
      if (!t || !grow(w, t)) break
    }
    startEvoWave(w)
    for (let i = 0; i < 30 * 900 && w.inWave && !w.over; i++) stepEvo(w, 1 / 30, () => {}, () => {})
  }
  return w
}

describe('evo TD', () => {
  it('never lets a tower close the way', () => {
    const w = freshEvo()
    for (let c = 0; c < EVOTD.cols - 1; c++) build(w, c, 5, 'wall')
    w.gold = 1000
    expect(canBuild(w, EVOTD.cols - 1, 5)).toBe(false)
    expect(flowField((c, r) => w.towers.some((t) => t.c === c && t.r === r))[SPAWN.r * EVOTD.cols + SPAWN.c]).toBeLessThan(Infinity)
  })
  it('plays a long endless run, further with collection bonuses', () => {
    const a = run()
    const b = run(150, 1.4)
    console.log(`plain: wave ${a.cleared} (${Math.round(a.t / 60)} min, ${a.towers.length} towers) · UR bonus: wave ${b.cleared} (${Math.round(b.t / 60)} min)`)
    expect(a.cleared).toBeGreaterThan(15)
    expect(b.cleared).toBeGreaterThanOrEqual(a.cleared)
  }, 120000)
})
