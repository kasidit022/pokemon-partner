// Thai / English. The app is written in Thai; in English mode every Thai piece of text on screen is swapped
// for its English version from i18n-en.json: text nodes, a few attributes, and text drawn on canvases.
import EN from './i18n-en.json'

export type Lang = 'th' | 'en'
const KEY = 'lang'
export const lang: Lang = (() => {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'th'
  } catch {
    return 'th'
  }
})()

/** Switches the language: the page reloads so everything is drawn again in it. */
export function setLang(l: Lang) {
  if (l === lang) return
  try {
    localStorage.setItem(KEY, l)
  } catch {
    /* private mode: stays in this language */
  }
  location.reload()
}

const DICT = EN as Record<string, string>
const THAI = /[฀-๿]/
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
let re: RegExp | null = null
const word = /[A-Za-z0-9)\]%!?.:,+×★👑]/u

/** The English for a piece of text (unchanged in Thai mode, and for anything not in the dictionary). */
export function tr(s: string): string {
  if (lang !== 'en' || !s || !THAI.test(s)) return s
  // longest first, so a whole sentence wins over the words inside it
  re ??= new RegExp(
    Object.keys(DICT)
      .sort((a, b) => b.length - a.length)
      .map(esc)
      .join('|'),
    'g',
  )
  return s.replace(re, (m: string, off: number, all: string) => {
    let e = DICT[m]
    const before = all[off - 1]
    const after = all[off + m.length]
    // Thai runs words together; English needs a space where a translated piece touches a word
    if (before && word.test(before) && /^[A-Za-z0-9(]/.test(e)) e = ' ' + e
    if (after && /[A-Za-z0-9(]/.test(after) && /[A-Za-z0-9)!?.:]$/.test(e)) e = e + ' '
    return e
  })
}

const ATTRS = ['aria-label', 'placeholder', 'title', 'alt']

function fixText(n: Text) {
  const d = n.data
  if (!THAI.test(d)) return
  const t = tr(d)
  if (t !== d) n.data = t
}
function fixEl(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a)
    if (v && THAI.test(v)) el.setAttribute(a, tr(v))
  }
}
function fixTree(root: Node) {
  if (root.nodeType === 3) return fixText(root as Text)
  if (root.nodeType !== 1) return
  fixEl(root as Element)
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) fixText(n as Text)
    else fixEl(n as Element)
  }
}

/** In English mode: translates the page now and whatever is drawn later. Call once, before the app renders. */
export function startI18n() {
  if (lang !== 'en') return
  document.documentElement.lang = 'en'
  document.title = tr(document.title)
  // canvas games draw their own text
  const P = CanvasRenderingContext2D.prototype
  for (const k of ['fillText', 'strokeText', 'measureText'] as const) {
    const f = P[k] as (this: CanvasRenderingContext2D, s: string, ...a: number[]) => unknown
    ;(P as unknown as Record<string, unknown>)[k] = function (this: CanvasRenderingContext2D, s: string, ...a: number[]) {
      return f.call(this, tr(String(s)), ...a)
    }
  }
  const go = () => {
    fixTree(document.body)
    new MutationObserver((list) => {
      for (const r of list) {
        if (r.type === 'characterData') fixText(r.target as Text)
        else if (r.type === 'attributes') fixEl(r.target as Element)
        else r.addedNodes.forEach(fixTree)
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
  }
  if (document.body) go()
  else document.addEventListener('DOMContentLoaded', go)
}
