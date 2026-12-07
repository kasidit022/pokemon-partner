// Reads the text of a workout screenshot on the device (tesseract.js). The image never leaves the phone.
// The OCR engine and English data are fetched on first use and then kept by the service worker.

/** Workout summaries are bright coloured text on black: turn that into dark text on white, which OCR reads best. */
async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(2, Math.max(1, 1400 / bmp.width))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  const img = ctx.getImageData(0, 0, c.width, c.height)
  const d = img.data
  let sum = 0
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(d[i], d[i + 1], d[i + 2])
    d[i] = v
    sum += v
  }
  const dark = sum / (d.length / 4) < 128
  for (let i = 0; i < d.length; i += 4) {
    const v = dark ? 255 - d[i] : d[i]
    d[i] = d[i + 1] = d[i + 2] = v
    d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return c
}

export async function readText(file: Blob, onProgress?: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const canvas = await prepare(file)
  const worker = await createWorker('eng', 1, {
    logger: (m) => m.status === 'recognizing text' && onProgress?.(m.progress),
  })
  try {
    const { data } = await worker.recognize(canvas)
    return data.text
  } finally {
    await worker.terminate()
  }
}

/** Fingerprint of the file, so the very same screenshot can't be claimed twice. */
export async function fileHash(file: Blob): Promise<string> {
  try {
    const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    return 'h:' + Array.from(new Uint8Array(buf).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return ''
  }
}
