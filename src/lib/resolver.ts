import { hasVerifiedAudio } from './audioSources'
import * as C from './corpus'
import { matchPhrase, phrase } from './normalizer'
import { surahForms } from './gazetteer'
import type { Reciter, Surah } from './types'

/**
 * Turns "شغل ياسر الدوسري سورة الكهف" into something playable without stalling:
 * a missing qualifier falls back to the first available option. Port of Resolver.kt.
 */
export function hasSurah(reciter: Reciter, number: number): boolean {
  return reciter.surahs.length === 0 || reciter.surahs.includes(number)
}

const MUQATTAAT: Record<string, number> = {
  'ن': 68, 'عسق': 42, 'كهيعص': 19, 'طس': 27,
  'المص': 7, 'المر': 13, 'يس': 36, 'طه': 20, 'ص': 38, 'ق': 50,
}

const PREFIXES = ['و', 'ف', 'ب', 'ل', 'ك']

/** Drops a leading conjunction/preposition and the article, so "لياسر" matches "ياسر". */
export function stripPrefix(token: string): string {
  let t = token
  if (t.length > 2) {
    for (const p of PREFIXES) {
      if (t.startsWith(p)) {
        t = t.slice(1)
        break
      }
    }
  }
  return t.replace(/^ال/, '')
}

