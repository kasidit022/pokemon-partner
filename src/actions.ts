import { store, ui } from './store'
import * as E from './engine/engine'
import * as T from './engine/tuning'
import * as W from './engine/workout'
import * as R from './engine/runner'
import * as P from './engine/play'
import * as B from './engine/boss'
import * as M from './engine/mini'
import * as G from './engine/battle'
import * as K from './engine/gacha'
import * as RY from './engine/royale'
import * as TW from './engine/town'
import * as DF from './engine/defense'
import { item } from './engine/items'
import { line, TYPE_FX, WISH } from './engine/lines'
import { beep, chime } from './media'
import type { Game, Mon, WishKind } from './engine/types'

// packs handed out anywhere show up as a toast on top of everything
K.onPacks((n, why) => ui.toast(`🎴 ได้ซองการ์ด +${n} · ${why}`))
const pk = (g: Game, n: number, why: string) => K.addPacks(g.trainer, n, why)
/** Counts the day as trained, with the first-training-of-the-day packs. */
function train(g: Game) {
  E.trained(g.trainer)
  K.dailyPacks(g.trainer)
}

const active = () => {
  const g = store.get()
  return g ? E.activeMon(g) : null
}
const typeFx = (m: Mon) => TYPE_FX[E.sp(m.sp).types[0]] ?? TYPE_FX.normal

function celebrateLevels(m: Mon, r: { ups: number; others: Mon[] }) {
  const ups = r.ups
  if (r.others.length)
    setTimeout(() => ui.say(`แชร์ EXP: ${r.others.map((o) => `${E.displayName(o)} Lv.${o.lv}`).join(' · ')}`), ups > 0 ? 3600 : 1500)
  if (ups <= 0) return
  E.log(m, `เลเวลอัปเป็น ${m.lv}`)
  setTimeout(() => {
    ui.anim('lvup', 1200)
    ui.say(`${line('up', m.bond)} Lv.${m.lv}`)
    ui.fx('★', '#ffc93c', 6)
    chime([660, 880, 1046])
  }, 900)
}

/** Grants the partner's wish if this action is what it asked for. Returns the bonus to add to the action's gain. */
function wishBonus(g: Game, m: Mon, k: WishKind) {
  if (!P.fulfillWish(m, k)) return { exp: 0, bond: 0 }
  const B = T.PLAY.wish
  m.mood = E.clamp(m.mood + B.mood)
  g.trainer.coins += B.coins
  if (Math.random() < T.PACKS.wish) pk(g, 1, 'ทำตามที่คู่หูขอ')
  setTimeout(() => {
    ui.say(`${line('wishDone', m.bond)} (สนิท +${B.bond} · เหรียญ +${B.coins})`)
    ui.fx('★', '#ffc93c', 5)
    chime([784, 988, 1319])
  }, 700)
  return { exp: B.exp, bond: B.bond }
}

/** Now and then the partner asks for something. */
export function maybeWish() {
  const m = active()
  if (!m || m.sleeping || m.act || (!m.wish && Date.now() < m.wishNext)) return
  store.update((g) => {
    const a = E.activeMon(g)
    if (P.rollWish(a)) {
      ui.say(WISH[a.wish!.k][1])
      ui.anim('hop', 1100)
      beep(988, 0.08, 'sine', 0.04)
    }
  })
}

/** True (after saying why) when the partner cannot play right now. */
function cannotPlay(m: Mon) {
  if (m.sleeping) {
    ui.say('zzz...')
    ui.fx('z', '#9fb7ff', 2)
    return true
  }
  if (m.act?.type === 'med') {
    ui.say('ชู่ว์... กำลังทำสมาธิอยู่')
    return true
  }
  return false
}

