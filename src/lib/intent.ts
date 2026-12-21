import * as C from './corpus'
import { phrase, tokens as normTokens } from './normalizer'
import { reciterForms, surahForms } from './gazetteer'
import type { Reciter } from './types'

/**
 * The one way a request is understood: rule + gazetteer parsing where every token is
 * scored against the surah and reciter lists, so the phrase does not have to contain
 * the literal word «سورة». Port of LocalParser in IntentParser.kt.
 */
export const TAB_AYAT = 0
export const TAB_TILAWAT = 1
export const TAB_DUAS = 2
export const TAB_KHOTAB = 3

export type Parsed = {
  tab: number
  query: string
  tafsirId: string | null
  translationId: string | null
  wantsTafsir: boolean
  wantsTranslation: boolean
  play: boolean
  surahNumber: number
  ayahNumber: number
  reciterQuery: string
  rewayaQuery: string
  /** A named tilawa («مرتّل», «مجوّد», «معلّم»), separate from the rewaya. */
  tilawaQuery: string
  radio: boolean
  confidence: number
  candidates: string[]
}

/** Scored fuzzy matching: exact, prefix, containment, then edit distance. */
export const Fuzzy = {
  distance(a: string, b: string): number {
    if (a === b) return 0
    if (!a.length) return b.length
    if (!b.length) return a.length
    let previous = new Array<number>(b.length + 1)
    for (let i = 0; i <= b.length; i++) previous[i] = i
    let current = new Array<number>(b.length + 1)
    for (let i = 1; i <= a.length; i++) {
      current[0] = i
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1
        current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
      }
      const swap = previous
      previous = current
      current = swap
    }
    return previous[b.length]
  },

  score(query: string, form: string): number {
    if (!query || !form) return 0
    if (query === form) return 1
    // Spacing is not meaning. The listing says «عبدالباسط عبدالصمد» and he writes
    // «عبد الباسط عبد الصمد»; the same name with the spaces taken out is the same name.
    const qFlat = query.replace(/\s+/g, '')
    const fFlat = form.replace(/\s+/g, '')
    if (qFlat === fFlat) return 0.97
    if (qFlat.length >= 4 && (fFlat.startsWith(qFlat) || fFlat.includes(qFlat))) return 0.9
    if (fFlat.length >= 4 && qFlat.includes(fFlat)) return 0.86
    if (query.length >= 3 && form.startsWith(query)) return 0.9
    if (form.length >= 3 && query.startsWith(form)) return 0.88
    if (query.length >= 3 && form.includes(query)) return 0.84
    if (form.length >= 3 && query.includes(form)) return 0.8
    const maxLen = Math.max(query.length, form.length)
    if (!maxLen) return 0
    const similarity = 1 - this.distance(query, form) / maxLen
    return similarity >= 0.72 ? similarity * 0.85 : 0
  },
}

const MARKERS = new Set(['سوره', 'سورت', 'سور', 'الايه', 'ايه'])

const TAFSIR_NAMES: [string[], string][] = [
  [['ميسر', 'الميسر', 'muyassar'], 'ar.muyassar'],
  [['بغوي', 'البغوي', 'baghawy'], 'ar.baghawi'],
  [['ابن كثير', 'كثير', 'katheer'], 'ar.katheer'],
  [['الجلالين', 'جلالين', 'jalalayn'], 'ar.jalalayn'],
  [['القرطبي', 'قرطبي', 'qurtubi'], 'ar.qurtubi'],
  [['السعدي', 'سعدي', 'saadi'], 'ar.saadi'],
  [['الطبري', 'طبري', 'tabari'], 'ar.tabari'],
]

const TRANSLATION_NAMES: [string[], string][] = [
  [['انجليزي', 'انجليزيه', 'english'], 'en.sahih'],
  [['فرنسي', 'francais', 'french'], 'fr.hamidullah'],
  [['اندونيسي', 'indonesian'], 'id.indonesian'],
  [['تركي', 'turkish'], 'tr.diyanet'],
  [['اسباني', 'spanish'], 'es.cortes'],
  [['بالأوردو', 'بالاوردو', 'أوردو', 'اوردو', 'اردو', 'بالاردو', 'urdu'], 'ur.jalandhry'],
  [['بنغالي', 'bengali'], 'bn.bengali'],
]

