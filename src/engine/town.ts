// Town: clear forest and quarry plots by hand, send partners to work what was cleared, build with what they bring in.
// Jobs come in two kinds: element jobs only a partner of the right type can do, universal jobs anyone can.
// Pure rules, no React.
import type { Game, Mon, Res, Town, Trainer } from './types'
import * as T from './tuning'
import { DEX, addMon, depth, eggSpecies, log, newMon, rollShiny, seen, sp, stat } from './engine'
import { addPacks } from './gacha'

const K = T.TOWN

/** A key drawn by weight. */
function pickKey<K extends string>(weights: [K, number][], rnd = Math.random): K {
  let r = rnd() * weights.reduce((a, [, w]) => a + w, 0)
  for (const [k, w] of weights) if ((r -= w) <= 0) return k
  return weights[weights.length - 1][0]
}
export type Zone = 'forest' | 'quarry'
export type JobId = 'log' | 'quarry' | 'kiln' | 'water' | 'twigs' | 'pebbles' | 'haul'
export type Job = { id: JobId; name: string; icon: string; types: string[] | null; res?: Res; rate: number; where: string; effect: string }

export const RES: [Res, string, string][] = [
  ['wood', 'ไม้', '🪵'],
  ['stone', 'หิน', '🪨'],
  ['brick', 'อิฐ', '🧱'],
]

export const JOBS: Job[] = [
  { id: 'log', name: 'ตัดไม้ใหญ่', icon: '🪓', types: ['grass'], res: 'wood', rate: K.element, where: 'ป่าที่เคลียร์แล้ว แปลงละ 1 ที่', effect: '' },
  { id: 'quarry', name: 'ขุดหิน', icon: '⛏️', types: ['rock', 'ground'], res: 'stone', rate: K.element, where: 'เหมืองหินที่เคลียร์แล้ว แปลงละ 1 ที่', effect: '' },
  { id: 'kiln', name: 'เผาอิฐ', icon: '🏭', types: ['fire'], res: 'brick', rate: K.kiln, where: 'เตาเผาอิฐ เตาละ 2 ที่', effect: 'ใช้หิน 2 ก้อนต่ออิฐ 1 ก้อน เหลือหินในคลังไว้อย่างน้อย 50' },
  { id: 'water', name: 'รดน้ำป่า', icon: '💧', types: ['water'], rate: 0, where: 'ลานต้นกล้า ลานละ 2 ที่', effect: 'ตัดไม้เร็วขึ้นคนละ 15%' },
  { id: 'haul', name: 'ขนของ', icon: '📦', types: null, rate: 0, where: 'โกดัง หลังละ 2 ที่', effect: 'ทุกงานเร็วขึ้นคนละ 10%' },
  { id: 'twigs', name: 'เก็บกิ่งไม้', icon: '🌿', types: null, res: 'wood', rate: K.universal, where: 'ป่าที่เคลียร์แล้ว แปลงละ 1 ที่', effect: '' },
  { id: 'pebbles', name: 'เก็บก้อนหิน', icon: '🪨', types: null, res: 'stone', rate: K.universal, where: 'เหมืองหินที่เคลียร์แล้ว แปลงละ 1 ที่', effect: '' },
]
export const job = (id: string) => JOBS.find((j) => j.id === id)

