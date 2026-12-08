// Every gameplay number lives here, so the game can be rebalanced in one place.

export const DECAY = {
  maxHours: 72,
  pcFactor: 0.5,
  awake: { hunger: 4, energy: -2.5, mood: 3, moodHungry: 7 },
  // sleep is the rest between sessions: a full recharge takes about 25 minutes
  asleep: { hunger: 2, energy: 240, mood: 1 },
  hungryBelow: 25,
  starvingBelow: 10,
  starvingBondPerHour: 1,
}

export const TRAIN_MIN = { energy: 15, hunger: 15 }

// Speed dials for everything the active partner earns (applied in gainParty).
export const RATE = { exp: 2, bond: 2 }

// Touch costs no energy, so its bond has a daily count (a generous one). Whatever costs energy has no daily limit.
export const PET = { mood: 5, exp: 1, bond: 4, bondPerDay: 60, maxPerDay: 90 }

// Playing with the partner on the home scene. Bond and EXP are paid up to the daily counts; mood always rises.
// A wish is something the partner asks for now and then; granting it in time pays the bonus.
export const PLAY = {
  stroke: { mood: 2, exp: 0.5, bond: 1, perDay: 120 },
  hug: { mood: 10, exp: 3, bond: 8, perDay: 15 },
  tickle: { mood: 3 },
  ball: { mood: 8, exp: 4, bond: 5, energy: 3, hunger: 2, perDay: Infinity, minEnergy: 8 },
  wish: { mood: 10, exp: 6, bond: 10, coins: 5, perDay: Infinity, everyMin: 4, lifeMin: 5, chance: 0.6 },
}

// meditation is the quick rest: every minute gives energy back
export const MED = { mind: 12, exp: 8, bond: 6, mood: 4, energy: 8, finishBond: 10, coins: 2, options: [1, 3, 5, 10] }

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
  // the field is full of coins, so several collected coins pay one real coin
  collectPerCoin: 5,
  coinValue: 1,
  coinsPerDay: 150,
  expPerMeter: 0.12,
  expMax: 60,
  staPerMeter: 0.03,
  staMax: 15,
  bond: 2,
  minMeters: 30,
  // feel of the game (logical pixels and seconds)
  // gravity and jump speeds are for a field of the base height; a taller screen scales both, so timing stays the same
  gravity: 1700,
  jumps: [640, 560, 480],
  speedStart: 185,
  speedMax: 430,
  accel: 4.5,
  pxPerMeter: 20,
  // lives: a hit costs one and makes the partner untouchable for a moment; a lost life grows back after regenSec without a hit
  lives: 3,
  // hearts picked up at full health stack above the three, up to livesMax; only the first three grow back
  livesMax: 5,
  // dash: collected coins charge a gauge; when it is full the dash button fires a short boost
  dashCoins: 90,
  dashSec: 2.5,
  invSec: 1.5,
  regenSec: 15,
  regenPerMeter: 0.02,
  // pick-ups: the bolt speeds the run up and smashes obstacles, the magnet pulls coins in, the heart gives a life back
  boostSec: 4,
  boostMult: 1.6,
  smashCoins: 3,
  magnetSec: 7,
  magnetRange: 140,
  itemEveryPx: [800, 1400],
  heartCoins: 5,
}