const AYAH_NAMES: [string[], [number, number]][] = [
  [['ايه الكرسي', 'الكرسي'], [2, 255]],
  [['ايه الدين'], [2, 282]],
  [['ايه النور'], [24, 35]],
  [['ايه المواريث', 'ايه الميراث'], [4, 11]],
  [['ايه الربا'], [2, 275]],
  [['ايه الوضوء'], [5, 6]],
]

const PLAY_VERBS = ['شغل', 'شغللي', 'اسمع', 'اسمعلي', 'سمعني', 'ابدا', 'دوس', 'play', 'تشغيل']

const DUA_WORDS = ['دعاء', 'ادعيه', 'ابتهال', 'ابتهالات', 'منشد', 'نشيد']
const KHOTAB_WORDS = ['خطبه', 'خطب', 'درس', 'محاضره', 'محاضرات', 'موعظه']
const RECITATION_WORDS = ['تلاوه', 'تلاوات', 'قارئ', 'قراء', 'بصوت']
const RADIO_WORDS = ['راديو', 'اذاعه', 'بث مباشر']

const STOP_WORDS = new Set([
  'ابحث', 'بحث', 'عن', 'لي', 'من', 'فضلك', 'لو', 'سمحت', 'اريد', 'عايز', 'عاوز',
  'هات', 'وريني', 'اعطني', 'افتح', 'اقرا', 'استمع', 'قل', 'في', 'علي', 'دلني',
  'ذكرني', 'ممكن', 'بعد', 'ازاي', 'ايه', 'اللي', 'سوره', 'سورت', 'سور', 'الايه',
  'ايات', 'تفسير', 'التفسير', 'ترجمه', 'الترجمه', 'معني', 'معاني', 'الشيخ',
  'القارئ', 'المنشد', 'للقارئ', 'للشيخ', 'راديو', 'اذاعه', 'بث', 'مباشر',
  'دعاء', 'ابتهال', 'خطبه', 'خطب', 'درس', 'محاضره', 'تلاوه', 'قارئ', 'شغل',
])

/** Titles that carry no meaning for matching: «ق القارئ ياسر الدوسري». */
const HONORIFICS = new Set([
  'الشيخ', 'شيخ', 'القارئ', 'قارئ', 'المقرئ', 'مقرئ', 'المنشد', 'منشد',
  'الشيخه', 'الحاج', 'الدكتور', 'د',
])

function withoutHonorifics(text: string): string {
  return text.split(/\s+/).filter((t) => t && !HONORIFICS.has(t)).join(' ')
}

/** How much of the candidate the matched span actually covers. */
function rank(score: number, span: string, form: string): number {
  const spanChars = span.replace(/ /g, '').length
  const formChars = Math.max(1, form.replace(/ /g, '').length)
  const coverage = Math.min(1, Math.max(0, spanChars / formChars))
  return score * 0.7 + coverage * 0.3
}

function better(score: number, length: number, bestScore: number, bestLength: number): boolean {
  return score > bestScore + 0.001 || (Math.abs(score - bestScore) <= 0.001 && length > bestLength)
}

type SurahHit = { entry: ReturnType<typeof surahForms>[number]; start: number; length: number; score: number }
type ReciterHit = { entry: ReturnType<typeof reciterForms>[number]; start: number; length: number; score: number }

function bestSurah(tokenList: string[]): SurahHit | null {
  let best: SurahHit | null = null
  const entries = surahForms()
  for (let start = 0; start < tokenList.length; start++) {
    for (let length = 1; length <= Math.min(4, tokenList.length - start); length++) {
      const spanTokens = tokenList.slice(start, start + length)
      if (spanTokens.every((t) => STOP_WORDS.has(t))) continue
      const span = spanTokens.join(' ')
      for (const entry of entries) {
        for (const form of entry.forms) {
          const score = Fuzzy.score(span, form)
          const candidate = score > 0 ? rank(score, span, form) : 0
          if (candidate > 0 && better(candidate, length, best?.score ?? 0, best?.length ?? 0)) {
            best = { entry, start, length, score: candidate }
          }
        }
      }
    }
  }
  return best
}

