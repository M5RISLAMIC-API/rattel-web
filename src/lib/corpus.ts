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
        arr.map((o, i) => ({
          surah: number,
          number: o.verse || i + 1,
          text: o.text,
          norm: normalize(o.text),
        })),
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
