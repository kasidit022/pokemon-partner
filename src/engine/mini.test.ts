import { describe, expect, it } from 'vitest'
import { newGame, sp } from './engine'
import { FISH, MEMORY, MINI, SHADOW, WHACK } from './tuning'
import { applyMini, fishFight, fishPool, fishReward, memoryDeck, memoryReward, miniLeft, rollFish, shadowReward, shadowRound, whackReward } from './mini'

const NOON = new Date(2026, 11, 8, 12).getTime()

describe('memory cards', () => {
  it('deals every species exactly twice', () => {
    const deck = memoryDeck()
    expect(deck.length).toBe(MEMORY.pairs * 2)
    const n = new Map<number, number>()
    for (const id of deck) n.set(id, (n.get(id) ?? 0) + 1)
    expect(n.size).toBe(MEMORY.pairs)
    expect([...n.values()].every((v) => v === 2)).toBe(true)
  })

  it('pays by the pairs, with a bonus for clearing the board fast', () => {
    const t = newGame('t', 25, NOON).trainer
    const half = memoryReward(t, 4, 0, NOON)
    expect(half).toMatchObject({ clear: false, coins: 4 * MEMORY.coinsPerPair, mind: 4 * MEMORY.mindPerPair, exp: 4 * MEMORY.expPerPair })
    const all = memoryReward(t, MEMORY.pairs, 30, NOON)
    expect(all.clear).toBe(true)
    expect(all.coins).toBe(MEMORY.pairs * MEMORY.coinsPerPair + MEMORY.clearCoins + Math.floor(30 / MEMORY.secPerCoin))
    expect(memoryReward(t, 0, 0, NOON)).toMatchObject({ coins: 0, exp: 0, bond: 0 })
  })
})

describe('guess the shadow', () => {
  it('offers four different names, one of them right', () => {
    for (let i = 0; i < 50; i++) {
      const q = shadowRound([1, 2, 3])
      expect(new Set(q.options).size).toBe(4)
      expect(q.options).toContain(q.sp)
      expect([1, 2, 3]).not.toContain(q.sp)
    }
  })

  it('pays for each right answer, more for a perfect round', () => {
    const t = newGame('t', 25, NOON).trainer
    expect(shadowReward(t, 5, NOON)).toMatchObject({ coins: 5 * SHADOW.coins, mind: 5 * SHADOW.mind, perfect: false, best: true })
    expect(shadowReward(t, SHADOW.rounds, NOON)).toMatchObject({ coins: SHADOW.rounds * SHADOW.coins + SHADOW.perfectCoins, perfect: true })
  })
})

describe('fishing', () => {
  it('has only water partners on the line, never a legendary', () => {
    const pool = fishPool()
    expect(pool.length).toBeGreaterThan(10)
    for (const [id] of pool) {
      expect(sp(id).types).toContain('water')
      expect(sp(id).legend).toBe(false)
    }
    expect(rollFish(() => 0).kind).toBe('mon')
    expect(rollFish(() => FISH.monChance + 0.01).kind).toBe('coins')
    expect(rollFish(() => 0.99).kind).toBe('item')
  })

  it('a rare catch fights harder than a common one', () => {
    expect(fishFight({ kind: 'mon', sp: 131 })).toBeGreaterThan(fishFight({ kind: 'mon', sp: 129 }))
  })

  it('pays only for what was landed', () => {
    const t = newGame('t', 25, NOON).trainer
    expect(fishReward(t, { kind: 'coins', n: 12 }, true, NOON)).toMatchObject({ coins: 12, exp: FISH.exp })
    expect(fishReward(t, { kind: 'coins', n: 12 }, false, NOON)).toMatchObject({ coins: 0, exp: FISH.missExp, bond: 0 })
    expect(fishReward(t, null, false, NOON).exp).toBe(0)
  })
})

describe('the shared coin cap', () => {
  it('stops paying at the daily cap and starts again the next day', () => {
    const t = newGame('t', 25, NOON).trainer
    applyMini(t, MINI.coinsPerDay - 3, NOON)
    expect(miniLeft(t, NOON)).toBe(3)
    expect(memoryReward(t, MEMORY.pairs, 0, NOON)).toMatchObject({ coins: 3, capped: true })
    expect(miniLeft(t, NOON + 864e5)).toBe(MINI.coinsPerDay)
  })
})

describe('rare candy from the small games', () => {
  const t = newGame('x', 1, NOON).trainer
  it('can drop only for a cleared board or a perfect quiz', () => {
    expect(memoryReward(t, MEMORY.pairs, 0, NOON, () => 0).item).toBe('rare-candy')
    expect(memoryReward(t, MEMORY.pairs, 0, NOON, () => 0.99).item).toBeUndefined()
    expect(memoryReward(t, MEMORY.pairs - 1, 0, NOON, () => 0).item).toBeUndefined()
    expect(shadowReward(t, SHADOW.rounds, NOON).item).toBe('rare-candy')
    expect(shadowReward(t, SHADOW.candyFrom, NOON).item).toBe('rare-candy')
    expect(shadowReward(t, SHADOW.candyFrom - 1, NOON).item).toBeUndefined()
  })
  it('is sometimes on the fishing line', () => {
    const seq = [0.99, 0]
    expect(rollFish(() => seq.shift()!)).toEqual({ kind: 'item', id: 'rare-candy' })
  })
})

describe('tap game', () => {
  it('pays by the hits, more coins to a high level, and a candy only for a high score', () => {
    const t = newGame('x', 1, NOON).trainer
    const r = whackReward(t, 20, 0, NOON, () => 0)
    expect(r).toMatchObject({ coins: 20 / WHACK.hitsPerCoin, str: 20 * WHACK.str, bond: WHACK.bond })
    expect(r.item).toBeUndefined()
    expect(whackReward(t, 20, 50, NOON).coins).toBeGreaterThan(r.coins)
    expect(whackReward(t, WHACK.candyFrom, 0, NOON, () => 0).item).toBe('rare-candy')
    expect(whackReward(t, 0, 0, NOON)).toMatchObject({ coins: 0, exp: 0, bond: 0 })
  })
})