function bestReciter(
  tokenList: string[],
  rawTokens: string[],
  readers: Reciter[],
  exclude: [number, number] | null,
): ReciterHit | null {
  const entries = reciterForms(readers)
  if (!entries.length) return null
  // A single word carried by many readers identifies nobody: «عبد» sits in dozens of
  // listings, and matching it picked a different reader than the one he named.
  // A word that is a surah's name is the surah, not a given name: «يوسف» in «سورة يوسف»
  // picked كامل يوسف البهتيمي, and «محمد» turned «محمد صديق المنشاوي» into سورة محمد.
  const surahWords = new Set<string>()
  for (const entry of surahForms()) {
    for (const form of entry.forms) {
      const flat = C.normalize(form).replace(/\s+/g, '')
      if (flat.length >= 3) surahWords.add(flat)
    }
  }
  const names = new Set(readers.map((r) => C.normalize(r.name)))
  const common = new Set<string>()
  for (const token of tokenList) {
    if (token.length < 3) continue
    let hits = 0
    for (const name of names) {
      if (name.replace(/\s+/g, '').includes(token)) {
        hits += 1
        if (hits > 6) break
      }
    }
    if (hits > 6) common.add(token)
  }
  let best: ReciterHit | null = null
  for (let start = 0; start < tokenList.length; start++) {
    if (exclude && start >= exclude[0] && start < exclude[0] + exclude[1]) continue
    for (let length = 1; length <= Math.min(4, tokenList.length - start); length++) {
      if (exclude && start < exclude[0] + exclude[1] && start + length > exclude[0]) continue
      const spanTokens = tokenList.slice(start, start + length)
      if (spanTokens.every((t) => STOP_WORDS.has(t))) continue
      if (length === 1 && common.has(spanTokens[0])) continue
      if (length === 1 && surahWords.has(C.normalize(spanTokens[0]).replace(/\s+/g, ''))) continue
      // Names are matched on the words as he typed them. The stripped tokens drop the
      // article and a leading «ب», which is right for a sentence and wrong for a name:
      // «الباسط» became «اسط» and «عبد الباسط» could no longer be found in
      // «عبدالباسط عبدالصمد». The raw words keep it whole.
      const span = (rawTokens.length === tokenList.length ? rawTokens.slice(start, start + length) : spanTokens).join(' ')
      for (const entry of entries) {
        for (const form of entry.forms) {
          const score = Fuzzy.score(span, form)
          const candidate = score > 0 ? rank(score, span, form) : 0
          if (candidate > 0 && better(candidate, length, best?.score ?? 0, best?.length ?? 0)) {
            best = { entry, start, length, score: candidate }
          }
        }
      }
    }
  }
  return best
}

function candidatesFor(tokenList: string[], readers: Reciter[]): string[] {
  const scored: [string, number][] = []
  for (const entry of surahForms()) {
    let best = 0
    for (const form of entry.forms) for (const token of tokenList) best = Math.max(best, Fuzzy.score(token, form))
    if (best >= 0.45) scored.push(['سورة ' + entry.surah.name, best])
  }
  for (const entry of reciterForms(readers)) {
    let best = 0
    for (const form of entry.forms) for (const token of tokenList) best = Math.max(best, Fuzzy.score(token, form))
    if (best >= 0.45) scored.push([entry.reciter.name, best])
  }
  return Array.from(new Set(scored.sort((a, b) => b[1] - a[1]).map((s) => s[0]))).slice(0, 3)
}

function rewayaOf(phr: string): string {
  const known = ['حفص', 'ورش', 'قالون', 'شعبه', 'الدوري', 'البزي', 'قنبل', 'خلف', 'السوسي']
  for (const r of known) if (phr.includes(phrase(r))) return r
  return ''
}

