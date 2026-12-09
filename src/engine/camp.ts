// Away jobs: partners that are not the active one go off on their own while real time passes.
// The boxing camp trains them (EXP, punch power, stamina); work pays coins, some EXP and random items. Pure rules, no React.
import type { Game, Mon } from './types'
import * as T from './tuning'
import { addPacks } from './gacha'
import { clamp, gain, log } from './engine'

export type AwayKind = 'camp' | 'work'
export const AWAY_TH: Record<AwayKind, string> = { camp: 'ค่ายมวย', work: 'ที่ทำงาน' }
export const kindOf = (m: Mon): AwayKind => m.camp?.kind ?? 'camp'
const cfg = (k: AwayKind) => (k === 'work' ? T.WORK : T.CAMP)

export const inCamp = (g: Game, kind?: AwayKind) => g.mons.filter((m) => m.camp && (!kind || kindOf(m) === kind))
export const campFee = (hours: number, kind: AwayKind = 'camp') => hours * cfg(kind).feePerHour

export type CampError = 'active' | 'busy' | 'full' | 'coins' | null
/** Why this partner cannot go away for `hours`, or null if it can. */
export function campError(g: Game, m: Mon, hours: number, kind: AwayKind = 'camp'): CampError {
  if (m.id === g.trainer.active) return 'active'
  if (m.camp || m.act || m.job) return 'busy'
  if (inCamp(g, kind).length >= cfg(kind).slots) return 'full'
  if (g.trainer.coins < campFee(hours, kind)) return 'coins'
  return null
}

export function sendToCamp(g: Game, m: Mon, hours: number, now = Date.now(), kind: AwayKind = 'camp') {
  if (campError(g, m, hours, kind)) return false
  g.trainer.coins -= campFee(hours, kind)
  m.sleeping = false
  m.camp = kind === 'work' ? { start: now, hours, kind } : { start: now, hours }
  log(m, `${kind === 'work' ? 'ออกไปทำงาน' : 'เข้าค่ายมวย'} ${hours} ชั่วโมง`, now)
  return true
}

/** What the stay has earned so far: it counts by the minute, up to the hours it was sent for. */
export function campGains(m: Mon, now = Date.now()) {
  if (!m.camp) return { kind: 'camp' as AwayKind, hours: 0, done: false, left: 0, exp: 0, str: 0, sta: 0, coins: 0 }
  const kind = kindOf(m)
  const hours = Math.max(0, Math.min(m.camp.hours, Math.floor((now - m.camp.start) / 60000) / 60))
  const work = kind === 'work'
  return {
    kind,
    hours,
    done: hours >= m.camp.hours,
    left: Math.max(0, m.camp.start + m.camp.hours * 36e5 - now),
    exp: Math.round(hours * cfg(kind).expPerHour),
    str: work ? 0 : Math.round(hours * T.CAMP.strPerHour),
    sta: work ? 0 : Math.round(hours * T.CAMP.staPerHour),
    coins: work ? Math.round(hours * T.WORK.coinsPerHour * T.levelCoins(m.lv, m.held)) : 0,
  }
}

export const gainsText = (c: ReturnType<typeof campGains>) =>
  c.kind === 'work' ? `เหรียญ +${c.coins} · EXP +${c.exp}` : `EXP +${c.exp} · พลังหมัด +${c.str} · ความอึด +${c.sta}`

/** Items found at work: one chance for each full hour worked. */
export function workItems(hours: number, rnd = Math.random, lv = 0) {
  const W = T.WORK
  const table = Object.entries(W.table)
  const total = table.reduce((a, [, w]) => a + w, 0)
  const out: string[] = []
  for (let i = 0; i < Math.floor(hours); i++) {
    if (rnd() >= Math.min(0.95, W.itemChance + lv * T.LEVEL.drop)) continue
    let r = rnd() * total
    let id = table[table.length - 1][0]
    for (const [k, w] of table) {
      r -= w
      if (r <= 0) {
        id = k
        break
      }
    }
    out.push(id === 'stone' ? W.stones[Math.floor(rnd() * W.stones.length)] : id)
  }
  return out
}

/** Brings the partner home with what it earned. Pass the game so that work can pay its coins and items. */
export function collectCamp(m: Mon, now = Date.now(), g?: Game, rnd = Math.random) {
  const r = campGains(m, now)
  if (!m.camp) return { ...r, ups: 0, items: [] as string[] }
  m.camp = null
  m.hunger = clamp(m.hunger - r.hours * cfg(r.kind).hungerPerHour)
  const items = r.kind === 'work' && g ? workItems(r.hours, rnd, m.lv) : []
  const ups = gain(m, { exp: r.exp, str: r.str, sta: r.sta })
  if (g) {
    addPacks(g.trainer, Math.floor(r.hours / T.PACKS.campPer), r.kind === 'work' ? 'กลับจากทำงาน' : 'กลับจากค่ายมวย', now)
    g.trainer.coins += r.coins
    for (const id of items) g.trainer.inv[id] = (g.trainer.inv[id] ?? 0) + 1
  }
  log(m, `กลับจาก${AWAY_TH[r.kind]}: ${gainsText(r)}${items.length ? ` · ของ ${items.length} ชิ้น` : ''}${ups ? ` · เลเวล ${m.lv}` : ''}`, now)
  return { ...r, ups, items }
}
