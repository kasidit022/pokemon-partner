export type Food = { h: number; m: number; buff?: boolean }
export type Item = { id: string; name: string; price: number; desc: string; food?: Food; ball?: number; free?: boolean; group: 'food' | 'ball' | 'boost' | 'held' | 'evo' }

export const ITEMS: Item[] = [
  { id: 'berry', name: 'เบอร์รี่', price: 0, free: true, group: 'food', desc: 'อิ่ม +15 · อารมณ์ +6 (ไม่จำกัด)', food: { h: 15, m: 6 } },
  { id: 'onigiri', name: 'ข้าวปั้น', price: 0, free: true, group: 'food', desc: 'อิ่ม +35 · อารมณ์ +3 (ไม่จำกัด)', food: { h: 35, m: 3 } },
  { id: 'protein', name: 'สเต๊กโปรตีน', price: 20, group: 'food', desc: 'อิ่ม +30 · ชกได้พลังหมัด ×1.5 นาน 1 ชม.', food: { h: 30, m: 2, buff: true } },
  { id: 'sweet', name: 'ขนมหวาน', price: 15, group: 'food', desc: 'อิ่ม +10 · อารมณ์ +15', food: { h: 10, m: 15 } },
  { id: 'pokeball', name: 'โปเกบอล', price: 15, group: 'ball', desc: 'ใช้จับโปเกมอนป่า', ball: 1 },
  { id: 'greatball', name: 'ซูเปอร์บอล', price: 40, group: 'ball', desc: 'จับง่ายขึ้น ×1.5', ball: 1.5 },
  { id: 'rare-candy', name: 'แรร์แคนดี้', price: 300, group: 'boost', desc: 'เลเวล +1 ทันที ใช้กับตัวไหนก็ได้ · ดรอปจากบอสและมินิเกมด้วย' },
  { id: 'power-band', name: 'ผ้าคาดพลัง', price: 400, group: 'held', desc: 'สวมแล้วดาเมจ +15% ทั้งตีบอสและยิม' },
  { id: 'heart-charm', name: 'สร้อยหัวใจ', price: 400, group: 'held', desc: 'สวมแล้วหัวใจตอนตีบอส +1 และ HP ในยิม +20%' },
  { id: 'quick-claw', name: 'กรงเล็บไว', price: 400, group: 'held', desc: 'สวมแล้วยิงเร็วขึ้น 12% ตอนตีบอส' },
  { id: 'amulet-coin', name: 'เหรียญนำโชค', price: 500, group: 'held', desc: 'สวมแล้วเหรียญที่ตัวนั้นหาได้ +20% (บอส ทำงาน ตีให้ทัน)' },
  { id: 'lucky-egg', name: 'ไข่นำโชค', price: 500, group: 'held', desc: 'สวมแล้ว EXP ที่ตัวนั้นได้ +20%' },
  { id: 'fire-stone', name: 'หินไฟ', price: 120, group: 'evo', desc: 'ทำให้บางตัววิวัฒนาการ' },
  { id: 'water-stone', name: 'หินน้ำ', price: 120, group: 'evo', desc: 'ทำให้บางตัววิวัฒนาการ' },
  { id: 'thunder-stone', name: 'หินสายฟ้า', price: 120, group: 'evo', desc: 'ทำให้บางตัววิวัฒนาการ' },
  { id: 'leaf-stone', name: 'หินใบไม้', price: 120, group: 'evo', desc: 'ทำให้บางตัววิวัฒนาการ' },
  { id: 'moon-stone', name: 'หินพระจันทร์', price: 120, group: 'evo', desc: 'ทำให้บางตัววิวัฒนาการ' },
  { id: 'sun-stone', name: 'หินพระอาทิตย์', price: 120, group: 'evo', desc: 'ทำให้บางตัววิวัฒนาการ' },
  { id: 'link-cable', name: 'ลิงก์เคเบิล', price: 200, group: 'evo', desc: 'ใช้แทนการเทรด สำหรับตัวที่วิวัฒนาการด้วยการเทรด' },
  { id: 'metal-coat', name: 'เมทัลโค้ต', price: 150, group: 'evo', desc: 'ใช้คู่ลิงก์เคเบิล (Onix, Scyther)' },
  { id: 'kings-rock', name: 'คิงส์ร็อก', price: 150, group: 'evo', desc: 'ใช้คู่ลิงก์เคเบิล (Poliwhirl, Slowpoke)' },
  { id: 'dragon-scale', name: 'เกล็ดมังกร', price: 150, group: 'evo', desc: 'ใช้คู่ลิงก์เคเบิล (Seadra)' },
  { id: 'deep-sea-tooth', name: 'เขี้ยวทะเลลึก', price: 150, group: 'evo', desc: 'ใช้คู่ลิงก์เคเบิล (Clamperl เป็น Huntail)' },
  { id: 'deep-sea-scale', name: 'เกล็ดทะเลลึก', price: 150, group: 'evo', desc: 'ใช้คู่ลิงก์เคเบิล (Clamperl เป็น Gorebyss)' },
  { id: 'up-grade', name: 'อัปเกรด', price: 150, group: 'evo', desc: 'ใช้คู่ลิงก์เคเบิล (Porygon)' },
]

export const item = (id: string) => ITEMS.find((i) => i.id === id)
export const itemName = (id: string) => item(id)?.name ?? id
