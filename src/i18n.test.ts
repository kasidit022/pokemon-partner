import { describe, expect, it } from 'vitest'
import EN from './i18n-en.json'

// The same rule the English mode uses: every Thai piece of text in the source, between quotes, braces or tags.
const PIECE = /[^'"`<>{}\n]*[฀-๿][^'"`<>{}\n]*/g
// every source file of the app, as text
const SRC = import.meta.glob(['./**/*.ts', './**/*.tsx', '!./**/*.test.ts', '!./i18n.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('English mode', () => {
  it('has an English version of every Thai text in the app', () => {
    const missing: string[] = []
    for (const [f, raw] of Object.entries(SRC)) {
      const src = raw.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      for (const m of src.match(PIECE) ?? []) {
        const k = m.replace(/&gt;/g, '>').replace(/&lt;/g, '<').trim().replace(/\$$/, '').trim()
        if (k && !(k in EN)) missing.push(`${f}: ${k}`)
      }
    }
    expect(Object.keys(SRC).length).toBeGreaterThan(20)
    expect(missing).toEqual([])
  })
})
