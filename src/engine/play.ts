// Playing with the partner on the home scene: daily counters and wishes. Pure rules, no React.
import type { Mon, WishKind } from './types'
import * as T from './tuning'
import { canTrain, today } from './engine'

/** The play counters for today, reset when the day changes. */
export function playDay(m: Mon, now = Date.now()) {
  const d = today(now)
  if (m.play.d !== d) m.play = { d, strokes: 0, hugs: 0, balls: 0, wishes: 0 }
  return m.play
}

export const activeWish = (m: Mon, now = Date.now()) => (m.wish && m.wish.until > now ? m.wish : null)

/** What the partner could ask for right now. */
export function wishKinds(m: Mon): WishKind[] {
  const out: WishKind[] = ['pet', 'stroke', 'hug']
  if (m.hunger < T.FEED_FULL - 10) out.push('feed')
  if (m.energy >= T.PLAY.ball.minEnergy) out.push('ball')
  if (!canTrain(m)) out.push('game')
  return out
}

/** Maybe starts a new wish. Returns true when one was made. */
export function rollWish(m: Mon, now = Date.now(), rnd = Math.random) {
  const P = T.PLAY.wish
  if (m.wish && m.wish.until <= now) m.wish = null
  if (m.wish || m.sleeping || m.act || now < m.wishNext) return false
  if (playDay(m, now).wishes >= P.perDay) return false
  m.wishNext = now + P.everyMin * 60000
  if (rnd() >= P.chance) return false
  const kinds = wishKinds(m)
  m.wish = { k: kinds[Math.floor(rnd() * kinds.length)], until: now + P.lifeMin * 60000 }
  return true
}

/** Grants the wish if `k` is what the partner is asking for. */
export function fulfillWish(m: Mon, k: WishKind, now = Date.now()) {
  if (activeWish(m, now)?.k !== k) return false
  m.wish = null
  playDay(m, now).wishes++
  return true
}
