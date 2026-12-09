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
export const RATE = { exp: 4, bond: 2 }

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
  coinsPerDay: 2000,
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
  dmgPerLv: 0.02,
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
  // each power-up picked up stays for the fight and stacks, up to upMax of a kind:
  // 'multi' adds a shot to the front row (each shot of a row of n does 1 / (1 + multiCut × (n - 1)) of the damage),
  // 'spread' adds a pair of slanted shots at sideDmg, 'rapid' cuts the time between shots, 'power' adds damage
  upMax: 5,
  multiCut: 0.3,
  sideDmg: 0.3,
  spreadAngle: 0.15,
  rapid: 0.87,
  powerUp: 0.2,
  dropSpeed: 115,
  // a heart falls at each new phase, and instead of every heartEvery-th orb
  heartEvery: 4,
  // boss
  hp: 1700,
  hpPerRank: 165,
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
  paidWinsPerDay: 50,
  str: 6,
  bond: 5,
  encounterChance: 0.35,
  // Arceus: turns up now and then instead of the boss, cannot be hurt and cannot be beaten.
  // The storm thickens with time and ends everything at endSec; what counts is how long the partner lasts.
  arceus: { chance: 0.1, expPerSec: 6, expMaxSec: 60, candySec: 20, endSec: 60, dropEvery: 6, str: 4, bond: 3 },
}

// What a high level is good for besides damage in the boss fight: more coins (work, boss wins, the tap game)
// and better odds on drops (items at work, the boss's rare candy), per level of the partner that earns them.
export const LEVEL = { coins: 0.01, drop: 0.004 }
// Held items: one per partner, put on from its card in the party screen.
// power: damage (boss and battles); heart: +1 heart at the boss, HP in battles; claw: rate of fire at the boss;
// coin: coins that partner brings in; egg: the EXP it gains itself.
export const HELD = { power: 1.15, heartHp: 1.2, hearts: 1, claw: 1.12, coin: 1.2, egg: 1.2 }
export const levelCoins = (lv: number, held?: string) => (1 + lv * LEVEL.coins) * (held === 'amulet-coin' ? HELD.coin : 1)

// Card packs: perDay free ones a day, stacking with no limit (max), and more sold in the shop at price each (ten for price10). bonus multiplies damage (boss and battles) and battle HP.
// Every `pity`-th pack in a row without an SR or better is an SR. sell is the coins for a partner not kept.
export const GACHA = {
  perDay: 5,
  max: Infinity,
  price: 100,
  price10: 900,
  sr: 0.17,
  ssr: 0.03,
  pity: 5,
  bonus: { R: 1, SR: 1.1, SSR: 1.2 },
  sell: { R: 15, SR: 60, SSR: 200 },
}
export const rarBonus = (rar?: 'R' | 'SR' | 'SSR') => GACHA.bonus[rar ?? 'R']
export const RAR_MARK = { R: '', SR: ' ★', SSR: ' 👑' }

// Gym battles (rock-paper-scissors). A round's damage is base × the attacker's power × type ÷ the defender's bulk.
export const GYM = {
  energy: 10,
  hunger: 5,
  mood: 8,
  team: 3,
  base: 28,
  hp: 50,
  hpPerStat: 0.6,
  hpPerLv: 2.5,
  powPerLv: 0.04,
  perStrLv: 0.03,
  perStaLv: 0.02,
  special: 2.2,
  clash: 0.6,
  counter: 0.5,
  guardedSpecial: 0.5,
  charge: 60,
  chargeHit: 0.4,
  chargeDraw: 35,
  // the first gym's first fighter is level lv; every gym after it is lvPerGym higher
  lv: 10,
  lvPerGym: 6,
  exp: 60,
  expPerGym: 30,
  loseExp: 0.3,
  coins: 100,
  coinsPerGym: 50,
  // a gym already beaten pays this share of its coins, once a day
  rematch: 0.25,
  str: 5,
  bond: 5,
}

// Boxing camp: a partner that is not the active one trains there on its own while real time passes, app closed or not.
export const CAMP = {
  hours: [1, 4, 8],
  slots: 3,
  feePerHour: 0,
  expPerHour: 400,
  strPerHour: 40,
  staPerHour: 25,
  hungerPerHour: 6,
}

// Work: like the camp, but it pays coins and some EXP, and each full hour may turn up an item ('stone' = a random stone).
export const WORK = {
  hours: [1, 4, 8],
  slots: 3,
  feePerHour: 0,
  coinsPerHour: 60,
  expPerHour: 150,
  hungerPerHour: 6,
  itemChance: 0.8,
  table: { sweet: 4, pokeball: 4, protein: 3, greatball: 2, 'rare-candy': 4, stone: 0.5 } as Record<string, number>,
  stones: ['fire-stone', 'water-stone', 'thunder-stone', 'leaf-stone', 'moon-stone', 'sun-stone'],
}

