import type { AyahEntry, Surah } from './types'

/**
 * Local Quran index built from the API's own quran.json (bundled as data), so ayah
 * search and the reader work before (or without) the network. Port of Corpus.kt.
 */
let surahs: Surah[] = []
let bySurah = new Map<number, AyahEntry[]>()
let ready = false
let loading: Promise<void> | null = null

function dataUrl(name: string): string {
  return new URL(`data/${name}`, document.baseURI).toString()
}

async function readJson(name: string): Promise<unknown> {
  const res = await fetch(dataUrl(name))
  if (!res.ok) throw new Error('HTTP ' + res.status)
  return res.json()
}

/** Removes harakat/tatweel and unifies alef, ya, ta-marbuta and hamza forms. */
export function normalize(input: string): string {
  let out = ''
  for (const ch of input) {
    const c = ch.codePointAt(0)!
    if (c >= 0x064b && c <= 0x065f) continue
    if (c === 0x0670 || c === 0x0640) continue
    if (c >= 0x06d6 && c <= 0x06ed) continue
    switch (ch) {
      case 'أ': case 'إ': case 'آ': case 'ٱ': case 'ٲ': case 'ٳ': case 'ا':
        out += 'ا'
        break
      case 'ى': case 'ي': case 'ئ':
        out += 'ي'
        break
      case 'ؤ': case 'و':
        out += 'و'
        break
      case 'ة': case 'ه':
        out += 'ه'
        break
      case 'ء':
        out += ' '
        break
      default:
        out += ch
    }
  }
  return out.replace(/\s+/g, ' ').trim()
}

export function loadCorpus(): Promise<void> {
  if (ready) return Promise.resolve()
  if (loading) return loading
  loading = (async () => {
    const [surahIndex, quran] = (await Promise.all([
      readJson('surahs.json'),
      readJson('quran.json'),
    ])) as [
      Record<string, Record<string, unknown>>,
      Record<string, { chapter: number; verse: number; text: string }[]>,
    ]

    const list: Surah[] = []
    for (const key of Object.keys(surahIndex)) {
      const o = surahIndex[key]
      list.push({
        number: Number(o.number ?? key),
        name: String(o.name ?? ''),
        english: String(o.english ?? ''),
        secName: String(o.secName ?? ''),
        ayahs: Number(o.ayahs ?? 0),
        type: String(o.type ?? ''),
        aliases: Array.isArray(o.aliases) ? (o.aliases as string[]) : [],
      })
    }
    surahs = list.sort((a, b) => a.number - b.number)

    const map = new Map<number, AyahEntry[]>()
    for (const key of Object.keys(quran)) {
      const number = Number(key)
      if (!Number.isFinite(number)) continue
      const arr = quran[key] ?? []
      map.set(
        number,
        arr.map((o, i) => {
          const norm = normalize(o.text)
          return {
            surah: number,
            number: o.verse || i + 1,
            text: o.text,
            norm,
            words: norm.split(' ').filter((w) => w.length >= 2),
          }
        }),
      )
    }
    bySurah = map
    ready = true
  })()
  return loading
}

export function corpusReady(): boolean {
  return ready
}

export function surahsList(): Surah[] {
  return surahs
}

export function surah(number: number): Surah | undefined {
  return surahs.find((s) => s.number === number)
}

export function surahByName(name: string): Surah | undefined {
  const wanted = normalize(name)
  if (!wanted) return undefined
  return surahs.find((s) => normalize(s.name) === wanted)
}

export function ayahs(number: number): AyahEntry[] {
  return bySurah.get(number) ?? []
}

export function randomAyah(): AyahEntry | undefined {
  if (!ready) return undefined
  const n = 1 + Math.floor(Math.random() * 114)
  const list = ayahs(n)
  if (!list.length) return undefined
  return list[Math.floor(Math.random() * list.length)]
}

function startsWord(norm: string, q: string): boolean {
  let from = 0
  for (;;) {
    const i = norm.indexOf(q, from)
    if (i < 0) return false
    if (i === 0 || norm[i - 1] === ' ') return true
    from = i + 1
  }
}