// Boss-fight minigame: the partner shoots up at a wild boss and dodges left and right.
// Punch power adds damage, stamina adds hearts, mind charges the special faster.
export const BOSS = {
  energy: 12,
  hunger: 6,
  mood: 8,
  // a lost fight costs only this share of the energy and hunger
  loseCost: 0.5,
  maxRank: 30,
  // player
  hearts: 3,
  heartsMax: 6,
  staLvPerHeart: 4,
  invSec: 1.4,
  regenSec: 14,
  moveSpeed: 900,
  fireEvery: 0.2,
  shotSpeed: 540,
  shotDmg: 10,
  dmgPerStrLv: 0.05,
  dmgPerLv: 0.01,
  // the species' own stats: attack (the better of the two) scales damage, speed the rate of fire, bulk gives a heart
  atkBase: 0.6,
  atkPer: 1 / 125,
  speBase: 0.85,
  spePer: 1 / 400,
  bulkForHeart: 90,
  // the boss's own bulk scales its HP
  bossBulkBase: 0.8,
  bossBulkPer: 1 / 300,
  chargePerHit: 2.2,
  chargePerMindLv: 0.06,
  specialDmg: 170,
  // the gauge keeps charging past full: at overMax the special is released at overDmg times the damage
  overMax: 200,
  overDmg: 2.4,
  // every dropEvery of its HP the boss lost, an energy orb falls: it charges the gauge and triples the shots for powerSec
  dropEvery: 0.12,
  orbCharge: 12,
  powerSec: 4,
  sideDmg: 0.3,
  dropSpeed: 115,
  // a heart falls at each new phase, and instead of every heartEvery-th orb
  heartEvery: 4,
  // boss
  hp: 1150,
  hpPerRank: 110,
  ratePerRank: 0.025,
  speedPerRank: 0.02,
  phases: [0.6, 0.3],
  // type match-up: damage multiplier when strong or weak against the boss
  strong: 1.6,
  weak: 0.65,
  // rewards
  winExp: 60,
  winExpPerRank: 15,
  loseExp: 18,
  winCoins: 25,
  winCoinsPerRank: 3,
  paidWinsPerDay: 5,
  str: 6,
  bond: 5,
  encounterChance: 0.35,
}

// Boxing camp: a partner that is not the active one trains there on its own while real time passes, app closed or not.
export const CAMP = {
  hours: [1, 4, 8],
  slots: 3,
  feePerHour: 15,
  expPerHour: 150,
  strPerHour: 40,
  staPerHour: 25,
  hungerPerHour: 6,
}

// Small games (memory cards, guess the shadow, fishing): cheap to play; their coins share one daily cap.
export const MINI = { coinsPerDay: 120 }
export const MEMORY = { energy: 4, hunger: 2, mood: 6, pairs: 8, seconds: 60, mindPerPair: 3, expPerPair: 3, coinsPerPair: 1, clearExp: 12, clearCoins: 4, secPerCoin: 6, bond: 3 }
export const SHADOW = { energy: 3, hunger: 2, mood: 5, rounds: 10, seconds: 6, mind: 2, exp: 3, coins: 1, perfectCoins: 5, bond: 3 }
// Fishing: wait for the bite, strike within biteSec, then keep the fish inside the zone until the line is in.
export const FISH = {
  energy: 5,
  hunger: 3,
  mood: 6,
  waitSec: [1.5, 4.5],
  biteSec: 0.9,
  zone: 0.3,
  fill: 0.17,
  drain: 0.2,
  start: 0.3,
  exp: 10,
  missExp: 2,
  bond: 3,
  monChance: 0.55,
  coinChance: 0.3,
  coins: [8, 20],
  items: ['pokeball', 'sweet', 'protein'],
}

// Rare candy: one level at once. Bought in the shop (price in items.ts), dropped by a beaten boss
// (always by a legendary one), and now and then by the small games.
export const CANDY = {
  bossChance: 0.25,
  bossChancePerRank: 0.01,
  memoryClear: 0.15,
  shadowPerfect: 0.25,
  // share of the item catches in fishing that are a candy
  fish: 0.2,
}

export const START ={ coins: 300, inv: { pokeball: 5, protein: 2, sweet: 2 } as Record<string, number> }

// Speed dials: FEED is what one meal gives; expToNext is the level curve (halved from 20 + lv² × 4 so levels come twice as fast).
export const FEED = { exp: 2, bond: 2 }
export const expToNext = (lv: number) => 10 + lv * lv * 2
export const statLevel = (x: number) => Math.floor(Math.sqrt(x / 10)) + 1
export const adoptLevel = (depth: number) => [5, 22, 36][depth] ?? 5