/** Rubbing back and forth over the partner. */
export function stroke() {
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    if (cannotPlay(m)) return
    const S = T.PLAY.stroke
    const p = P.playDay(m)
    p.strokes++
    const paid = p.strokes <= S.perDay
    const w = wishBonus(g, m, 'stroke')
    m.mood = E.clamp(m.mood + S.mood)
    const ups = E.gainParty(g, m, { exp: (paid ? S.exp : 0) + w.exp, bond: (paid ? S.bond : 0) + w.bond })
    if (!m.act) ui.anim('purr', 700)
    if (p.strokes % 3 === 1) ui.say(line('stroke', m.bond))
    ui.fx('♥', '#ff8fa8', 1)
    beep(660 + (p.strokes % 4) * 60, 0.05, 'sine', 0.035)
    celebrateLevels(m, ups)
  })
}

/** Pressing and holding the partner. */
export function hug() {
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    if (cannotPlay(m)) return
    const H = T.PLAY.hug
    const p = P.playDay(m)
    p.hugs++
    const paid = p.hugs <= H.perDay
    const w = wishBonus(g, m, 'hug')
    m.mood = E.clamp(m.mood + H.mood)
    const ups = E.gainParty(g, m, { exp: (paid ? H.exp : 0) + w.exp, bond: (paid ? H.bond : 0) + w.bond })
    if (!m.act) ui.anim('hug', 1400)
    ui.say(line('hug', m.bond))
    ui.fx('♥', '#ff5a7a', 6)
    chime([523, 659, 784], 110, 'sine')
    celebrateLevels(m, ups)
  })
}

/** Tapping the partner many times in a row. */
export function tickle() {
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    if (cannotPlay(m)) return
    m.mood = E.clamp(m.mood + T.PLAY.tickle.mood)
    if (!m.act) ui.anim('giggle', 900)
    ui.say(line('tickle', m.bond))
    ui.fx('♪', '#ffb81c', 4)
    chime([880, 1046, 880, 1175], 60, 'square')
  })
}

/** Can the partner chase a ball now? Says why not. */
export function playBall() {
  const m = active()
  if (!m || cannotPlay(m)) return false
  if (m.act) {
    refuse(m, 'busy')
    return false
  }
  if (m.energy < T.PLAY.ball.minEnergy) {
    refuse(m, 'tired')
    return false
  }
  ui.say(line('ballGo', m.bond))
  beep(440, 0.12, 'triangle', 0.05)
  return true
}

/** The partner got to the ball. */
export function ballDone() {
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    const B = T.PLAY.ball
    const p = P.playDay(m)
    p.balls++
    const paid = p.balls <= B.perDay
    const w = wishBonus(g, m, 'ball')
    m.energy = E.clamp(m.energy - B.energy)
    m.hunger = E.clamp(m.hunger - B.hunger)
    m.mood = E.clamp(m.mood + B.mood)
    const ups = E.gainParty(g, m, { exp: (paid ? B.exp : 0) + w.exp, bond: (paid ? B.bond : 0) + w.bond })
    ui.anim('hop', 1100)
    ui.say(line('ballDone', m.bond))
    ui.fx(...typeFx(m), 3)
    chime([659, 880], 80)
    celebrateLevels(m, ups)
  })
}

export function refuse(m: Mon, why: E.Refusal) {
  if (!why) return
  ui.say(line(why === 'busy' ? 'busy' : why, m.bond))
  if (why === 'tired' || why === 'hungry') ui.anim('sad', 1400)
}

export function pet() {
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    if (m.sleeping) {
      ui.say('zzz...')
      ui.fx('z', '#9fb7ff', 2)
      return
    }
    if (m.act?.type === 'med') {
      ui.say('ชู่ว์... กำลังทำสมาธิอยู่')
      return
    }
    const d = E.today()
    if (m.pets.d !== d) m.pets = { d, n: 0 }
    m.pets.n++
    const w = wishBonus(g, m, 'pet')
    if (m.pets.n > T.PET.maxPerDay && !w.bond) {
      ui.say(line('petmax', m.bond))
      return
    }
    m.mood = E.clamp(m.mood + T.PET.mood)
    const ups = E.gainParty(g, m, { exp: T.PET.exp + w.exp, bond: (m.pets.n <= T.PET.bondPerDay ? T.PET.bond : 0) + w.bond })
    if (!m.act) ui.anim('hop', 1100)
    ui.say(line('pet', m.bond))
    ui.fx('♥', '#ff5a7a', 3)
    beep(880, 0.06, 'sine', 0.05)
    setTimeout(() => beep(1175, 0.08, 'sine', 0.05), 70)
    celebrateLevels(m, ups)
  })
}