export function search(query: string, limit = 80): AyahEntry[] {
  const q = normalize(query).trim()
  if (q.length < 2) return []
  const hits: AyahEntry[] = []
  for (const list of bySurah.values()) {
    for (const entry of list) {
      if (entry.norm.includes(q)) {
        hits.push(entry)
        if (hits.length >= limit * 3) break
      }
    }
  }
  return hits
    .sort((a, b) => {
      const aw = startsWord(a.norm, q) ? 1 : 0
      const bw = startsWord(b.norm, q) ? 1 : 0
      if (aw !== bw) return bw - aw
      return a.text.length - b.text.length
    })
    .slice(0, limit)
}

export function searchSurahs(query: string): Surah[] {
  const q = normalize(query).trim()
  if (!q) return surahs
  const lower = query.toLowerCase()
  return surahs.filter(
    (s) =>
      normalize(s.name).includes(q) ||
      s.english.toLowerCase().includes(lower) ||
      s.aliases.some((a) => normalize(a).includes(q)),
  )
}


/**
 * One edit apart: a dropped, added or wrong letter. Skipping the common prefix and
 * then comparing the tails is what makes «عفار» and «غفار» one substitution apart
 * instead of two.
 */
function near(a: string, b: string): boolean {
  if (a === b) return true
  const short = a.length <= b.length ? a : b
  const long = a.length <= b.length ? b : a
  if (long.length - short.length > 1) return false
  let i = 0
  while (i < short.length && short[i] === long[i]) i++
  if (short.length === long.length) return short.slice(i + 1) === long.slice(i + 1)
  return short.slice(i) === long.slice(i + 1)
}

const PREFIXES = ['و', 'ف', 'ب', 'ل', 'ك']

/** The word without its article or an attached و/ف/ب/ل/ك, for comparison only. */
function bare(word: string): string {
  let w = word
  if (w.length > 3 && PREFIXES.includes(w[0])) w = w.slice(1)
  return w.replace(/^ال/, '')
}

/** One word of the request against one word of the verse. */
function wordMatches(wanted: string, found: string): boolean {
  if (wanted === found) return true
  if (wanted.length >= 4 && found.startsWith(wanted)) return true
  if (wanted.length >= 4 && wanted.startsWith(found) && wanted.length - found.length <= 2) return true
  // The skeleton is the word without its long vowels: «صالح» and «صلحا» are the same
  // word written two ways, and he will type either.
  const skel = (w: string) => w.replace(/[اوياء]/g, '')
  if (skel(wanted).length >= 2 && skel(wanted) === skel(found)) return true
  return near(wanted, found)
}

/**
 * The verses closest to what he typed, for when it is not an exact quote.
 * «العفار لمن تاب» is طه ٨٢ «لغفار لمن تاب»: one wrong letter in one word.
 *
 * The request has to land on one stretch of the verse, in order, with at most a
 * couple of skipped words — not scattered across it. Without that, the longest
 * verses collect matches from everywhere and win by size, which is how a request
 * for طه ٨٢ once came back as البقرة ٢٨٢.
 */
export function searchNear(query: string, limit = 3): { entry: AyahEntry; coverage: number }[] {
  const wanted = normalize(query)
    .split(' ')
    .filter(Boolean)
    .map(bare)
    .filter((w) => w.length >= 3)
  if (wanted.length < 3) return []

  const scored: { entry: AyahEntry; coverage: number }[] = []
  for (const list of bySurah.values()) {
    for (const entry of list) {
      const hay = entry.words.map(bare)
      if (hay.length < wanted.length - 2) continue
      let best = 0
      for (let start = 0; start < hay.length; start++) {
        let i = 0
        let j = start
        let hits = 0
        let skips = 0
        while (i < wanted.length && j < hay.length) {
          if (wordMatches(wanted[i], hay[j])) {
            hits++
            i++
            j++
            continue
          }
          if (j + 1 < hay.length && wordMatches(wanted[i], hay[j + 1])) {
            j++
            skips++
            continue
          }
          i++
          skips++
          if (skips > 3) break
        }
        const coverage = hits / wanted.length
        if (coverage > best) best = coverage
        if (best === 1) break
      }
      if (best >= 0.7) scored.push({ entry, coverage: best })
    }
  }
  return scored
    .sort((a, b) => b.coverage - a.coverage || a.entry.text.length - b.entry.text.length)
    .slice(0, limit)
}
