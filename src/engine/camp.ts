// Boxing camp: partners that are not the active one train on their own while real time passes. Pure rules, no React.
import type { Game, Mon } from './types'
import * as T from './tuning'
import { clamp, gain, log } from './engine'

export const inCamp = (g: Game) => g.mons.filter((m) => m.camp)
export const campFee = (hours: number) => hours * T.CAMP.feePerHour

export type CampError = 'active' | 'busy' | 'full' | 'coins' | null
/** Why this partner cannot go to camp for `hours`, or null if it can. */
export function campError(g: Game, m: Mon, hours: number): CampError {
  if (m.id === g.trainer.active) return 'active'
  if (m.camp || m.act) return 'busy'
  if (inCamp(g).length >= T.CAMP.slots) return 'full'
  if (g.trainer.coins < campFee(hours)) return 'coins'
  return null
}

export function sendToCamp(g: Game, m: Mon, hours: number, now = Date.now()) {
  if (campError(g, m, hours)) return false
  g.trainer.coins -= campFee(hours)
  m.sleeping = false
  m.camp = { start: now, hours }
  log(m, `เข้าค่ายมวย ${hours} ชั่วโมง`, now)
  return true
}

/** What the stay has earned so far: training counts by the minute, up to the hours paid for. */
export function campGains(m: Mon, now = Date.now()) {
  const C = T.CAMP
  if (!m.camp) return { hours: 0, done: false, left: 0, exp: 0, str: 0, sta: 0 }
  const hours = Math.max(0, Math.min(m.camp.hours, Math.floor((now - m.camp.start) / 60000) / 60))
  return {
    hours,
    done: hours >= m.camp.hours,
    left: Math.max(0, m.camp.start + m.camp.hours * 36e5 - now),
    exp: Math.round(hours * C.expPerHour),
    str: Math.round(hours * C.strPerHour),
    sta: Math.round(hours * C.staPerHour),
  }
}

/** Brings the partner home with what it earned. Returns the gains and the levels gained. */
export function collectCamp(m: Mon, now = Date.now()) {
  const r = campGains(m, now)
  if (!m.camp) return { ...r, ups: 0 }
  m.camp = null
  m.hunger = clamp(m.hunger - r.hours * T.CAMP.hungerPerHour)
  const ups = gain(m, { exp: r.exp, str: r.str, sta: r.sta })
  log(m, `กลับจากค่ายมวย: EXP +${r.exp} · พลังหมัด +${r.str} · ความอึด +${r.sta}${ups ? ` · เลเวล ${m.lv}` : ''}`, now)
  return { ...r, ups }
}