export function reciterByName(query: string, readers: Reciter[], preferSurah?: number): Reciter | null {
  const q = C.normalize(query).trim()
  if (q.length < 2) return null
  let best: Reciter | null = null
  // Which query tokens are too common to identify anyone on their own. Counted over
  // distinct names, not entries: a reader with ten recordings is still one person, and
  // «باسط» identifies him while «عبد» identifies nobody.
  // A word that is a surah's name is the surah, never a reader's given name: «سورة يوسف»
  // was resolving to كامل يوسف البهتيمي because his name carries «يوسف».
  const surahWords = new Set<string>()
  for (const entry of surahForms()) {
    for (const form of entry.forms) {
      const flat = C.normalize(form).replace(/\s+/g, '')
      if (flat.length >= 3) surahWords.add(flat)
    }
  }
  const names = new Set<string>()
  for (const r of readers) {
    names.add(C.normalize(r.name) + '\u0000' + C.normalize(r.englishName))
  }
  const common = new Set<string>()
  for (const raw of q.split(' ')) {
    const token = stripPrefix(raw)
    if (token.length < 3) continue
    let hits = 0
    for (const pair of names) {
      const cut = pair.indexOf('\u0000')
      if (pair.slice(0, cut).includes(token) || pair.slice(cut + 1).includes(token)) {
        hits += 1
        if (hits > 6) break
      }
    }
    if (hits > 6) common.add(token)
  }

  let bestScore = 0
  let bestLength = 0
  let bestFits = false
  let bestVerified = false
  for (const r of readers) {
    const name = C.normalize(r.name)
    const english = C.normalize(r.englishName)
    const id = C.normalize(r.id.replace(/\//g, ' '))
    let tokenScore = 0
    for (const raw of q.split(' ')) {
      const token = stripPrefix(raw)
      // A shared first name is not an identification: «عبد» sits in dozens of listings
      // and «يوسف» in many, so a reader whose name merely contains it is not a match.
      // Only a token few readers carry («الباسط», «الحصري») counts.
      if (token.length < 3 || common.has(token)) continue
      if (surahWords.has(C.normalize(token).replace(/\s+/g, ''))) continue
      if (name.includes(token) || english.includes(token)) {
        tokenScore = Math.max(tokenScore, 2 + Math.floor(token.length / 10))
      }
    }
    // Spacing is not meaning: he writes «عبد الباسط» and the listing says
    // «عبدالباسط عبدالصمد». Compare with the spaces taken out as well, the way
    // Resolver.reciterByName does in the app.
    const nameFlat = name.replace(/\s+/g, '')
    const englishFlat = english.replace(/\s+/g, '')
    const qFlat = q.replace(/\s+/g, '')
    if (
      tokenScore === 0 &&
      qFlat.length >= 4 &&
      (nameFlat.includes(qFlat) || englishFlat.includes(qFlat))
    ) {
      tokenScore = 5
    }
    const score =
      name === q || english === q || nameFlat === qFlat || englishFlat === qFlat
        ? 9
        : name.length > 3 && q.includes(name)
          ? 8
          : english.length > 3 && q.includes(english)
            ? 8
            : name.startsWith(q) || english.startsWith(q)
              ? 7
              : name.includes(q) || english.includes(q)
                ? 6
                : tokenScore > 0
                  ? tokenScore
                  : id.includes(q)
                    ? 1
                    : 0
    // Three entries can carry «المنشاوي». On a tie the one whose audio we can
    // verify wins first, then the one who recorded the asked-for surah: the
    // listings we cannot point at play the wrong surah or nothing at all.
    const verified = hasVerifiedAudio(r.id)
    const fits = preferSurah ? hasSurah(r, preferSurah) : true
    const better =
      score > bestScore ||
      (score === bestScore &&
        score > 0 &&
        ((verified && !bestVerified) ||
          (verified === bestVerified && fits && !bestFits) ||
          (verified === bestVerified && fits === bestFits && name.length > bestLength)))
    if (better) {
      bestScore = score
      bestLength = name.length
      bestFits = fits
      bestVerified = verified
      best = r
    }
  }
  return best
}

export function surahIn(text: string): Surah | null {
  const normalized = C.normalize(text)
  const tokenList = normalized.split(' ').filter(Boolean).map(stripPrefix)
  let best: Surah | null = null
  let bestLength = 0
  for (const s of C.surahsList()) {
    const name = C.normalize(s.name)
    const flat = normalized.replace(/\s+/g, '')
    if (name.length >= 3) {
      const stem = name.replace(/^ال/, '')
      const hit =
        normalized.includes(name) ||
        (stem.length >= 3 && normalized.includes(stem)) ||
        (name.replace(/\s+/g, '').length >= 3 && flat.includes(name.replace(/\s+/g, '')))
      if (hit && stem.length > bestLength) {
        best = s
        bestLength = stem.length
      }
    } else if (name && tokenList.includes(name)) {
      if (name.length > bestLength) {
        best = s
        bestLength = name.length
      }
    }
  }
  if (best) return best
  for (const alias of Object.keys(MUQATTAAT)) {
    const a = C.normalize(alias)
    const hit = a.includes(' ') ? normalized.includes(a) : tokenList.includes(a)
    if (hit) return C.surah(MUQATTAAT[alias]) ?? null
  }
  return null
}

/**
 * The ayah a phrase points at inside a named surah: «الآية الأخيرة», «أول آية»,
 * «آية ٤٥». 0 when the phrase says nothing about an ayah, -1 when it says «آية» but
 * gives no number — the caller says it did not understand rather than guessing.
 * Port of ChatFragment.ayahPhrase().
 */
export function ayahPhrase(text: string, surahNumber: number): number {
  const n = C.normalize(text)
  const last = ['الاخيره', 'الاخير', 'اخر ايه', 'اخرها', 'اخر الايه']
  const first = ['الاولي', 'الاول', 'اول ايه', 'اولها']
  if (last.some((w) => n.includes(w))) {
    const list = C.ayahs(surahNumber)
    return list.length ? list[list.length - 1].number : 0
  }
  if (first.some((w) => n.includes(w))) return 1
  const words = n.split(' ')
  for (let i = 0; i < words.length; i++) {
    if (words[i] !== 'ايه' && words[i] !== 'الايه') continue
    const next = words[i + 1]
    if (!next) continue
    const digits = next.replace(/[٠-٩]/g, (d) => String(d.codePointAt(0)! - 0x0660)).replace(/[^0-9]/g, '')
    if (digits) {
      const value = Number(digits)
      return Number.isFinite(value) ? value : -1
    }
  }
  if (n.includes('ايه') || n.includes('الايه')) return -1
  return 0
}

export function surahByName(query: string): Surah | null {
  const q = C.normalize(query).trim()
  if (!q) return null
  const list = C.surahsList()
  const qFlat = q.replace(/\s+/g, '')
  return (
    list.find((s) => C.normalize(s.name) === q) ??
    list.find((s) => C.normalize(s.name).replace(/\s+/g, '') === qFlat) ??
    list.find((s) => C.normalize(s.name).startsWith(q)) ??
    surahForms().find((e) => e.forms.some((f) => f === q))?.surah ??
    C.searchSurahs(query)[0] ??
    null
  )
}

/**
 * The variant of a reciter that carries a named rewaya, or null when he has none.
 * Callers must report the miss rather than quietly using a different rewaya.
 */
export function tilawaFor(reciter: Reciter, readers: Reciter[], rewaya: string): Reciter | null {
  if (!rewaya) return null
  const name = C.normalize(reciter.name)
  const wanted = phrase(rewaya)
  return readers.find((r) => C.normalize(r.name) === name && phrase(r.rewaya).includes(wanted)) ?? null
}

/**
 * The variant of a reciter that carries a named rewaya *or* tilawa, or null when he has
 * none. «مرتّل» and «مجوّد» are different recordings of the same reader, so a named
 * tilawa has to be matched as strictly as a named rewaya.
 */
export function variantFor(reciter: Reciter, readers: Reciter[], query: string): Reciter | null {
  if (!query) return null
  const name = C.normalize(reciter.name)
  const wanted = phrase(query)
  if (!wanted) return null
  return (
    readers.find(
      (r) =>
        C.normalize(r.name) === name &&
        (phrase(r.rewaya).includes(wanted) || phrase(r.tilawa).includes(wanted)),
    ) ?? null
  )
}

/**
 * The variant of a reciter to play when none was named. A full reader id already names
 * its own tilawa, and that entry is the one he asked for: swapping it for the first
 * entry of that name is how a مرتّل request ended up playing مجوّد.
 */
export function firstTilawa(reciter: Reciter, readers: Reciter[]): Reciter {
  const name = C.normalize(reciter.name)
  const same = readers.filter((r) => C.normalize(r.name) === name)
  if (!same.length) return reciter
  // With no tilawa and no rewaya named, the default is the murattal in حفص — that is
  // what «بصوت فلان» means. A named one was already matched before this runs.
  return (
    same.find((r) => phrase(r.tilawa).includes('مرتل') && phrase(r.rewaya).includes('حفص')) ??
    same.find((r) => phrase(r.tilawa).includes('مرتل')) ??
    same[0]
  )
}

export function matchesReciter(text: string, reciter: Reciter): boolean {
  const t = matchPhrase(text)
  return t.includes(matchPhrase(reciter.name)) || t.includes(matchPhrase(reciter.englishName))
}
