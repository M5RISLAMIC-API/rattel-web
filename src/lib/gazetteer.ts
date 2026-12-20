import * as C from './corpus'
import { phrase, tokens } from './normalizer'
import type { Reciter, Surah } from './types'

/**
 * Every name the app can understand, taken from the API data: 114 surahs with their
 * aliases, and the reciters with their name variants. Port of Gazetteer.kt.
 */
export type SurahEntry = { surah: Surah; forms: string[] }
export type ReciterEntry = { reciter: Reciter; forms: string[] }

/** Muqatta'at titles the API files under a different name. */
const EXTRA_SURAH_NAMES: Record<number, string[]> = {
  2: ['البقره', 'بقره'],
  7: ['المص'],
  13: ['المر'],
  19: ['كهيعص'],
  20: ['طه'],
  27: ['طس'],
  36: ['يس', 'ياسين'],
  38: ['ص'],
  42: ['عسق', 'حم عسق'],
  50: ['ق'],
  68: ['ن', 'القلم', 'قلم'],
}

function formsOf(...raw: string[]): string[] {
  const out: string[] = []
  for (const value of raw) {
    if (!value) continue
    let form = phrase(value)
    form = form.replace(/^سوره /, '').replace(/^سور /, '').replace(/^سورت /, '').trim()
    for (const f of [form, form.replace(/ /g, '')]) {
      if (f && f !== 'سوره' && f !== 'سور') out.push(f)
    }
  }
  return Array.from(new Set(out))
}

let surahEntries: SurahEntry[] = []
let reciterEntries: ReciterEntry[] = []
let reciterSourceSize = 0

export function surahForms(): SurahEntry[] {
  if (surahEntries.length) return surahEntries
  const out: SurahEntry[] = []
  for (const s of C.surahsList()) {
    const forms = [...formsOf(s.name)]
    for (const alias of s.aliases) forms.push(...formsOf(alias))
    for (const extra of EXTRA_SURAH_NAMES[s.number] ?? []) forms.push(...formsOf(extra))
    out.push({ surah: s, forms: Array.from(new Set(forms)) })
  }
  surahEntries = out
  return out
}

export function reciterForms(source: Reciter[]): ReciterEntry[] {
  if (reciterEntries.length && reciterSourceSize === source.length) return reciterEntries
  const out: ReciterEntry[] = []
  for (const reciter of source) {
    const forms = [...formsOf(reciter.name), ...formsOf(reciter.englishName)]
    for (const t of tokens(reciter.name)) if (t.length >= 3) forms.push(t)
    for (const t of tokens(reciter.englishName)) if (t.length >= 4) forms.push(t)
    out.push({ reciter, forms: Array.from(new Set(forms)) })
  }
  reciterEntries = out
  reciterSourceSize = source.length
  return out
}

export function invalidateReciters(): void {
  reciterEntries = []
  reciterSourceSize = 0
}