/**
 * The tilawa he named, if he named one. «بصوت عبد الباسط مرتّل» and «عبد الباسط مجوّد»
 * are two different recordings by the same reader, and the recording is what he asked for.
 */
function tilawaOf(phr: string): string {
  const known = ['مرتل', 'مجود', 'معلم']
  for (const t of known) if (phr.includes(phrase(t))) return t
  return ''
}

function latinDigits(text: string): string {
  let out = ''
  for (const ch of text) {
    const c = ch.codePointAt(0)!
    out += c >= 0x0660 && c <= 0x0669 ? String(c - 0x0660) : ch
  }
  return out
}

export function parseIntent(raw: string, readers: Reciter[]): Parsed {
  const cleaned = withoutHonorifics(raw)
  const phr = phrase(cleaned)
  const tokenList = normTokens(cleaned)

  let tafsir: string | null = null
  for (const [aliases, id] of TAFSIR_NAMES) {
    if (aliases.some((a) => phr.includes(phrase(a)))) {
      tafsir = id
      break
    }
  }
  let translation: string | null = null
  for (const [aliases, id] of TRANSLATION_NAMES) {
    if (aliases.some((a) => phr.includes(phrase(a)))) {
      translation = id
      break
    }
  }

  let surahNumber = 0
  let ayahNumber = 0
  let surahScore = 0
  let surahSpan: [number, number] | null = null
  // «سورة» in the phrase keeps a number from being read as an ayah number.
  const padded = ' ' + phr + ' '

  for (const [aliases, target] of AYAH_NAMES) {
    if (aliases.some((a) => phr.includes(phrase(a)))) {
      surahNumber = target[0]
      ayahNumber = target[1]
      surahScore = 1
      break
    }
  }

  if (!surahNumber) {
    const hit = bestSurah(tokenList)
    if (hit && hit.score >= 0.6) {
      surahNumber = hit.entry.surah.number
      surahScore = hit.score
      surahSpan = [hit.start, hit.length]
    }
  } else {
    const name = phrase(C.surah(surahNumber)?.name ?? '')
    const index = tokenList.indexOf(name)
    if (index >= 0) surahSpan = [index, 1]
  }

  // «تفسير الآية ٢٥٥» names an ayah but no surah: the number is kept so the answer can
  // ask which surah instead of dropping it. «سورة 18» is not this case.
  if (
    !surahNumber &&
    !ayahNumber &&
    (padded.includes(phrase('ايه')) || padded.includes(phrase('الايه')) || padded.includes('آية')) &&
    !padded.includes(phrase('سوره'))
  ) {
    const digits = /\d{1,3}/.exec(latinDigits(raw))
    if (digits) {
      const value = Number(digits[0])
      if (value >= 1 && value <= 286) ayahNumber = value
    }
  }

  if (surahNumber > 0 && ayahNumber === 0) {
    const digits = /\d{1,3}/.exec(latinDigits(raw))
    if (digits) {
      const value = Number(digits[0])
      const total = C.surah(surahNumber)?.ayahs ?? 0
      if (value >= 1 && value <= total) ayahNumber = value
    }
  }

  const reciterHit = bestReciter(tokenList, phrase(cleaned).split(' ').filter(Boolean), readers, surahSpan)
  const reciterScore = reciterHit?.score ?? 0

  // Whole words only: «الدوسري» must not match the play verb «دوس».
  // A word with the article on it («الإذاعة» → «اذاعه») has to match too: the padded
  // phrase keeps the «ال», so «شغل الإذاعة» found no radio word at all.
  const hasWord = (v: string) => padded.includes(' ' + phrase(v) + ' ') || tokenList.includes(phrase(v))
  const play = PLAY_VERBS.some(hasWord)
  const radio = RADIO_WORDS.some(hasWord)
  const wantsTafsir =
    phr.includes(phrase('تفسير')) ||
    tafsir !== null ||
    phr.includes('tafsir') ||
    phr.includes('explain the verse') ||
    phr.includes('فسر') ||
    phr.includes('اشرح')
  const wantsTranslation =
    phr.includes(phrase('ترجم')) ||
    translation !== null ||
    phr.includes(phrase('معني')) ||
    phr.includes('translate') ||
    phr.includes('translation') ||
    phr.includes('meaning')

  let tab = TAB_AYAT
  if (DUA_WORDS.some((w) => phr.includes(phrase(w)))) tab = TAB_DUAS
  else if (KHOTAB_WORDS.some((w) => phr.includes(phrase(w)))) tab = TAB_KHOTAB
  else if (reciterScore > 0.6 || (play && surahNumber > 0) || RECITATION_WORDS.some((w) => phr.includes(phrase(w))))
    tab = TAB_TILAWAT

  const consumed = new Set<number>()
  if (surahSpan) for (let i = surahSpan[0]; i < surahSpan[0] + surahSpan[1]; i++) consumed.add(i)
  if (reciterHit) for (let i = reciterHit.start; i < reciterHit.start + reciterHit.length; i++) consumed.add(i)
  const rest = tokenList.filter((t, i) => !consumed.has(i) && !STOP_WORDS.has(t) && !MARKERS.has(t))
  const query = rest.join(' ') || phr
  const confidence = Math.max(surahScore, reciterScore)

  return {
    tab,
    query,
    tafsirId: tafsir,
    translationId: translation,
    wantsTafsir,
    wantsTranslation,
    play,
    surahNumber,
    ayahNumber,
    reciterQuery: reciterHit?.entry.reciter.name ?? '',
    rewayaQuery: rewayaOf(phr),
    tilawaQuery: tilawaOf(phr),
    radio,
    confidence,
    candidates: confidence >= 0.6 ? [] : candidatesFor(tokenList, readers),
  }
}

