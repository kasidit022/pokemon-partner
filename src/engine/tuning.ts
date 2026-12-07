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

export const PET = { mood: 5, exp: 1, bond: 4, bondPerDay: 20, maxPerDay: 30 }

export const MED = { mind: 12, exp: 8, bond: 6, mood: 4, energy: 2, finishBond: 10, coins: 2, options: [1, 3, 5, 10] }

export const PUNCH = { seconds: 15, strPerHit: 0.6, expPerHit: 0.35, expBase: 5, bond: 6, energy: 12, hunger: 8, mood: 5, hitsPerCoin: 5, buffMult: 1.5 }

export const WALK = {
  maxMinutes: 120,
  walk: { sta: 6, str: 0, exp: 5, bond: 4, energy: 0.7, hunger: 0.5, mood: 1, coins: 2 },
  run: { sta: 10, str: 2, exp: 8, bond: 4, energy: 1.4, hunger: 0.8, mood: 1, coins: 3 },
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

// Real-workout bonus (screenshot of a Fitness / Strava summary). points = kcal × pointsPerKcal + minutes × pointsPerMin.
// Each tier: reward rolls, egg chance, and the weights of what one roll can give ('coins' = jackpot, 'stone' = random stone).
export const FIT = {
  perDay: 2,
  minMinutes: 5,
  maxMinutes: 600,
  maxKcal: 5000,
  kcalPerMinGuess: 6,
  remember: 120,
  pointsPerKcal: 0.6,
  pointsPerMin: 2,
  expPerPoint: 0.8,
  coinsPerPoint: 0.2,
  bondPerMin: 1,
  bondMax: 80,
  staPerMin: 3,
  strPerMinRun: 0.5,
  strPerMinOther: 1.5,
  jackpot: 60,
  tiers: [
    { from: 0, name: 'ขยับตัวเบาๆ', rolls: 1, egg: 0, table: { sweet: 5, pokeball: 4, protein: 2, coins: 1 } },
    { from: 100, name: 'ออกกำลังดี', rolls: 1, egg: 0.03, table: { sweet: 4, pokeball: 4, protein: 3, greatball: 2, coins: 2 } },
    { from: 200, name: 'ยอดเยี่ยม', rolls: 2, egg: 0.1, table: { protein: 4, pokeball: 3, greatball: 4, coins: 3, stone: 1.5 } },
    { from: 350, name: 'สุดยอด!', rolls: 3, egg: 0.25, table: { protein: 3, greatball: 5, coins: 4, stone: 3, 'link-cable': 1 } },
  ] as { from: number; name: string; rolls: number; egg: number; table: Record<string, number> }[],
}

// Coin-run minigame. Each run costs energy and hunger, and coins from it are capped per day,
// so it stays a side activity next to real training.
export const RUNNER = {
  energy: 8,
  hunger: 4,
  mood: 6,
  coinValue: 1,
  coinsPerDay: 150,
  expPerMeter: 0.12,
  expMax: 60,
  staPerMeter: 0.03,
  staMax: 15,
  bond: 2,
  minMeters: 30,
  // feel of the game (logical pixels and seconds)
  gravity: 1900,
  jump: 600,
  doubleJump: 470,
  speedStart: 185,
  speedMax: 430,
  accel: 4.5,
  pxPerMeter: 20,
}

export const START ={ coins: 300, inv: { pokeball: 5, protein: 2, sweet: 2 } as Record<string, number> }

// Speed dials: FEED is what one meal gives; expToNext is the level curve (halved from 20 + lv² × 4 so levels come twice as fast).
export const FEED = { exp: 2, bond: 2 }
export const expToNext = (lv: number) => 10 + lv * lv * 2
export const statLevel = (x: number) => Math.floor(Math.sqrt(x / 10)) + 1
export const adoptLevel = (depth: number) => [5, 22, 36][depth] ?? 5
