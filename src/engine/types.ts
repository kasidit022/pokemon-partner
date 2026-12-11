export type TypeName = string

export type Evo = {
  to: number
  kind: 'level' | 'item' | 'trade' | 'friend'
  level?: number
  item?: string
  held?: string
  time?: 'day' | 'night'
  phys?: number
}

export type Species = {
  id: number
  en: string
  ja: string
  genus: string
  types: TypeName[]
  stats: Record<'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe', number>
  capture: number
  from: number | null
  chain: number
  baby: boolean
  legend: boolean
  evos: Evo[]
}

export type Rar = 'R' | 'SR' | 'SSR' | 'UR' | 'LEG'

export type Activity = { type: 'med' | 'walk' | 'run'; start: number; dur?: number }

export type LogLine = { t: number; x: string }

export type WishKind = 'pet' | 'stroke' | 'hug' | 'feed' | 'ball' | 'game'

export type Mon = {
  id: string
  sp: number
  nick: string
  shiny: boolean
  lv: number
  exp: number
  bond: number
  hunger: number
  energy: number
  mood: number
  sleeping: boolean
  str: number
  sta: number
  mind: number
  pets: { d: string; n: number }
  /** Play on the home scene, counted for day `d`. */
  play: { d: string; strokes: number; hugs: number; balls: number; wishes: number }
  /** What the partner is asking for, until `until`; `wishNext` is the earliest time of the next one. */
  wish: { k: WishKind; until: number } | null
  wishNext: number
  last: number
  caught: number
  fav: boolean
  loc: 'party' | 'pc'
  act: Activity | null
  buff: number
  /** Away since `start`, for `hours`: at the boxing camp, or at work when `kind` says so. */
  camp: { start: number; hours: number; kind?: 'work' } | null
  /** Rarity from a card pack: SR and up have better stats; UR and LEG come at full level and stats, in special colours. None means R. */
  rar?: Exclude<Rar, 'R'>
  /** The town job it works at, if any. */
  job?: string
  /** The held item it wears, if any. */
  held?: string
  log: LogLine[]
}

export type Egg = { sp: number; need: number; got: number; shiny: boolean }

export type Trainer = {
  name: string
  active: string
  coins: number
  inv: Record<string, number>
  streak: { d: string; n: number }
  created: number
  free: boolean
  sound: boolean
  seen: number[]
  eggs: Egg[]
  eggStreak: number
  wild: number[]
  /** Real-workout bonus: claims made on day `d`, and keys of workouts already claimed. */
  fit: { d: string; n: number; keys: string[] }
  /** Coin-run minigame: coins paid out on day `d`, and the best distance in metres. */
  runner: { d: string; coins: number; best: number }
  /** Boss fights: wins paid in coins on day `d`, all wins, and the rank the next boss has. */
  boss: { d: string; n: number; wins: number; rank: number; arc?: number }
  /** Small games: coins paid out on day `d` (one cap for all of them), and the best shadow-quiz score. */
  mini: { d: string; coins: number; best: number }
  /** EXP share: the whole party gets the EXP the active partner earns. */
  share: boolean
  /** The black Pikachu has been given. */
  black?: boolean
  /** The gym tower: the highest floor cleared (floors are climbed in order), bosses beaten, and an old field. */
  gym?: { badges: number; d: string; floor?: number }
  /** Card packs: the day they were last counted, how many wait, packs since the last SR or better, and what the next one holds. */
  gacha?: { d: string; packs: number; pity: number; bonus?: string; next?: { sp: number; rar: Rar; shiny: boolean }; /** packs since the last SSR+, UR+ and LEG, for their guarantees */ pt?: { ssr: number; ur: number; leg: number } }
  /** The town: cleared plots, stock, what waits at each job site, tools, buildings and pokemon asking to move in. */
  town?: Town
  /** Counters and records for the statistics card. */
  stats?: Record<string, number>
}

export type Res = 'wood' | 'stone' | 'brick'
export type Placed = { id: string; x: number; y: number }
export type Town = {
  forest: number[]
  quarry: number[]
  stock: Record<Res, number>
  buf: Record<string, number>
  last: number
  tools: { axe: number; pick: number }
  built: Placed[]
  visitors: { sp: number; why: string }[]
  visitAt: number
}

export type Game = { v: 1; trainer: Trainer; mons: Mon[]; saved: number }
