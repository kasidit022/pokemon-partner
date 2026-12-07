import { store, ui } from './store'
import * as E from './engine/engine'
import * as T from './engine/tuning'
import * as W from './engine/workout'
import * as R from './engine/runner'
import { item } from './engine/items'
import { line, TYPE_FX } from './engine/lines'
import { beep, chime } from './media'
import type { Mon } from './engine/types'

const active = () => {
  const g = store.get()
  return g ? E.activeMon(g) : null
}
const typeFx = (m: Mon) => TYPE_FX[E.sp(m.sp).types[0]] ?? TYPE_FX.normal

function celebrateLevels(m: Mon, ups: number) {
  if (ups <= 0) return
  E.log(m, `เลเวลอัปเป็น ${m.lv}`)
  setTimeout(() => {
    ui.anim('lvup', 1200)
    ui.say(`${line('up', m.bond)} Lv.${m.lv}`)
    ui.fx('★', '#ffc93c', 6)
    chime([660, 880, 1046])
  }, 900)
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
    if (m.pets.n > T.PET.maxPerDay) {
      ui.say(line('petmax', m.bond))
      return
    }
    m.mood = E.clamp(m.mood + T.PET.mood)
    const ups = E.gain(m, { exp: T.PET.exp, bond: m.pets.n <= T.PET.bondPerDay ? T.PET.bond : 0 })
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
    const ups = E.gain(m, { exp: T.FEED.exp, bond: T.FEED.bond })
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
      E.trained(g.trainer)
      g.trainer.coins += min * M.coins
      const ups = E.gain(m, { exp: min * M.exp, bond: min * M.bond + (full ? M.finishBond : 0), mind: min * M.mind })
      E.log(m, `นั่งสมาธิ ${min} นาที${full ? '' : ' (หยุดก่อน)'}`)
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
      E.trained(g.trainer)
      g.trainer.coins += min * W.coins
      const ups = E.gain(m, { exp: min * W.exp, bond: min * W.bond, sta: min * W.sta, str: min * W.str })
      E.log(m, `${run ? 'วิ่ง' : 'เดิน'} ${min} นาที`)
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
    E.trained(g.trainer)
    m.mood = E.clamp(m.mood + 10)
    const ups = E.gain(m, { exp: reward.exp, bond: reward.bond, sta: reward.sta, str: reward.str })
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
    const ups = E.gain(m, { exp: r.exp, bond: r.bond, sta: r.sta })
    E.log(m, `มินิเกมวิ่ง ${Math.floor(meters)} ม. · เก็บ ${collected} เหรียญ`)
    celebrateLevels(m, ups)
    out = r
  })
  return out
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
    E.trained(g.trainer)
    const str = Math.round(hits * P.strPerHit * k)
    const exp = Math.round(hits * P.expPerHit) + P.expBase
    const coins = Math.floor(hits / P.hitsPerCoin)
    g.trainer.coins += coins
    const ups = E.gain(m, { exp, bond: P.bond, str })
    E.log(m, `ชกกระสอบ ${hits} หมัด`)
    text = `พลังหมัด +${str} · EXP +${exp} · เหรียญ +${coins}`
    ui.say(line('punchDone', m.bond))
    celebrateLevels(m, ups)
  })
  maybeGiveEgg()
  return text
}