export function feed(id: string) {
  const it = item(id)
  if (!it?.food) return false
  let ok = false
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    if (m.sleeping) return void ui.say('zzz...')
    if (!it.free && (g.trainer.inv[id] ?? 0) <= 0) return void ui.say('ไม่มีของชิ้นนี้แล้ว')
    if (m.hunger > T.FEED_FULL && it.food!.h > 12) {
      ui.say(line('full', m.bond))
      ui.anim('sad', 1200)
      return
    }
    if (!it.free) g.trainer.inv[id]--
    m.hunger = E.clamp(m.hunger + it.food!.h)
    m.mood = E.clamp(m.mood + it.food!.m)
    if (it.food!.buff) m.buff = Date.now() + 36e5
    const w = wishBonus(g, m, 'feed')
    const ups = E.gainParty(g, m, { exp: T.FEED.exp + w.exp, bond: T.FEED.bond + w.bond })
    ui.anim('eat', 1300)
    ui.say(line('eat', m.bond))
    ui.fx('♪', '#ff9f40', 2)
    chime([523, 659], 90, 'square')
    celebrateLevels(m, ups)
    ok = true
  })
  return ok
}

export function toggleSleep() {
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    if (m.act) return void ui.say(line('busy', m.bond))
    m.sleeping = !m.sleeping
    if (m.sleeping) {
      ui.say(line('sleep', m.bond))
      E.log(m, 'เข้านอน')
    } else {
      ui.say(line('wake', m.bond))
      ui.anim('hop', 1100)
      E.log(m, 'ตื่นนอน')
    }
  })
}

export function startActivity(type: 'med' | 'walk' | 'run', minutes?: number) {
  const m = active()
  if (!m) return false
  const why = E.canTrain(m)
  if (why) {
    refuse(m, why)
    return false
  }
  store.update((g) => {
    const a = E.activeMon(g)
    a.act = { type, start: Date.now(), dur: minutes ? minutes * 60000 : undefined }
    ui.say(line(type === 'med' ? 'medStart' : 'walkStart', a.bond))
  })
  return true
}

function addEggProgress(minutes: number) {
  store.update((g) => {
    for (const e of g.trainer.eggs) e.got += minutes
  })
}

export function maybeGiveEgg() {
  store.update((g) => {
    const t = g.trainer
    const n = E.currentStreak(t)
    if (n > 0 && n % T.EGG_EVERY_STREAK === 0 && t.eggStreak !== n) {
      t.eggStreak = n
      t.eggs.push({ sp: E.eggSpecies(), need: T.EGG_MINUTES, got: 0, shiny: E.rollShiny() })
      setTimeout(() => ui.say(`ซ้อมต่อเนื่อง ${n} วัน ได้ไข่ 1 ฟอง!`), 2500)
    }
  })
}