// Small games (memory cards, guess the shadow, fishing): cheap to play; their coins share one daily cap.
export const MINI = { coinsPerDay: 1500 }
export const MEMORY = { energy: 4, hunger: 2, mood: 6, pairs: 8, seconds: 60, mindPerPair: 3, expPerPair: 3, coinsPerPair: 1, clearExp: 12, clearCoins: 4, secPerCoin: 6, bond: 3 }
export const SHADOW = { energy: 3, hunger: 2, mood: 5, rounds: 10, seconds: 6, mind: 2, exp: 3, coins: 1, perfectCoins: 5, bond: 3, candyFrom: 8 }
// Fishing: wait for the bite, strike within biteSec, then keep the fish inside the zone until the line is in.
export const FISH = {
  energy: 5,
  hunger: 3,
  mood: 6,
  waitSec: [1.5, 4.5],
  biteSec: 1.6,
  zone: 0.4,
  fill: 0.26,
  drain: 0.1,
  start: 0.45,
  // how much of a catch's extra pull is felt (1 = all of it)
  fightEase: 0.5,
  exp: 10,
  missExp: 2,
  bond: 3,
  monChance: 0.55,
  coinChance: 0.3,
  coins: [8, 20],
  items: ['pokeball', 'sweet', 'protein'],
}

// Rare candy: one level at once. Bought in the shop (price in items.ts), dropped by a beaten boss
// (always by a legendary one), now and then by the small games, and always by a shadow quiz of SHADOW.candyFrom right or more.
export const CANDY = {
  bossChance: 0.5,
  bossChancePerRank: 0.01,
  memoryClear: 0.4,
  // share of the item catches in fishing that are a candy
  fish: 0.4,
}

// Tap game: partners pop out of the nine holes; tap them before they duck. A Voltorb costs points and time.
export const WHACK = { energy: 4, hunger: 2, mood: 6, seconds: 30, showSec: [1.1, 0.55], gapSec: [0.55, 0.25], bombChance: 0.18, bombSec: 3, hitsPerCoin: 2, exp: 1, str: 1, bond: 3, bondFrom: 8, candyFrom: 22, candyChance: 0.6 }

// Black Pikachu: a one-off special partner, outside the dex. It is Pikachu's sprite recoloured, with its own stats,
// given once for a win over a boss when boss level `rank` + 1 (or a higher one) is already open.
export const BLACK_PIKA = { id: 10025, rank: 9, lv: 25 }

export const START ={ coins: 300, inv: { pokeball: 5, protein: 2, sweet: 2 } as Record<string, number> }

// Speed dials: FEED is what one meal gives; expToNext is the level curve (halved from 20 + lv² × 4 so levels come twice as fast).
export const FEED = { exp: 2, bond: 2 }
export const expToNext = (lv: number) => 10 + lv * lv * 2
export const statLevel = (x: number) => Math.floor(Math.sqrt(x / 10)) + 1
export const adoptLevel = (depth: number) => [5, 22, 36][depth] ?? 5

// Battle royale: the partner drops into an arena with rival partners; the safe zone shrinks in stages and the last one standing wins.
// Every kill, crate and level-up inside a match makes the partner stronger for that match only. Rewards have no daily cap.
export const ROYALE = {
  energy: 15,
  hunger: 8,
  mood: 10,
  modes: {
    // size: arena side in px; stages: [wait seconds, shrink seconds, radius after it as a share of the start radius]
    normal: { name: 'ปกติ', rivals: 29, size: 2800, crates: 120, place: 1, stages: [[60, 40, 0.6], [50, 35, 0.4], [45, 30, 0.25], [35, 25, 0.14], [25, 20, 0.06], [15, 15, 0]] },
    long: { name: 'มาราธอน', rivals: 59, size: 4000, crates: 260, place: 2, stages: [[90, 50, 0.7], [80, 45, 0.5], [70, 40, 0.35], [60, 35, 0.23], [50, 30, 0.14], [40, 25, 0.07], [30, 20, 0.03], [20, 15, 0]] },
  } as Record<'normal' | 'long', { name: string; rivals: number; size: number; crates: number; place: number; stages: [number, number, number][] }>,
  // the zone's damage per second, as a share of max HP, stage by stage (the last value repeats)
  zoneDps: [0.03, 0.05, 0.08, 0.12, 0.18, 0.25, 0.35, 0.5],
  // fighters: HP, damage, rate of fire, speed from the species' stats and level
  hp: 100,
  hpPerBulk: 0.6,
  hpPerLv: 3,
  dmg: 7,
  dmgPerAtk: 0.045,
  dmgPerLv: 0.15,
  fireEvery: 0.55,
  spePer: 1 / 220,
  speed: 120,
  speedPerSpe: 0.35,
  range: 230,
  shotSpeed: 420,
  // rivals hurt each other for only this share of the damage, so the field thins out with the zone, not all at once
  rivalVsRival: 0.12,
  // share of rivals that go after other rivals; the rest only fight the partner, or back when hit
  wildShare: 0.15,
  // the partner's own edge, on top of its training: str adds damage, sta adds HP
  heroHp: 1.5,
  heroDmg: 1.15,
  // rivals still standing grow this much stronger each time the zone closes in
  rivalPerStage: 0.15,
  perStrLv: 0.05,
  perStaLv: 0.05,
  regenAfter: 4,
  regen: 0.03,
  // rivals' levels around the partner's
  rivalLv: [0.7, 1.15],
  // in-match levels: the EXP needed is xpBase + lv × xpPerLv
  xpBase: 10,
  xpPerLv: 7,
  xpKill: 10,
  xpCrate: 4,
  // what a crate or a fallen rival drops
  crateHp: 30,
  heal: 0.35,
  coinBag: [5, 15],
  candyCrate: 0.04,
  candyKill: 0.05,
  // rewards
  expBase: 30,
  expKill: 12,
  expPerSec: 0.3,
  expMaxSec: 900,
  coinsKill: 20,
  // placement bonus: [best place, coins, candies, card packs], the first that fits, times the mode's `place`
  placing: [
    [1, 600, 5, 3],
    [3, 250, 2, 1],
    [10, 100, 1, 0],
    [Infinity, 20, 0, 0],
  ] as [number, number, number, number][],
  killsPerCandy: 4,
  str: 6,
  sta: 6,
  bond: 6,
}

