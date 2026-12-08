import { store } from './store'
import dex from './data/pokedex.json'

const B = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon'
export const animUrl = (id: number, shiny = false) => `${B}/versions/generation-v/black-white/animated/${shiny ? 'shiny/' : ''}${id}.gif`
export const stillUrl = (id: number, shiny = false) => `${B}/${shiny ? 'shiny/' : ''}${id}.png`
export const backUrl = (id: number, shiny = false) => `${B}/versions/generation-v/black-white/animated/back/${shiny ? 'shiny/' : ''}${id}.gif`
export const backStillUrl = (id: number, shiny = false) => `${B}/back/${shiny ? 'shiny/' : ''}${id}.png`
// small sprites: Crystal for the first 251, Emerald for the rest
export const thumbUrl = (id: number) => (id <= 251 ? `${B}/versions/generation-ii/crystal/transparent/${id}.png` : `${B}/versions/generation-iii/emerald/${id}.png`)

/** Fetch every sprite the app uses into the cache the service worker reads from. */
export async function downloadAll(onProgress: (done: number, total: number, failed: number) => void) {
  const urls: string[] = []
  for (let i = 1; i <= dex.length; i++) urls.push(animUrl(i), stillUrl(i), thumbUrl(i))
  const g = store.get()
  for (const m of g?.mons ?? []) if (m.shiny) urls.push(animUrl(m.sp, true), stillUrl(m.sp, true))
  const cache = await caches.open('sprites')
  let done = 0
  let failed = 0
  let i = 0
  const worker = async () => {
    while (i < urls.length) {
      const u = urls[i++]
      let ok = !!(await cache.match(u))
      for (let tries = 0; !ok && tries < 3; tries++) {
        try {
          const r = await fetch(u, { mode: 'cors' })
          if (r.ok || r.status === 404) {
            if (r.ok) await cache.put(u, r)
            ok = true
          }
        } catch {
          await new Promise((res) => setTimeout(res, 400))
        }
      }
      if (!ok) failed++
      done++
      onProgress(done, urls.length, failed)
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return { total: urls.length, failed }
}

export async function clearSprites() {
  await caches.delete('sprites')
}

/* ---- sound: tiny generated blips, no audio files ---- */
let ac: AudioContext | null = null
export function beep(freq = 440, dur = 0.08, type: OscillatorType = 'square', vol = 0.04) {
  if (!store.get()?.trainer.sound) return
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    ac ??= new AC()
    if (ac.state === 'suspended') void ac.resume()
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.value = vol
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur)
    o.connect(g).connect(ac.destination)
    o.start()
    o.stop(ac.currentTime + dur)
  } catch {
    /* audio unavailable */
  }
}
export const chime = (notes: number[], gap = 90, type: OscillatorType = 'triangle') =>
  notes.forEach((n, i) => setTimeout(() => beep(n, 0.14, type, 0.05), i * gap))
