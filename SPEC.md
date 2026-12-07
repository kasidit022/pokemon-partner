# Pokémon Partner — PWA spec for Claude Code (Windows dev → iPhone home screen)

Build a personal-use **Progressive Web App** (never published or monetised) to raise Pokémon partners Tamagotchi-style: pet, feed, train together (meditation, punching bag, walk/run), level up, build bond, evolve. The roster is **Gen 1–2 only (National Dex #1–#251)**. The player can own many Pokémon and choose the active partner.

I develop on **Windows** (PowerShell) and play on an **iPhone** via Safari → "Add to Home Screen". The app must feel like a native app there: full-screen, offline, smooth 60fps, thumb-friendly.

Work in phases (bottom). Finish and run each phase before starting the next. Ask me before adding dependencies beyond the ones listed.

---

## 0. First steps (do these yourself)

1. Check `node -v` (need Node 20+), `git --version`, and whether `gh` (GitHub CLI) is installed. If something is missing, tell me the exact `winget install ...` command and wait.
2. Create the project in the current folder (it should be an empty folder such as `C:\Users\user\pokemon-partner`). If the current folder is my home folder, stop and ask me to make a project folder first.
3. `git init`, make a sensible `.gitignore`, commit after each phase.

## 1. Tech stack

- Vite + React 18 + TypeScript. Plain CSS modules or one global CSS file (no Tailwind needed).
- `vite-plugin-pwa` (Workbox) for the manifest, service worker and offline caching.
- `dexie` for IndexedDB persistence.
- No backend, no accounts, no analytics.
- UI language: **Thai** (font: Google Font "Mitr", self-hosted via `@fontsource/mitr` so it works offline). Pokémon names in English with the Japanese name small underneath.
- iOS PWA details:
  - manifest `display: "standalone"`, theme/background colours, 180×180 apple-touch-icon and 192/512 icons (draw an original simple icon — a red/white ball-like circle is fine, no official logos).
  - `<meta name="apple-mobile-web-app-capable" content="yes">`, `apple-mobile-web-app-status-bar-style`, `viewport-fit=cover` with `env(safe-area-inset-*)` padding.
  - Disable double-tap zoom and text selection on game elements; all tap targets ≥ 44px.
  - Call `navigator.storage.persist()` on first launch.
- Vite `base` must be set for GitHub Pages (`/pokemon-partner/` or whatever the repo name is).

## 2. Pokémon data (bundled)

Write `scripts/build-pokedex.mjs` (Node, run with `npm run build:dex`) that calls PokeAPI (`https://pokeapi.co/api/v2/`) and writes `src/data/pokedex.json` for species #1–#251. Commit the JSON. Throttle requests and cache raw responses in `scripts/.cache/` (git-ignored) so re-runs are fast.

Per species: `id`, `nameEn`, `nameJa`, `types[]`, `baseStats` (hp/atk/def/spa/spd/spe), `growthRate`, `captureRate`, `isBaby`, `isLegendary`, `isMythical`, flavor text (EN), and evolution data from the evolution chain (targets ≤ #251 only) with `toId`, `trigger`, `minLevel`, `item`, `minHappiness`, `timeOfDay`, `heldItem`, `trade`, `relativePhysicalStats` (Tyrogue).

Map triggers to in-app rules:
- level-up with minLevel → reach that level
- friendship → bond tier ≥ "สนิทกัน" (350) (+ real local time-of-day if present: Espeon day, Umbreon night)
- use-item (stones) → evolution stone item from the shop
- trade (Kadabra, Machoke, Graveler, Haunter, Onix→Steelix, Scyther→Scizor, Seadra, Poliwhirl→Politoed, Slowpoke→Slowking, Porygon) → "ลิงก์เคเบิล" item (+ required held item: Metal Coat, King's Rock, Dragon Scale, Up-Grade)
- branches (Eevee, Tyrogue, Poliwhirl, Gloom, Slowpoke) → choice sheet if several branches are eligible; Tyrogue compares trained Strength vs Stamina
- babies (Pichu, Cleffa, Igglybuff, Togepi, Smoochum, Elekid, Magby, Tyrogue) evolve via friendship/levels as data says

## 3. Sprites (do NOT commit or re-host sprite files)

Load sprites at runtime straight from the PokeAPI sprites repo and cache them on the device:
- Animated (main scene, party): `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/{id}.gif` and shiny `.../animated/shiny/{id}.gif`
- Fallback static: `.../sprites/pokemon/{id}.png`
- Dex/PC thumbnails (retro look): `.../versions/generation-ii/crystal/transparent/{id}.png` (fallback to the static png)

Rendering: plain `<img>` (GIFs animate natively in Safari) with `image-rendering: pixelated`, scaled by integer factors (×3/×4).

Caching: Workbox runtime route for `raw.githubusercontent.com` with CacheFirst (cache name `sprites`, 1-year expiry, allow opaque responses). Settings has **"ดาวน์โหลดสไปรต์ทั้งหมดเพื่อเล่นออฟไลน์"** that pre-fetches all needed sprites with a progress bar (concurrency 6, retry on failure), plus "ล้างแคชสไปรต์".

## 4. Data model (Dexie)

`trainer` (single row): name, activePartnerId, coins, inventory {itemId: count}, streak {lastDate, count}, createdAt, settings {freePickMode, sound, haptics}.

`pokemon` table: id (uuid), speciesId, nickname?, isShiny, level (1–100), exp, bond (0–1500), hunger, energy, mood (0–100), isSleeping, str, sta, mind, petsToday {date, count}, lastTick (ms), caughtAt, favorite, location ('party' | 'pc'), partySlot?, activity? {type, start, duration?}, buffUntil?.

`log` table: id, pokemonId, time, textTH (keep last 200 per Pokémon).

Rules: `expToNext(level) = 20 + level² × 4`; `statLevel(x) = floor(sqrt(x/10)) + 1`. Bond tiers: 0 แปลกหน้า · 50 เริ่มคุ้น · 150 เพื่อนกัน · 350 สนิทกัน · 700 คู่หู · 1200 คู่หูชั่วชีวิต (shown as 5 hearts).

All dates as local dates (never `toISOString()` for "today").

## 5. Time simulation

On launch, on `visibilitychange` → visible, and every 30 s: apply elapsed hours `h` (cap 72) since `lastTick` to **every** owned Pokémon (PC box decays at half rate):
- Awake: hunger −4/h, energy −2.5/h, mood −3/h (−7/h if hunger < 25)
- Asleep: hunger −2/h, energy +22/h, mood −1/h
- hunger < 10 → bond −1/h

## 6. Activities (active partner)

Training is refused (reaction line + sad animation) if asleep, already in an activity, energy < 15, or hunger < 15.

| Activity | Behaviour | Rewards / costs |
|---|---|---|
| Pet (tap sprite) | hop ×2, hearts particles, short sound | mood +5, exp +1, bond +2 (first 20/day; after 30/day says "พอแล้วน่า") |
| Feed | sheet: เบอร์รี่ (hunger +15, mood +6), ข้าวปั้น (+35, +3), สเต๊กโปรตีน (+30, +2, Strength ×1.5 for 1 h), ขนมหวาน (+10, +15) | exp +2, bond +1; refuses if hunger > 95 |
| Meditate | 1/3/5/10 min; breathing circle inhale 4 s / hold 4 s / exhale 6 s; partner floats with purple aura | per min: mind +12, exp +8, bond +3, mood +4, energy +2; +5 bond if completed; early stop pays whole minutes; < 1 min pays nothing |
| Punching bag | 15 s tap race, bag swings, partner lunges each hit | str = hits × 0.6 (× buff), exp = hits × 0.35 + 5, bond +3, energy −12, hunger −8, mood +5 |
| Walk / Run | Start → go actually walk; timer from start time so the app can be closed; cap 120 min; resume UI on reopen | Walk /min: sta +6, exp +5, bond +2. Run /min: sta +10, str +2, exp +8, energy −1.4, hunger −0.8 |
| Sleep / Wake | toggle; scene darkens; Zzz | see §5 |

Any training on a day updates the streak. Coins: ≈1 per minute trained or per 10 punches. Haptics: use `navigator.vibrate` where supported; on iOS it's not supported, so make every action feel good visually and with short WebAudio sounds instead (sounds generated in code, no audio files; unlock AudioContext on first tap).

## 7. Many Pokémon

- **Onboarding**: trainer name → choose a starter from Bulbasaur, Charmander, Squirtle, Chikorita, Cyndaquil, Totodile, Pikachu, Eevee, or "ดูทั้งหมด" (all non-legendary unevolved species).
- **Free-pick mode** (settings, ON by default): Pokédex has "รับเลี้ยง" on any species #1–#251 (level 5, or a sensible level for evolved forms).
- **Earned mode** (free pick OFF):
  - Wild encounter after each finished walk/run: 1 roll per 10 minutes; species weighted by rarity (captureRate) and real time of day (Hoothoot/Gastly/Murkrow at night, Ledyba/Sunkern by day); catch screen with ball throw; chance = captureRate/255 boosted by partner bond tier.
  - Egg every 7-day streak; hatches after N minutes walked; contains a baby/basic species.
  - Shiny 1/512 on any encounter/hatch.
- **Party** max 6, rest in **PC box** (unlimited).
- Party screen: cards with animated sprite, level, hearts, need bars; tap = set active partner (jump-in animation); move to/from PC.
- PC box: grid, sort (dex no., level, bond, newest), type filter, release with 2-step confirm (in-page dialog, never `confirm()`).
- Pokédex: all 251 with seen/owned/unknown silhouette (all visible in free-pick mode); detail page with sprite, types, flavor text, evolution chain and the condition in Thai.

## 8. Home screen

- Top: name, level, EXP bar, bond tier + hearts, coins.
- Scene (~45% of screen height): sky gradient following real local time (dawn/day/sunset/night), hill, drifting clouds, partner sprite centred with ground shadow. Activity states: run → speed lines + fast bob; meditate → aura + float; sleep → dark overlay + Zzz; punch → partner shifts left, red bag on right.
- Speech bubble with Thai reaction lines, two sets per event (warmer at bond ≥ 350): pet, eat, full, tired, hungry, sleep, wake, meditation done, punch done, walk done, idle chatter (every ~20 s, 50% chance), sad, level up, evolve, "คิดถึง!" when away > 8 h.
- Particle colour/shape by primary type (Fire embers, Water bubbles, Electric sparks, Grass leaves, Ghost wisps, default hearts).
- Need bars (red < 20), 3×2 action grid (ให้อาหาร, นั่งสมาธิ, ชกกระสอบ, เดิน/วิ่ง, นอน/ปลุก, ปาร์ตี้), trained stats card (พลังหมัด / ความอึด / จิตใจ, level + progress) with streak.
- Bottom tab bar: หน้าหลัก · ปาร์ตี้/PC · โปเกเด็กซ์ · ร้านค้า · บันทึก/ตั้งค่า.
- Sprite animation states as CSS transforms on the `<img>`: idle breathe, hop, eat squash, punch lunge, run bob, meditate float, sleep slow breathe + desaturate, sad droop + desaturate, level-up spin + flash, **evolve**: classic white flashing alternating old/new sprite for ~3 s, then reveal with confetti, with a "ยกเลิก" button like pressing B.
- Respect `prefers-reduced-motion`. Light and dark mode.

## 9. Shop & items

Shop sells the 4 foods, evolution stones (Fire, Water, Thunder, Leaf, Moon, Sun), ลิงก์เคเบิล, Metal Coat, King's Rock, Dragon Scale, Up-Grade, Poké Ball. Draw item icons as simple original SVGs (no official artwork).

## 10. Backup & settings

- Export: JSON of all tables → share via `navigator.share({ files })` when available, else download.
- Import from a JSON file (validate shape; confirm before overwriting).
- Reset all (2-step confirm). Toggles: free-pick mode, sound. Sprite download/clear (§3).
- Show the app version and storage used.

Note (no work needed): an iPhone web app can't run scheduled notifications while closed without a push server, so there are **no notifications** in this version. Instead, on opening the app show a summary card ("ระหว่างที่ไม่อยู่ 9 ชม. — {name} หิวแล้ว") and set `navigator.setAppBadge(n)` to the number of hungry Pokémon while the app is open, if supported.

## 11. Deploy to GitHub Pages

- Add a GitHub Actions workflow `.github/workflows/deploy.yml` that builds with Vite and deploys `dist/` to Pages (actions/configure-pages, upload-pages-artifact, deploy-pages).
- If `gh` is installed and logged in: create a repo `pokemon-partner` (public — it contains only code and the factual pokedex.json; sprites are fetched from PokeAPI, not hosted here), push, enable Pages with source "GitHub Actions", and print the final URL. If `gh` isn't available, give me the exact click-by-click steps instead.
- Make the service worker update cleanly: show a small "มีเวอร์ชันใหม่ — แตะเพื่ออัปเดต" toast when a new SW is waiting.

## 12. Phases

1. **Foundation**: project setup, pokedex.json script, Dexie models, PWA manifest/SW, onboarding + starter, home scene with pet/feed/sleep, time decay, reactions. Run `npm run dev -- --host` and tell me the LAN URL so I can open it on my iPhone on the same Wi-Fi.
2. **Training**: meditation, punching bag, walk/run, streak, level up, bond tiers, trained stats, log.
3. **Many Pokémon**: party/PC, switching partner, Pokédex, free-pick mode, evolution (all triggers + branch chooser + animation), shop, items, coins.
4. **Polish & ship**: encounters + catching, eggs, shiny, time-of-day sky, type particles, backup/import, sprite pre-download, update toast, GitHub Pages deploy.

After each phase give me a short checklist of what to test on the iPhone.

## 13. Code rules

- Folders: `src/engine/` (pure TS rules: decay, exp, evolution checks, encounters — no React), `src/db/`, `src/data/`, `src/components/`, `src/screens/`, `src/styles/`.
- Unit tests for `src/engine/` with Vitest.
- All gameplay numbers in `src/engine/tuning.ts` so I can rebalance later.
- No `alert`/`confirm`/`prompt`; use in-app sheets and dialogs.
- Treat imported JSON as untrusted (validate, never inject as HTML).