export type Cost = Partial<Record<Res, number>>
export type Build = { id: string; name: string; icon: string; cost: Cost; score: number; group: 'home' | 'work' | 'deco' | 'nature'; house?: number; jobs?: [JobId, number]; habitat?: string[]; tile?: string }
export const BUILDS: Build[] = [
  { id: 'house-wood', name: 'บ้านไม้', icon: '🏠', cost: { wood: 40, stone: 10 }, score: 5, group: 'home', house: 2 },
  { id: 'house-brick', name: 'บ้านอิฐ', icon: '🏡', cost: { brick: 30, wood: 20 }, score: 10, group: 'home', house: 4 },
  { id: 'warehouse', name: 'โกดัง', icon: '🏚️', cost: { wood: 30, stone: 20 }, score: 4, group: 'work', jobs: ['haul', 2] },
  { id: 'kiln', name: 'เตาเผาอิฐ', icon: '🏭', cost: { stone: 30, wood: 10 }, score: 4, group: 'work', jobs: ['kiln', 2] },
  { id: 'nursery', name: 'ลานต้นกล้า', icon: '🌱', cost: { wood: 20, stone: 10 }, score: 4, group: 'work', jobs: ['water', 2] },
  { id: 'chair', name: 'เก้าอี้ไม้', icon: '🪑', cost: { wood: 5 }, score: 1, group: 'deco' },
  { id: 'bed', name: 'เตียงไม้', icon: '🛏️', cost: { wood: 12 }, score: 3, group: 'deco' },
  { id: 'pot', name: 'กระถางต้นไม้', icon: '🪴', cost: { wood: 3, stone: 3 }, score: 2, group: 'deco' },
  { id: 'lantern', name: 'โคมกระดาษ', icon: '🏮', cost: { wood: 6 }, score: 2, group: 'deco' },
  { id: 'statue', name: 'รูปปั้นอิฐ', icon: '🗿', cost: { brick: 20 }, score: 15, group: 'deco' },
  { id: 'path', name: 'ทางเดินหิน', icon: '', cost: { stone: 2 }, score: 1, group: 'deco', tile: '#b9b2a4' },
  { id: 'pond', name: 'สระน้ำ', icon: '💧', cost: { stone: 15 }, score: 3, group: 'nature', habitat: ['water'] },
  { id: 'rocks', name: 'กองหิน', icon: '🪨', cost: { stone: 20 }, score: 2, group: 'nature', habitat: ['rock', 'ground'] },
  { id: 'flowers', name: 'แปลงดอกไม้', icon: '🌷', cost: { wood: 10, stone: 5 }, score: 3, group: 'nature', habitat: ['grass', 'bug', 'fairy'] },
  { id: 'campfire', name: 'กองไฟ', icon: '🔥', cost: { wood: 10, stone: 5 }, score: 2, group: 'nature', habitat: ['fire'] },
  { id: 'lamp', name: 'ไฟถนน', icon: '💡', cost: { brick: 5, wood: 3 }, score: 3, group: 'nature', habitat: ['electric'] },
  { id: 'perch', name: 'เสาเกาะ', icon: '🪶', cost: { wood: 8 }, score: 2, group: 'nature', habitat: ['flying', 'normal'] },
]
export const build = (id: string) => BUILDS.find((b) => b.id === id)

/* ---------- the town itself ---------- */
export function ensureTown(t: Trainer, now = Date.now()): Town {
  t.town ??= { forest: [], quarry: [], stock: { wood: 0, stone: 0, brick: 0 }, buf: {}, last: now, tools: { axe: 1, pick: 1 }, built: [], visitors: [], visitAt: now }
  return t.town
}
const count = (town: Town, id: string) => town.built.filter((b) => b.id === id).length

export function slots(town: Town, id: JobId) {
  if (id === 'log' || id === 'twigs') return town.forest.length
  if (id === 'quarry' || id === 'pebbles') return town.quarry.length
  return BUILDS.reduce((n, b) => n + (b.jobs?.[0] === id ? b.jobs[1] * count(town, b.id) : 0), 0)
}
export const workerCap = (town: Town) => K.baseWorkers + town.built.reduce((n, b) => n + (build(b.id)?.house ?? 0), 0)
export const workersOf = (g: Game, id?: string) => g.mons.filter((m) => (id ? m.job === id : !!m.job))
export const canDo = (m: Mon, j: Job) => !j.types || sp(m.sp).types.some((t) => j.types!.includes(t))