/** Ends the active partner's timed activity. Returns a summary line, or null if nothing ran. */
export function finishActivity(): string | null {
  let summary: string | null = null
  let walked = 0
  store.update((g) => {
    const m = E.activeMon(g)
    const a = m.act
    if (!a) return
    m.act = null
    E.tickMon(m)
    const el = Date.now() - a.start
    if (a.type === 'med') {
      const full = el >= (a.dur ?? 0)
      const min = Math.floor(Math.min(el, a.dur ?? el) / 60000)
      if (min < 1) {
        summary = 'ยังไม่ถึง 1 นาที เลยยังไม่ได้รางวัล'
        ui.say('ไว้ลองใหม่นะ')
        return
      }
      const M = T.MED
      m.mood = E.clamp(m.mood + min * M.mood)
      m.energy = E.clamp(m.energy + min * M.energy)
      train(g)
      g.trainer.coins += min * M.coins
      const ups = E.gainParty(g, m, { exp: min * M.exp, bond: min * M.bond + (full ? M.finishBond : 0), mind: min * M.mind })
      E.log(m, `นั่งสมาธิ ${min} นาที${full ? '' : ' (หยุดก่อน)'}`)
      if (min >= T.PACKS.medMin) pk(g, 1, 'นั่งสมาธิ')
      summary = `จิตใจ +${min * M.mind} · EXP +${min * M.exp} · สนิท +${min * M.bond + (full ? M.finishBond : 0)} · เหรียญ +${min * M.coins}`
      ui.say(line('medDone', m.bond))
      ui.fx('✦', '#b49cff', 5)
      beep(392, 0.5, 'sine', 0.05)
      celebrateLevels(m, ups)
    } else {
      const run = a.type === 'run'
      const min = Math.min(T.WALK.maxMinutes, Math.floor(el / 60000))
      if (min < 1) {
        summary = 'ยังไม่ถึง 1 นาที เลยยังไม่ได้รางวัล'
        ui.say('เพิ่งออกจากบ้านเองนะ')
        return
      }
      const W = run ? T.WALK.run : T.WALK.walk
      m.energy = E.clamp(m.energy - min * W.energy)
      m.hunger = E.clamp(m.hunger - min * W.hunger)
      m.mood = E.clamp(m.mood + min * W.mood)
      train(g)
      g.trainer.coins += min * W.coins
      const ups = E.gainParty(g, m, { exp: min * W.exp, bond: min * W.bond, sta: min * W.sta, str: min * W.str })
      E.log(m, `${run ? 'วิ่ง' : 'เดิน'} ${min} นาที`)
      pk(g, Math.min(T.PACKS.walkMax, Math.floor(min / T.PACKS.walkPer)), run ? 'วิ่งด้วยกัน' : 'เดินด้วยกัน')
      const wild = E.rollEncounters(min)
      for (const w of wild) E.seen(g.trainer, w)
      g.trainer.wild.push(...wild)
      walked = min
      summary =
        `ความอึด +${min * W.sta}${W.str ? ' · พลังหมัด +' + min * W.str : ''} · EXP +${min * W.exp} · เหรียญ +${min * W.coins}` +
        (wild.length ? ` · เจอโปเกมอนป่า ${wild.length} ตัว!` : '')
      ui.say(line('walkDone', m.bond))
      ui.anim('hop', 1100)
      ui.fx(...typeFx(m), 4)
      celebrateLevels(m, ups)
    }
  })
  if (walked) addEggProgress(walked)
  maybeGiveEgg()
  return summary
}

/** Claims the bonus for a real workout. Returns the reward, or why it was refused. */
export function claimWorkout(w: W.Workout, hash: string): { reward: W.Reward } | { error: W.ClaimError } {
  const g0 = store.get()
  if (!g0) return { error: 'limit' }
  const error = W.canClaim(g0.trainer, w, hash)
  if (error) return { error }
  const reward = W.rollReward(w)
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    W.applyClaim(g, w, hash, reward)
    train(g)
    m.mood = E.clamp(m.mood + 10)
    const ups = E.gainParty(g, m, { exp: reward.exp, bond: reward.bond, sta: reward.sta, str: reward.str })
    pk(g, T.PACKS.workout[reward.tier] ?? 1, 'ออกกำลังกายจริง')
    E.log(m, `ออกกำลังกายจริง ${w.min} นาที · ${w.kcal} kcal (${T.FIT.tiers[reward.tier].name})`)
    ui.say(line('walkDone', m.bond))
    if (!m.sleeping && !m.act) ui.anim('hop', 1100)
    ui.fx('★', '#ffc93c', 4 + reward.tier * 2)
    chime([523, 659, 784, 1046].slice(0, 2 + reward.tier))
    celebrateLevels(m, ups)
  })
  maybeGiveEgg()
  return { reward }
}

