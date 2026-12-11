import { describe, expect, it } from 'vitest'
import { canBlock, freshDefense, openSlot, placeTower, startWave, stepDefense, upgrade, type DWorld } from './Defense'
import * as DF from '../engine/defense'
import { newMon } from '../engine/engine'
import { cardMon } from '../engine/gacha'
import type { Mon } from '../engine/types'

import { DEFENSE } from '../engine/tuning'

/** The free cell off the road that covers the most of it. */
function bestCell(w: DWorld) {
  let best = -1
  let bs = -1
  for (let k = 0; k < DF.GRID.cols * DF.GRID.rows; k++) {
    if (w.route.includes(k) || !canBlock(w, k)) continue
    const [x, y] = DF.cellXY(k)
    const n = w.route.filter((r) => {
      const [rx, ry] = DF.cellXY(r)
      return (rx - x) ** 2 + (ry - y) ** 2 <= (DEFENSE.range * 0.9) ** 2
    }).length
    if (n > bs) [best, bs] = [k, n]
  }
  return best
}

/** Plays a whole run: fills pads with the strongest, then spends gold on slots and upgrades. */
function run(team: Mon[], cap = 150) {
  const w: DWorld = freshDefense()
  const spend = () => {
    for (let k = 0; k < 50; k++) {
      const free = team.filter((m) => !w.towers.some((t) => t.mon.id === m.id))
      if (w.towers.length < w.slots && free.length) {
        placeTower(w, bestCell(w), free[0])
        continue
      }
      const low = [...w.towers].sort((a, b) => a.lv - b.lv)[0]
      const slotFirst = free.length && DF.slotCost(w.slots) <= DF.upCost(low?.lv ?? 1) * 2
      if (slotFirst && openSlot(w)) continue
      if (low && upgrade(w, low)) continue
      break
    }
  }
  while (!w.over && w.wave <= cap) {
    spend()
    startWave(w)
    for (let i = 0; i < 30 * 600 && w.inWave && !w.over; i++) stepDefense(w, 1 / 30, () => {}, () => {})
  }
  return { waves: w.cleared, t: w.t }
}

describe('tower defense simulation', () => {
  it('gets further with a stronger team, and does not go on for ever', () => {
    const plain = [4, 7, 1, 25, 16, 19].map((id) => newMon(id, { lv: 20 }))
    const mid = [6, 9, 3, 26, 18, 65].map((id) => newMon(id, { lv: 50, str: 1000, sta: 1000 }))
    const ur = [6, 9, 3, 26, 18, 65].map((id) => cardMon(id, 'UR', true))
    const a = run(plain)
    const b = run(mid)
    const c = run(ur)
    console.log(`lv20: wave ${a.waves} (${Math.round(a.t / 60)} min) · lv50: wave ${b.waves} (${Math.round(b.t / 60)} min) · UR: wave ${c.waves} (${Math.round(c.t / 60)} min)`)
    expect(b.waves).toBeGreaterThan(a.waves)
    expect(c.waves).toBeGreaterThan(b.waves)
    expect(c.waves).toBeLessThan(150)
  }, 120000)
})