/** A greeting is a conversation turn, not a search: it never reaches the parser. */
export function isGreeting(text: string): boolean {
  const t = phrase(text)
  if (!t) return false
  const greetings = [
    'السلام عليكم', 'سلام عليكم', 'السلام عليكم ورحمه الله وبركاته',
    'وعليكم السلام', 'السلام عليكم ورحمه الله', 'سلام',
  ]
  if (greetings.some((g) => t === phrase(g))) return true
  return (
    (t.startsWith(phrase('السلام عليكم')) && t.length <= 40) ||
    (t.startsWith(phrase('سلام عليكم')) && t.length <= 40)
  )
}

/** Anything that asks for moving pictures: clips we host, or a sermon on YouTube. */
export function videoIntent(text: string): 'youtube' | 'reels' | null {
  const t = phrase(text)
  const youtube = t.includes('يوتيوب') || t.includes('youtu')
  const sermon = t.includes('خطب') || t.includes('خطبه') || t.includes('محاضره') || t.includes('درس')
  const clip =
    t.includes('مقاطع') || t.includes('ريلز') || t.includes('فيديو') || t.includes('مرئي') ||
    t.includes('مقطع') || t.includes('clip') || t.includes('video')
  if (youtube || (sermon && clip)) return 'youtube'
  if (clip) return 'reels'
  return null
}

export type Section = { path: string; label: string; title: string }

/** Maps a request to one of the API's own sections. */
export function sectionFor(text: string): Section | null {
  const t = text
  if (t.includes('أذكار') || t.includes('اذكار') || t.includes('ذكر')) return { path: '/azkar', label: 'أذكار', title: 'الأذكار' }
  if (t.includes('أذان') || t.includes('اذان')) return { path: '/azan', label: 'أذان', title: 'الأذان' }
  if (t.includes('أنشودة') || t.includes('انشودة') || t.includes('أناشيد') || t.includes('اناشيد'))
    return { path: '/anasheed', label: 'أنشودة', title: 'الأناشيد' }
  if (t.includes('قصة') || t.includes('قصص')) return { path: '/stories', label: 'قصة', title: 'القصص' }
  if (t.includes('ابتهال') || t.includes('ابتهالات')) return { path: '/ebtihalet', label: 'ابتهال', title: 'الابتهالات' }
  if (t.includes('دعاء') || t.includes('أدعية') || t.includes('ادعية')) return { path: '/doaa', label: 'دعاء', title: 'الأدعية' }
  return null
}