/** Pays out a finished coin-run. */
export function runnerResult(collected: number, meters: number): R.RunReward | null {
  let out: R.RunReward | null = null
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    const r = R.runnerReward(g.trainer, collected, meters)
    R.applyRunner(g.trainer, r, meters)
    m.energy = E.clamp(m.energy - T.RUNNER.energy)
    m.hunger = E.clamp(m.hunger - T.RUNNER.hunger)
    m.mood = E.clamp(m.mood + T.RUNNER.mood)
    const w = meters >= T.RUNNER.minMeters ? wishBonus(g, m, 'game') : { exp: 0, bond: 0 }
    const ups = E.gainParty(g, m, { exp: r.exp + w.exp, bond: r.bond + w.bond, sta: r.sta })
    E.log(m, `มินิเกมวิ่ง ${Math.floor(meters)} ม. · เก็บ ${collected} เหรียญ`)
    const P = T.PACKS
    if (meters >= P.runnerFrom) pk(g, Math.min(P.runnerMax, 1 + Math.floor(meters / P.runnerPer)), 'วิ่งเก็บเหรียญ')
    celebrateLevels(m, ups)
    out = r
  })
  return out
}

/** Pays out a finished boss fight. `progress` is the share of the boss's HP taken off. */
export function bossResult(win: boolean, progress: number, bossSp: number, rank?: number, sec = 0): B.BossReward | null {
  let out: B.BossReward | null = null
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    const arc = bossSp === B.ARCEUS
    const r = arc ? B.arceusReward(g.trainer, sec) : B.bossReward(g.trainer, win, progress, bossSp, Date.now(), Math.random, { rank, lv: m.lv, held: m.held })
    B.applyBoss(g.trainer, r, win)
    E.stat(g.trainer, arc ? 'arceus' : 'bossFights')
    // nobody chooses to meet Arceus, so that fight costs nothing
    const cost = arc ? 0 : win ? 1 : T.BOSS.loseCost
    m.energy = E.clamp(m.energy - T.BOSS.energy * cost)
    m.hunger = E.clamp(m.hunger - T.BOSS.hunger * cost)
    m.mood = E.clamp(m.mood + (win ? T.BOSS.mood : 2))
    if (!arc) E.seen(g.trainer, bossSp)
    if (arc && sec >= T.PACKS.arceusSec) pk(g, 1, 'รอดจาก Arceus')
    else if (win) pk(g, E.sp(bossSp).legend ? T.PACKS.bossLegend : T.PACKS.boss, 'ชนะบอส')
    const ups = E.gainParty(g, m, { exp: r.exp, bond: r.bond, str: r.str })
    E.log(m, arc ? `เจอ Arceus รอดได้ ${Math.floor(sec)} วินาที` : `${win ? 'ชนะ' : 'แพ้'}บอส ${E.sp(bossSp).en} ระดับ ${r.rank + 1}`)
    celebrateLevels(m, ups)
    if (win) r.gift = E.giftBlackPika(g)?.sp
    out = r
  })
  return out
}

const MINI_COST = { memory: T.MEMORY, shadow: T.SHADOW, fish: T.FISH, whack: T.WHACK }
const MINI_TH = { memory: 'จับคู่การ์ด', shadow: 'ทายเงา', fish: 'ตกปลา', whack: 'ตีให้ทัน' }