export type WorkError = 'active' | 'busy' | 'type' | 'full' | 'house' | null
/** Why this partner cannot take this job, or null if it can. */
export function workError(g: Game, m: Mon, id: JobId): WorkError {
  const town = ensureTown(g.trainer)
  const j = job(id)!
  if (m.id === g.trainer.active) return 'active'
  if (m.camp || m.act) return 'busy'
  if (!canDo(m, j)) return 'type'
  if (m.job === id) return null
  if (workersOf(g, id).length >= slots(town, id)) return 'full'
  if (!m.job && workersOf(g).length >= workerCap(town)) return 'house'
  return null
}
export function assign(g: Game, m: Mon, id: JobId) {
  if (workError(g, m, id)) return false
  m.job = id
  return true
}
export const unassign = (m: Mon) => void delete m.job

/** Takes jobs away from whoever can no longer hold them: the active partner, partners away, extra workers. */
export function sanitize(g: Game) {
  const town = ensureTown(g.trainer)
  for (const m of g.mons) if (m.job && (m.id === g.trainer.active || m.camp || m.act || !job(m.job) || !canDo(m, job(m.job)!))) unassign(m)
  for (const j of JOBS) workersOf(g, j.id).slice(slots(town, j.id)).forEach(unassign)
  workersOf(g).slice(workerCap(town)).forEach(unassign)
}

/** One worker's output per hour at this job. */
export function rate(g: Game, m: Mon, id: JobId) {
  const j = job(id)!
  if (!j.res) return 0
  const types = sp(m.sp).types
  const haul = 1 + workersOf(g, 'haul').length * K.haul
  const water = id === 'log' ? 1 + workersOf(g, 'water').length * K.water : 1
  const normal = !j.types && types.includes('normal') ? K.normalBonus : 1
  return j.rate * (1 + m.lv * K.perWorkerLv) * T.rarBonus(m.rar) * normal * haul * water
}
export const jobRate = (g: Game, id: JobId) => workersOf(g, id).reduce((a, m) => a + rate(g, m, id), 0)

/** Lets real time pass: work fills each job site (up to capHours of it), the kiln turns stone into bricks, visitors may come. */
export function tickTown(g: Game, now = Date.now(), rnd = Math.random) {
  const town = ensureTown(g.trainer, now)
  sanitize(g)
  const h = Math.max(0, (now - town.last) / 36e5)
  town.last = now
  for (const j of JOBS) {
    if (!j.res) continue
    const r = jobRate(g, j.id)
    const cur = town.buf[j.id] ?? 0
    let add = Math.max(0, Math.min(r * h, r * K.capHours - cur))
    if (j.id === 'kiln') {
      add = Math.max(0, Math.min(add, (town.stock.stone - K.kilnKeep) / K.kilnStone))
      town.stock.stone -= add * K.kilnStone
    }
    town.buf[j.id] = cur + add
  }
  // pokemon move in, drawn by the habitats built
  const hours = Math.min(48, Math.floor((now - town.visitAt) / 36e5))
  if (hours > 0) {
    town.visitAt += hours * 36e5
    const chance = Math.min(K.moveMax, habitatCount(town) * K.movePerHabitat)
    for (let i = 0; i < hours && town.visitors.length < K.movePending; i++) {
      if (rnd() >= chance) continue
      const v = rollVisitor(g, rnd)
      if (v) town.visitors.push(v)
    }
  }
}

/** What waits at the job sites, in whole pieces. */
export const pending = (town: Town) => RES.map(([r]) => [r, JOBS.reduce((a, j) => a + (j.res === r ? Math.floor(town.buf[j.id] ?? 0) : 0), 0)] as const)

/** Brings everything the workers made into the stock. */
export function collect(town: Town) {
  const got: Cost = {}
  for (const j of JOBS) {
    if (!j.res) continue
    const n = Math.floor(town.buf[j.id] ?? 0)
    if (!n) continue
    town.stock[j.res] += n
    town.buf[j.id] = (town.buf[j.id] ?? 0) - n
    got[j.res] = (got[j.res] ?? 0) + n
  }
  return got
}

