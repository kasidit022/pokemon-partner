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

export type Activity = { type: 'med' | 'walk' | 'run'; start: number; dur?: number }

export type LogLine = { t: number; x: string }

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
  last: number
  caught: number
  fav: boolean
  loc: 'party' | 'pc'
  act: Activity | null
  buff: number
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
}

export type Game = { v: 1; trainer: Trainer; mons: Mon[]; saved: number }