/** Pays out a finished small game. `played` is false when it was left before anything happened: then it costs nothing. */
export function miniResult<R extends M.MiniReward & { str?: number }>(kind: 'memory' | 'shadow' | 'fish' | 'whack', r: R, played = true, got?: M.Catch | null, score?: number): R {
  if (!played) return r
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    const C = MINI_COST[kind]
    M.applyMini(g.trainer, r.coins)
    if (kind === 'shadow' && score !== undefined) g.trainer.mini.best = Math.max(g.trainer.mini.best, score)
    E.stat(g.trainer, kind)
    if (kind === 'whack' && score !== undefined) E.statMax(g.trainer, 'whackBest', score)
    if (kind === 'memory' && (r as { clear?: boolean }).clear) E.stat(g.trainer, 'memoryClear')
    if (kind === 'fish' && got) E.stat(g.trainer, 'fishLanded')
    const P = T.PACKS
    if (kind === 'memory' && (r as { clear?: boolean }).clear) pk(g, P.memoryClear, 'เปิดการ์ดครบ')
    if (kind === 'shadow' && (score ?? 0) >= P.shadowFrom) pk(g, 1, 'ทายเงาเก่งมาก')
    if (kind === 'whack' && (score ?? 0) >= P.whackFrom) pk(g, 1, 'ตีให้ทันเก่งมาก')
    if (kind === 'fish' && got && Math.random() < P.fish) pk(g, 1, 'ตกปลา')
    if (got?.kind === 'item') g.trainer.inv[got.id] = (g.trainer.inv[got.id] ?? 0) + 1
    if (r.item) g.trainer.inv[r.item] = (g.trainer.inv[r.item] ?? 0) + 1
    m.energy = E.clamp(m.energy - C.energy)
    m.hunger = E.clamp(m.hunger - C.hunger)
    m.mood = E.clamp(m.mood + C.mood)
    const w = r.bond > 0 ? wishBonus(g, m, 'game') : { exp: 0, bond: 0 }
    const ups = E.gainParty(g, m, { exp: r.exp + w.exp, bond: r.bond + w.bond, mind: r.mind, str: r.str })
    E.log(m, `มินิเกม${MINI_TH[kind]}`)
    celebrateLevels(m, ups)
  })
  return r
}

/** Feeds a rare candy to any owned partner: one level up at once. */
export function useCandy(monId: string) {
  let ok = false
  store.update((g) => {
    const m = g.mons.find((x) => x.id === monId)
    if (!m || !E.useCandy(g, m)) return
    ok = true
    chime([660, 880, 1046])
    if (m.id !== g.trainer.active) return
    ui.anim('lvup', 1200)
    ui.say(`${line('up', m.bond)} Lv.${m.lv}`)
    ui.fx('★', '#ffc93c', 6)
  })
  return ok
}

/** Pays out a finished gym battle. */
export function gymResult(floor: number, win: boolean): G.GymReward | null {
  let out: G.GymReward | null = null
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    const r = G.gymReward(g.trainer, floor, win)
    const boss = G.isBoss(floor)
    G.applyGym(g.trainer, floor, r)
    E.stat(g.trainer, win ? 'gymWins' : 'gymLosses')
    m.energy = E.clamp(m.energy - (boss ? T.GYM.energy : T.GYM.minion[0]))
    m.hunger = E.clamp(m.hunger - (boss ? T.GYM.hunger : T.GYM.minion[1]))
    m.mood = E.clamp(m.mood + (win ? T.GYM.mood : 2))
    train(g)
    const ups = E.gainParty(g, m, { exp: r.exp, bond: win ? T.GYM.bond : 1, str: win ? T.GYM.str : 0 })
    if (boss || r.first) E.log(m, `${win ? 'ชนะ' : 'แพ้'}หอคอยยิมชั้น ${floor}${r.first && boss ? ` ได้เข็มกลัด${G.GYMS[G.gymOf(floor)].name}!` : ''}`)
    if (win && boss) pk(g, r.first ? T.PACKS.gymFirst : T.PACKS.gymRematch, r.first ? 'ได้เข็มกลัดยิม' : 'ชนะบอสยิม')
    celebrateLevels(m, ups)
    out = r
  })
  return out
}

/** The pack to show next (rolled and saved on first sight), or null when none is left. */
export function gachaPeek(): ReturnType<typeof K.nextPack> {
  const box: { v: ReturnType<typeof K.nextPack> } = { v: null }
  store.update((g) => void (box.v = K.nextPack(g.trainer)))
  return box.v
}
/** Opens the pack shown: keep the partner, or swap it for coins. */
export function gachaTake(keep: boolean) {
  store.update((g) => void K.takePack(g, keep))
}

