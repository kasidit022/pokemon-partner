import { WARM_LINES_BOND } from './tuning'
import type { WishKind } from './types'

// Two sets per event: [normal, warm (bond >= WARM_LINES_BOND)]
const L: Record<string, [string[], string[]]> = {
  pet: [['...!?', '(ถอยไปนิดนึง)', 'ก็...ไม่ได้แย่นะ', 'อืม'], ['ฮิฮิ ชอบ!', 'ลูบอีกนะ~', 'มืออุ่นจัง', 'อยู่ด้วยกันแบบนี้แหละดี']],
  petmax: [['พอแล้วน่า'], ['วันนี้ลูบจนหัวเงาแล้ว 555']],
  full: [['ไม่เอาแล้ว อิ่ม!'], ['อิ่มแปล้ แต่ขอบคุณนะ']],
  eat: [['งั่มๆ', 'อร่อย'], ['อร่อยที่สุดเลย!', 'ทำให้กินทุกวันได้ไหม']],
  tired: [['เหนื่อย... ขอพักก่อน'], ['วันนี้ไม่ไหวแล้ว พักด้วยกันนะ']],
  hungry: [['หิว... ไม่มีแรง'], ['ขอข้าวก่อนนะ แล้วค่อยลุย!']],
  sleep: [['zzz...'], ['ฝันดีนะ...']],
  wake: [['หาว~'], ['อรุณสวัสดิ์! วันนี้ลุยอะไรดี']],
  medStart: [['หายใจเข้าลึกๆ...'], ['หายใจไปพร้อมกันนะ']],
  medDone: [['ใจสงบขึ้นนิดนึง'], ['หายใจพร้อมกันแบบนี้ ชอบจัง']],
  punchDone: [['เหนื่อยแต่สนุก!'], ['หมัดเราแรงขึ้นทุกวันเลยนะ!']],
  walkStart: [['ไปกัน!'], ['ไปไหนก็ไปด้วยกัน!']],
  walkDone: [['ไปมาแล้ว!'], ['วันนี้เดินด้วยกันสนุกมาก']],
  idle: [['...', 'มองอะไรอยู่?', 'อยากทำอะไรดี'], ['อยู่ตรงนี้นะ', 'วันนี้เป็นไงบ้าง', 'ไปซ้อมกันไหม!', 'ชอบเวลาที่อยู่ด้วยกัน']],
  sad: [['...(งอน)', 'หิวอะ'], ['เหงานะ ไม่มาเล่นด้วยเลย', 'ขอกอดหน่อย']],
  up: [['เลเวลอัป!'], ['เราเก่งขึ้นด้วยกันแล้ว!']],
  miss: [['อ้าว มาแล้ว'], ['คิดถึงสุดๆ!']],
  hello: [['สวัสดี'], ['ดีใจที่เจอนะ!']],
  busy: [['กำลังทำอย่างอื่นอยู่'], ['เดี๋ยวก่อนนะ ทำอันนี้อยู่']],
  stroke: [['...ก็สบายดี', 'ตรงนั้นแหละ', 'อืมม'], ['ฟินนน~', 'ตรงนั้นแหละ ใช่เลย', 'อย่าหยุดนะ']],
  hug: [['อ...อึดอัด', '(ตัวแข็งทื่อ)', 'ก็...อุ่นดี'], ['กอดแน่นๆ เลย!', 'อุ่นจัง ไม่ปล่อยนะ', 'ชอบที่สุดเลย']],
  tickle: [['จั๊กจี้! หยุดน้า', 'ฮ่าๆ พอแล้ว'], ['คิกๆๆ จั๊กจี้!', 'ฮ่าๆๆ แกล้งกันนี่นา']],
  ballGo: [['บอล!', 'เดี๋ยวไปเก็บให้'], ['บอลๆๆ! ของเรา!', 'ดูนะ จะวิ่งให้ไวเลย']],
  ballDone: [['เก็บมาแล้ว', 'เอาอีกไหม'], ['ได้แล้ว! โยนอีกๆ', 'เก่งไหมล่ะ!']],
  wishDone: [['...ขอบใจนะ', 'รู้ใจเหมือนกันนี่'], ['รู้ใจที่สุดเลย!', 'เย้ ได้ตามที่อยากเลย!']],
  joined: [['...ฝากตัวด้วย'], ['ไปด้วยกัน!']],
}

// What the partner asks for: [short label on the scene, what it says when the wish comes up]
export const WISH: Record<WishKind, [string, string]> = {
  pet: ['อยากให้ลูบหัว', 'นี่ๆ ลูบหัวหน่อยสิ'],
  stroke: ['อยากให้ลูบตัว (ถูไปมา)', 'เกาหลังให้หน่อยได้ไหม'],
  hug: ['อยากให้กอด (กดค้าง)', 'ขอกอดหน่อยนะ'],
  feed: ['อยากกินอะไรหน่อย', 'ท้องร้องแล้ว มีอะไรกินไหม'],
  ball: ['อยากเล่นบอล', 'โยนบอลให้หน่อย!'],
  game: ['อยากเล่นมินิเกม', 'ไปเล่นมินิเกมกันเถอะ!'],
}

export function line(key: string, bond: number) {
  const set = L[key] ?? L.idle
  const arr = set[bond >= WARM_LINES_BOND ? 1 : 0]
  return arr[Math.floor(Math.random() * arr.length)]
}

// Particle glyph and colour by primary type
export const TYPE_FX: Record<string, [string, string]> = {
  fire: ['✦', '#ff7a2f'],
  water: ['○', '#4aa8ff'],
  electric: ['ϟ', '#ffd21f'],
  grass: ['❦', '#4cbf6a'],
  ghost: ['∿', '#9a6cff'],
  psychic: ['✧', '#ff6fb5'],
  ice: ['❄', '#8fe3ff'],
  poison: ['●', '#b45cd6'],
  dragon: ['✦', '#6d7bff'],
  dark: ['✦', '#6b5a7a'],
  fairy: ['✿', '#ff9ad1'],
  bug: ['•', '#9ccc3a'],
  rock: ['◆', '#b8a06a'],
  ground: ['◆', '#d0a45c'],
  steel: ['◇', '#a8b4c4'],
  flying: ['〰', '#8fb6ff'],
  fighting: ['!', '#e0533a'],
  normal: ['♥', '#ff5a7a'],
}

export const TYPE_TH: Record<string, string> = {
  normal: 'นอร์มอล', fire: 'ไฟ', water: 'น้ำ', electric: 'ไฟฟ้า', grass: 'หญ้า', ice: 'น้ำแข็ง', fighting: 'ต่อสู้', poison: 'พิษ', ground: 'ดิน', flying: 'บิน', psychic: 'พลังจิต', bug: 'แมลง', rock: 'หิน', ghost: 'ผี', dragon: 'มังกร', dark: 'ความมืด', steel: 'เหล็ก', fairy: 'แฟรี่',
}

export const TYPE_COLOR: Record<string, string> = {
  normal: '#a8a77a', fire: '#ee8130', water: '#6390f0', electric: '#e5b800', grass: '#5fb944', ice: '#56c8c4', fighting: '#c22e28', poison: '#a33ea1', ground: '#d2a64a', flying: '#8e7ce8', psychic: '#f95587', bug: '#94a81a', rock: '#b6a136', ghost: '#735797', dragon: '#6f35fc', dark: '#705746', steel: '#8f8fae', fairy: '#e083b6',
}
