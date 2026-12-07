// Every gameplay number lives here, so the game can be rebalanced in one place.

export const DECAY = {
  maxHours: 72,
  pcFactor: 0.5,
  awake: { hunger: 4, energy: -2.5, mood: 3, moodHungry: 7 },
  asleep: { hunger: 2, energy: 22, mood: 1 },
  hungryBelow: 25,
  starvingBelow: 10,
  starvingBondPerHour: 1,
}

export const TRAIN_MIN = { energy: 15, hunger: 15 }

export const PET = { mood: 5, exp: 1, bond: 2, bondPerDay: 20, maxPerDay: 30 }

export const MED = { mind: 12, exp: 8, bond: 3, mood: 4, energy: 2, finishBond: 5, coins: 2, options: [1, 3, 5, 10] }

export const PUNCH = { seconds: 15, strPerHit: 0.6, expPerHit: 0.35, expBase: 5, bond: 3, energy: 12, hunger: 8, mood: 5, hitsPerCoin: 5, buffMult: 1.5 }

export const WALK = {
  maxMinutes: 120,
  walk: { sta: 6, str: 0, exp: 5, bond: 2, energy: 0.7, hunger: 0.5, mood: 1, coins: 2 },
  run: { sta: 10, str: 2, exp: 8, bond: 2, energy: 1.4, hunger: 0.8, mood: 1, coins: 3 },
  encounterEveryMin: 10,
  encounterChance: 0.75,
}

export const FEED_FULL = 95

export const BOND_TIERS: [number, string][] = [
  [0, 'แปลกหน้า'],
  [50, 'เริ่มคุ้น'],
  [150, 'เพื่อนกัน'],
  [350, 'สนิทกัน'],
  [700, 'คู่หู'],
  [1200, 'คู่หูชั่วชีวิต'],
]
export const BOND_MAX = 1500
export const FRIEND_EVOLVE_BOND = 350
export const WARM_LINES_BOND = 350

export const SHINY_ODDS = 1 / 512
export const EGG_EVERY_STREAK = 7
export const EGG_MINUTES = 60
export const PARTY_MAX = 6

export const START = { coins: 300, inv: { pokeball: 5, protein: 2, sweet: 2 } as Record<string, number> }

export const expToNext = (lv: number) => 20 + lv * lv * 4
export const statLevel = (x: number) => Math.floor(Math.sqrt(x / 10)) + 1
export const adoptLevel = (depth: number) => [5, 22, 36][depth] ?? 5