/** Pays out a finished battle royale match. */
export function royaleResult(mode: RY.RoyaleMode, place: number, kills: number, sec: number, found: { coins: number; candy: number }): RY.RoyaleReward | null {
  let out: RY.RoyaleReward | null = null
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    const r = RY.royaleReward(mode, place, kills, sec, found, m.lv, m.held)
    RY.applyRoyale(g.trainer, r)
    const C = T.ROYALE
    const cost = sec >= 10 ? 1 : 0
    m.energy = E.clamp(m.energy - C.energy * cost)
    m.hunger = E.clamp(m.hunger - C.hunger * cost)
    m.mood = E.clamp(m.mood + (place === 1 ? C.mood : 3) * cost)
    if (cost) train(g)
    const w = cost ? wishBonus(g, m, 'game') : { exp: 0, bond: 0 }
    const ups = E.gainParty(g, m, { exp: r.exp + w.exp, bond: r.bond + w.bond, str: r.str, sta: r.sta })
    E.log(m, `แบทเทิลรอยัล${C.modes[mode].name} อันดับ ${place}/${r.of} · ล้ม ${kills} ตัว`)
    celebrateLevels(m, ups)
    out = r
  })
  return out
}

/** Pays for a cleared tower-defense wave right away, so closing the game mid-run loses nothing. */
export function defenseWave(wave: number, key: 'def' | 'evo' = 'def'): DF.WaveReward | null {
  let out: DF.WaveReward | null = null
  store.update((g) => {
    const m = E.activeMon(g)
    const r = DF.waveReward(wave, m.lv, m.held)
    DF.applyWave(g.trainer, wave, r, key)
    if (r.packs) ui.toast(`🎴 ได้ซองการ์ด +${r.packs} · ${key === 'evo' ? 'ป้อมวิวัฒนาการ' : 'ป้องกันฐาน'}ด่าน ${wave}`)
    out = r
  })
  return out
}
/** Ends a tower-defense run: EXP and training for the partner, energy and food once per run. */
export function defenseEnd(waves: number, key: 'def' | 'evo' = 'def') {
  let out: ReturnType<typeof DF.endReward> | null = null
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    const r = DF.endReward(waves)
    const D = T.DEFENSE
    const s = (g.trainer.stats ??= {})
    s[key + 'Runs'] = (s[key + 'Runs'] ?? 0) + 1
    if (waves >= 1) {
      m.energy = E.clamp(m.energy - D.energy)
      m.hunger = E.clamp(m.hunger - D.hunger)
      m.mood = E.clamp(m.mood + D.mood)
      train(g)
      const w = wishBonus(g, m, 'game')
      const ups = E.gainParty(g, m, { exp: r.exp + w.exp, bond: r.bond + w.bond, str: r.str, sta: r.sta })
      E.log(m, `${key === 'evo' ? 'ป้อมวิวัฒนาการ' : 'ป้องกันฐาน'}ได้ ${waves} ด่าน`)
      celebrateLevels(m, ups)
    }
    out = r
  })
  return out
}

/** Buys card packs in the shop. */
export function buyPacks(n: 1 | 10) {
  let ok = false
  store.update((g) => void (ok = K.buyPacks(g.trainer, n)))
  return ok
}
/** Opens many packs in one go. */
export function gachaMany(n: number, sellR: boolean) {
  let out: K.Pulled[] = []
  store.update((g) => void (out = K.openMany(g, n, sellR)))
  return out
}

/** Puts a held item on a partner, or takes it off with ''. */
export function setHeld(monId: string, id: string) {
  store.update((g) => {
    const m = g.mons.find((x) => x.id === monId)
    if (m && E.setHeld(g, m, id)) beep(880, 0.06, 'sine', 0.04)
  })
}

/** The beaten boss's kind turns up to be caught. */
export function bossEncounter(spId: number) {
  store.update((g) => {
    E.seen(g.trainer, spId)
    g.trainer.wild.push(spId)
  })
}