/** Fills free places: element jobs first with the partners of the right type, then universal jobs with the rest. */
export function autoAssign(g: Game) {
  sanitize(g)
  const free = () => g.mons.filter((m) => !m.job && m.id !== g.trainer.active && !m.camp && !m.act).sort((a, b) => b.lv - a.lv)
  const elementJobs = JOBS.filter((j) => j.types)
  const anyElement = (m: Mon) => elementJobs.some((j) => canDo(m, j))
  for (const j of [...elementJobs, ...JOBS.filter((x) => !x.types)]) {
    // universal jobs take the partners no element job wants first
    const list = j.types ? free().filter((m) => canDo(m, j)) : free().sort((a, b) => Number(anyElement(a)) - Number(anyElement(b)))
    for (const m of list) if (!assign(g, m, j.id) && workError(g, m, j.id) !== 'type') break
  }
  return workersOf(g).length
}

/* ---------- clearing ---------- */
export const plotHp = (zone: Zone, i: number) => Math.round((K.plotHp + K.plotHpPer * i) * (zone === 'quarry' ? K.quarryHp : 1))
export const toolOf = (town: Town, zone: Zone) => (zone === 'forest' ? town.tools.axe : town.tools.pick)
export const zoneOpen = (town: Town, zone: Zone) => zone === 'forest' || town.forest.length >= K.quarryAfter

export type ClearError = 'locked' | 'done' | 'tool' | null
export function clearError(town: Town, zone: Zone, i: number): ClearError {
  if (!zoneOpen(town, zone)) return 'locked'
  if (town[zone].includes(i)) return 'done'
  if (toolOf(town, zone) < K.plotTool[i]) return 'tool'
  return null
}

/** The damage of one tap at an obstacle. */
export function tapDamage(m: Mon, zone: Zone, tool: number, sweet: boolean) {
  const types = sp(m.sp).types
  const fit = zone === 'forest' ? types.includes('grass') : types.some((t) => ['rock', 'ground', 'fighting'].includes(t))
  return K.tapDmg * (1 + (T.statLevel(m.str) - 1) * K.perStrLv) * (1 + m.lv * K.perLv) * K.tool[tool - 1] * (fit ? K.typeFit : 1) * (sweet ? K.sweet : 1) * T.rarBonus(m.rar)
}

export type Find = { kind: 'res' | 'coins' | 'pack' | 'candy' | 'egg'; n: number }
export type Cleared = { res: Res; n: number; find: Find | null }

/** Marks a plot cleared: its wood or stone, and maybe something hidden under it. */
export function clearPlot(g: Game, zone: Zone, i: number, now = Date.now(), rnd = Math.random): Cleared | null {
  const t = g.trainer
  const town = ensureTown(t, now)
  if (clearError(town, zone, i)) return null
  town[zone].push(i)
  const res: Res = zone === 'forest' ? 'wood' : 'stone'
  const n = K.plotYield + i * K.plotYieldPer
  town.stock[res] += n
  stat(t, 'plots')
  let find: Find | null = null
  if (rnd() < K.findChance) {
    const kind = pickKey(Object.entries(K.finds) as [Find['kind'], number][], rnd)
    if (kind === 'res') {
      find = { kind, n }
      town.stock[res] += n
    } else if (kind === 'coins') {
      find = { kind, n: Math.round(K.findCoins[0] + rnd() * (K.findCoins[1] - K.findCoins[0])) }
      t.coins += find.n
    } else if (kind === 'pack') {
      find = { kind, n: 1 }
      addPacks(t, 1, 'เจอซองการ์ดตอนเคลียร์พื้นที่', now)
    } else if (kind === 'candy') {
      find = { kind, n: 1 }
      t.inv['rare-candy'] = (t.inv['rare-candy'] ?? 0) + 1
    } else {
      find = { kind, n: 1 }
      t.eggs.push({ sp: eggSpecies(rnd), need: T.EGG_MINUTES, got: 0, shiny: rollShiny(rnd) })
    }
  }
  return { res, n, find }
}

