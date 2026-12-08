import { describe, expect, it } from 'vitest'
import { newMon } from './engine'
import { PLAY } from './tuning'
import { activeWish, fulfillWish, playDay, rollWish, wishKinds } from './play'

const NOON = new Date(2026, 11, 8, 12).getTime()
const MIN = 60000

describe('wishes', () => {
  it('starts a wish, waits before the next one, and lets it expire', () => {
    const m = newMon(25, {}, NOON)
    expect(rollWish(m, NOON, () => 0)).toBe(true)
    expect(activeWish(m, NOON)?.k).toBe('pet')
    expect(rollWish(m, NOON + MIN, () => 0)).toBe(false)
    const gone = NOON + PLAY.wish.lifeMin * MIN
    expect(activeWish(m, gone)).toBeNull()
    m.wishNext = gone + MIN
    expect(rollWish(m, gone, () => 0)).toBe(false) // the old wish is cleared, the wait still holds
    expect(m.wish).toBeNull()
    expect(rollWish(m, gone + MIN, () => 0)).toBe(true)
  })

  it('a failed roll also waits', () => {
    const m = newMon(25, {}, NOON)
    expect(rollWish(m, NOON, () => 0.99)).toBe(false)
    expect(rollWish(m, NOON + MIN, () => 0)).toBe(false)
  })

  it('does not wish while asleep or busy, and only for things it can do', () => {
    const m = newMon(25, { sleeping: true }, NOON)
    expect(rollWish(m, NOON, () => 0)).toBe(false)
    m.sleeping = false
    m.hunger = 100
    m.energy = 2
    expect(wishKinds(m)).toEqual(['pet', 'stroke', 'hug'])
    m.hunger = 50
    m.energy = 90
    expect(wishKinds(m)).toEqual(['pet', 'stroke', 'hug', 'feed', 'ball', 'game'])
  })

  it('is granted only by the matching action, up to the daily count', () => {
    const m = newMon(25, {}, NOON)
    rollWish(m, NOON, () => 0)
    expect(fulfillWish(m, 'hug', NOON)).toBe(false)
    expect(fulfillWish(m, 'pet', NOON)).toBe(true)
    expect(fulfillWish(m, 'pet', NOON)).toBe(false)
    expect(playDay(m, NOON).wishes).toBe(1)
    m.play.wishes = PLAY.wish.perDay
    m.wishNext = 0
    expect(rollWish(m, NOON, () => 0)).toBe(false)
    expect(rollWish(m, NOON + 864e5, () => 0)).toBe(true) // a new day resets the count
  })
})