export function punchResult(hits: number) {
  let text = ''
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    const P = T.PUNCH
    const k = m.buff > Date.now() ? P.buffMult : 1
    m.energy = E.clamp(m.energy - P.energy)
    m.hunger = E.clamp(m.hunger - P.hunger)
    m.mood = E.clamp(m.mood + P.mood)
    train(g)
    const str = Math.round(hits * P.strPerHit * k)
    const exp = Math.round(hits * P.expPerHit) + P.expBase
    const coins = Math.floor(hits / P.hitsPerCoin)
    g.trainer.coins += coins
    const ups = E.gainParty(g, m, { exp, bond: P.bond, str })
    E.log(m, `ชกกระสอบ ${hits} หมัด`)
    if (hits > 0 && Math.random() < T.PACKS.punch) pk(g, 1, 'ชกกระสอบ')
    text = `พลังหมัด +${str} · EXP +${exp} · เหรียญ +${coins}`
    ui.say(line('punchDone', m.bond))
    celebrateLevels(m, ups)
  })
  maybeGiveEgg()
  return text
}

/* ---------- town ---------- */
/** Lets time pass in the town; a toast when a pokemon asks to move in. */
export function townTick() {
  store.update((g) => {
    if (!g.trainer.town) return
    const before = g.trainer.town.visitors.length
    TW.tickTown(g)
    if (g.trainer.town.visitors.length > before) ui.toast('🏡 มีโปเกมอนอยากย้ายเข้าเมือง ไปดูที่แท็บเมือง')
  })
}
const town = (f: (g: Game, t: NonNullable<Game['trainer']['town']>) => unknown) => {
  let out: unknown
  store.update((g) => {
    const t = TW.ensureTown(g.trainer)
    TW.tickTown(g)
    out = f(g, t)
  })
  return out
}
export const townCollect = () => town((_, t) => TW.collect(t)) as TW.Cost
export const townAuto = () => town((g) => TW.autoAssign(g)) as number
export const townUnassignAll = () => town((g) => TW.workersOf(g).forEach(TW.unassign))
export const townAssign = (monId: string, id: TW.JobId) => town((g) => g.mons.some((m) => m.id === monId && TW.assign(g, m, id))) as boolean
export const townUnassign = (monId: string) => town((g) => g.mons.filter((m) => m.id === monId).forEach(TW.unassign))
export const townUpgrade = (which: 'axe' | 'pick') => town((_, t) => TW.upgradeTool(t, which)) as boolean
export const townPlace = (id: string, x: number, y: number) => town((_, t) => TW.place(t, id, x, y)) as boolean
export const townMove = (i: number, x: number, y: number) => town((_, t) => TW.move(t, i, x, y)) as boolean
export const townRemove = (i: number) => town((_, t) => TW.remove(t, i)) as boolean
export const townVisitor = (i: number, accept: boolean) => town((g) => TW.answerVisitor(g, i, accept)) as Mon | null

/** Why the active partner cannot clear a plot now, as a line it says; null if it can. */
export function townCanClear(): string | null {
  const m = active()
  if (!m) return null
  const why = E.canTrain(m)
  return why ? line(why, m.bond) : null
}
/** A plot cleared by the active partner: it pays the energy, gets a little EXP and punch power. */
export function townClear(zone: TW.Zone, i: number): TW.Cleared | null {
  let out: TW.Cleared | null = null
  store.update((g) => {
    const m = E.activeMon(g)
    E.tickMon(m)
    const r = TW.clearPlot(g, zone, i)
    if (!r) return
    const K = T.TOWN
    m.energy = E.clamp(m.energy - K.clearEnergy)
    m.hunger = E.clamp(m.hunger - K.clearHunger)
    m.mood = E.clamp(m.mood + 4)
    train(g)
    const ups = E.gainParty(g, m, { exp: 10 + i * 3, bond: 2, str: 3 })
    E.log(m, `เคลียร์${zone === 'forest' ? 'ป่า' : 'เหมืองหิน'} แปลงที่ ${i + 1}`)
    celebrateLevels(m, ups)
    out = r
  })
  return out
}
