# คู่หูโปเกมอน (Pokémon Partner)

เว็บแอป (PWA) เลี้ยงโปเกมอน Gen 1–3 แบบทามาก็อตจิ ทำไว้เล่นเอง

## เอาขึ้นเว็บครั้งแรก (Windows)
1. เปิด PowerShell ในโฟลเดอร์นี้
2. `powershell -ExecutionPolicy Bypass -File .\deploy.ps1`
3. เปิดลิงก์ที่ได้ใน Safari บน iPhone → แชร์ → เพิ่มไปยังหน้าจอโฮม
4. ในแอป: แท็บเทรนเนอร์ → ดาวน์โหลดสไปรต์ทั้งหมด (เพื่อเล่นออฟไลน์)

## แก้ไขต่อ
- ต้องมี Node.js 20+ (`winget install OpenJS.NodeJS.LTS`) แล้ว `npm install`
- `npm run dev` เปิดทดสอบ (มือถือใน Wi-Fi เดียวกันเปิดลิงก์ 192.168.x.x ได้)
- `npm test` รันเทสต์ของกติกาเกม
- ตัวเลขสมดุลเกมทั้งหมดอยู่ที่ `src/engine/tuning.ts`
- แก้เสร็จแล้วรัน `update.ps1` เพื่อ build และอัปขึ้นเว็บ

## โครงสร้าง
- `src/engine/` กติกาเกม (ลดค่าตามเวลา, EXP, ความสนิท, วิวัฒนาการ, เจอโปเกมอนป่า) + เทสต์
- `src/screens/` หน้าจอ: Home, Party, Dex, Shop, Me, Overlays (วิวัฒนาการ/จับ/ฟักไข่)
- `src/data/pokedex.json` ข้อมูล 386 ตัว สร้างจาก PokeAPI ด้วย `scripts/build_dex.py`
- `docs/` ไฟล์ที่ build แล้ว (GitHub Pages เสิร์ฟจากโฟลเดอร์นี้)

ข้อมูลเกมเก็บในเครื่อง (IndexedDB) · ภาพโปเกมอนโหลดจาก PokeAPI แล้วเก็บแคชในเครื่อง
ไม่ได้เกี่ยวข้องกับ Nintendo / Game Freak / The Pokémon Company