/* ---------- tools and building ---------- */
export const afford = (town: Town, cost: Cost) => (Object.entries(cost) as [Res, number][]).every(([r, n]) => town.stock[r] >= n)
const pay = (town: Town, cost: Cost, k = 1) => (Object.entries(cost) as [Res, number][]).forEach(([r, n]) => (town.stock[r] -= n * k))

/** The next level's cost of a tool, or null at the top. */
export const toolCost = (lv: number): Cost | null => K.toolCost[lv - 1] ?? null
export function upgradeTool(town: Town, which: 'axe' | 'pick') {
  const c = toolCost(town.tools[which])
  if (!c || !afford(town, c)) return false
  pay(town, c)
  town.tools[which]++
  return true
}

export const inGrid = (x: number, y: number) => x >= 0 && y >= 0 && x < K.grid.w && y < K.grid.h
export const at = (town: Town, x: number, y: number) => town.built.findIndex((b) => b.x === x && b.y === y)

export function place(town: Town, id: string, x: number, y: number) {
  const b = build(id)
  if (!b || !inGrid(x, y) || at(town, x, y) >= 0 || !afford(town, b.cost)) return false
  pay(town, b.cost)
  town.built.push({ id, x, y })
  return true
}
export function move(town: Town, i: number, x: number, y: number) {
  if (!town.built[i] || !inGrid(x, y) || at(town, x, y) >= 0) return false
  town.built[i] = { ...town.built[i], x, y }
  return true
}
/** Takes a building down: everything it cost comes back. Workers it housed or employed lose their job on the next tick. */
export function remove(town: Town, i: number) {
  const p = town.built[i]
  if (!p) return false
  town.built.splice(i, 1)
  pay(town, build(p.id)?.cost ?? {}, -1)
  return true
}

export const score = (town: Town) => town.built.reduce((a, b) => a + (build(b.id)?.score ?? 0), 0) + (town.forest.length + town.quarry.length) * K.plotScore
export function rank(town: Town) {
  const s = score(town)
  let i = 0
  while (i + 1 < K.ranks.length && s >= K.ranks[i + 1][0]) i++
  return { i, name: K.ranks[i][1], next: K.ranks[i + 1]?.[0] ?? null, score: s }
}

/* ---------- pokemon moving in ---------- */
export function habitats(town: Town) {
  const h: Record<string, string[]> = {}
  for (const p of town.built) for (const t of build(p.id)?.habitat ?? []) (h[t] ??= []).push(p.id)
  return h
}
const habitatCount = (town: Town) => town.built.filter((p) => build(p.id)?.habitat).length

/** Who turns up: a first-stage pokemon of a type some habitat draws, more often one the trainer does not have yet. */
export function rollVisitor(g: Game, rnd = Math.random) {
  const h = habitats(ensureTown(g.trainer))
  const types = Object.entries(h)
  if (!types.length) return null
  const type = pickKey(types.map(([t, l]) => [t, l.length] as [string, number]), rnd)
  const pool = DEX.filter((s) => !s.legend && !s.baby && depth(s.id) === 0 && s.types.includes(type))
  if (!pool.length) return null
  const owned = new Set(g.mons.map((m) => m.sp))
  const fresh = pool.filter((s) => !owned.has(s.id))
  const from = fresh.length && rnd() < 0.7 ? fresh : pool
  const s = from[Math.floor(rnd() * from.length)]
  return { sp: s.id, why: h[type][0] }
}

/** Takes a visitor in as a new partner, or sends it away. */
export function answerVisitor(g: Game, i: number, accept: boolean, now = Date.now()) {
  const town = ensureTown(g.trainer, now)
  const v = town.visitors[i]
  if (!v) return null
  town.visitors.splice(i, 1)
  if (!accept) return null
  seen(g.trainer, v.sp)
  const m = addMon(g, newMon(v.sp, { lv: T.adoptLevel(0) }, now))
  log(m, 'ย้ายเข้ามาอยู่ในเมือง', now)
  stat(g.trainer, 'moveIns')
  return m
}