// Free card packs handed out around the app, on top of the daily ones and the shop.
export const PACKS = {
  // the first training of the day
  daily: 2,
  // meditation of medMin minutes or more
  medMin: 5,
  // walking or running: one per walkPer minutes, walkMax at most
  walkPer: 15,
  walkMax: 4,
  // chance after a punching-bag round
  punch: 0.3,
  // coin run: one from runnerFrom metres, one more every runnerPer metres, runnerMax at most
  runnerFrom: 300,
  runnerPer: 1000,
  runnerMax: 3,
  boss: 1,
  bossLegend: 2,
  arceusSec: 20,
  gymFirst: 3,
  gymRematch: 1,
  memoryClear: 1,
  shadowFrom: 8,
  fish: 0.25,
  whackFrom: 22,
  // real workout, by tier
  workout: [1, 1, 2, 3],
  // boxing camp and work: one per campPer full hours away
  campPer: 4,
  egg: 2,
  wish: 0.15,
  // battle royale: one more pack for every royaleKills kills
  royaleKills: 5,
}

// Town: clear the land by hand, then send partners to work it while real time passes, and build with what they bring in.
export const TOWN = {
  // clearing a plot: the active partner's energy and hunger, and the damage of one tap
  clearEnergy: 8,
  clearHunger: 4,
  tapDmg: 10,
  perStrLv: 0.1,
  perLv: 0.02,
  // a tap in the sweet spot of the ring
  sweet: 3,
  // the partner's own type fits the land (grass in the forest; rock, ground or fighting in the quarry)
  typeFit: 1.3,
  // tool damage by tool level 1..3
  tool: [1, 1.6, 2.4],
  // tool upgrades: cost of level 2 and level 3
  toolCost: [
    { wood: 30, stone: 30 },
    { wood: 60, stone: 60, brick: 20 },
  ] as Record<string, number>[],
  plots: 9,
  plotHp: 100,
  plotHpPer: 60,
  quarryHp: 1.5,
  // tool level a plot needs, by plot number
  plotTool: [1, 1, 1, 2, 2, 2, 3, 3, 3],
  plotYield: 15,
  plotYieldPer: 3,
  // forest plots cleared before the quarry opens
  quarryAfter: 3,
  // something hidden under a cleared plot: chance, then the weights of what it is
  findChance: 0.6,
  finds: { res: 40, coins: 25, pack: 15, candy: 10, egg: 10 } as Record<string, number>,
  findCoins: [50, 150],
  // work: produce per worker per hour; level adds a little, SR/SSR cards their bonus
  element: 20,
  universal: 8,
  normalBonus: 1.25,
  perWorkerLv: 0.01,
  // haulers speed up every job, waterers the logging; the kiln makes bricks out of 2 stone each
  haul: 0.1,
  water: 0.15,
  kiln: 8,
  kilnStone: 2,
  // the kiln never takes the stone stock below this, so there is always some left to build with
  kilnKeep: 50,
  // what waits at a job site stops growing after this many hours: come back and collect
  capHours: 12,
  // workers live in houses: this many with no house at all
  baseWorkers: 4,
  // pokemon moving in: chance per hour for each habitat built, at most moveMax per hour, and pending at most
  movePerHabitat: 0.15,
  moveMax: 0.8,
  movePending: 3,
  grid: { w: 8, h: 10 },
  ranks: [
    [0, 'หมู่บ้าน'],
    [50, 'ตำบล'],
    [150, 'เมือง'],
    [350, 'นคร'],
    [700, 'อาณาจักร'],
  ] as [number, string][],
  plotScore: 5,
}
