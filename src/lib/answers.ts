import * as Api from './api'
import { ayahFile, hasVerifiedAudio } from './audioSources'
import * as C from './corpus'
import { arabic } from './arabic'
import { isGreeting, parseIntent, sectionFor, videoIntent } from './intent'
import type { Section } from './intent'
import { nextId } from './messages'
import type { BotMessage, Message, Suggestion } from './messages'
import { phrase } from './normalizer'
import { thumbById } from './images'
import { ayahPhrase, firstTilawa, hasSurah, reciterByName, stripPrefix, surahIn, tilawaFor } from './resolver'
import { DEFAULT_TAFSIR, labelOf } from './tafsir'
import type { AudioItem, Reciter, Sheikh, Track } from './types'

/** An ayah number waiting for its surah, plus the edition the request named. */
export type PendingAyah = {
  ayah: number
  tafsir: string | null
  translation: string | null
  wantsTafsir: boolean
  wantsTranslation: boolean
}

export type AnswerContext = {
  readers: Reciter[]
  sheikhs: Sheikh[]
  lastSurah: number
  lastAyah: number
  lastReciter: string
  /** Set while the last answer asked which surah an ayah number belongs to. */
  pending?: PendingAyah | null
}

export type Answer = {
  messages: Message[]
  /** Set when the request also asks to start playing right away. */
  play?: { queue: Track[]; start: number }
  /** Remembered so «الآية التالية» and «تفسير» work on the next turn. */
  remember?: { surah?: number; ayah?: number; reciter?: string }
  robot?: 'idle' | 'happy' | 'notfound'
  /** Open the ayah page on the edition the request named. */
  open?: { surah: number; ayah: number; tafsir?: string | null; translation?: string | null }
  /** The answer asked which surah: the number and the request wait for his reply. */
  pending?: PendingAyah
}

function bot(payload: BotMessage): Message {
  return { ...payload, id: nextId(), role: 'bot', at: new Date().toISOString() }
}

function surahMeta(number: number): string {
  const s = C.surah(number)
  if (!s) return ''
  const parts = ['سورة ' + s.name, arabic(s.ayahs) + ' آيات']
  if (s.type) parts.push(s.type)
  return parts.join(' · ')
}

/** The reciter a request resolves to, and the queue that follows from it. */
export type PlayResolution = {
  reciter: Reciter
  queue: Track[]
  start: number
  /**
   * Set when this reciter has no recording of the asked-for surah. The queue is
   * empty: the caller must say so rather than quietly start somewhere else.
   */
  missing?: boolean
}

export function resolvePlay(
  surahNumber: number,
  reciterQuery: string,
  rewaya: string,
  readers: Reciter[],
): PlayResolution | null {
  if (!readers.length) return null
  const base = reciterQuery ? reciterByName(reciterQuery, readers, surahNumber) : null
  const pick = base ?? readers.find((r) => hasSurah(r, surahNumber)) ?? readers[0]
  const chosen = (rewaya ? tilawaFor(pick, readers, rewaya) : null) ?? firstTilawa(pick, readers)
  // A reciter's folder does not always hold all 114. Starting the queue at its
  // first entry would play a different surah than the one he asked for.
  if (!hasSurah(chosen, surahNumber)) return { reciter: chosen, queue: [], start: 0, missing: true }
  const numbers = (chosen.surahs.length ? chosen.surahs.slice() : Array.from({ length: 114 }, (_, i) => i + 1)).sort(
    (a, b) => a - b,
  )
  const queue: Track[] = numbers.map((n) => ({
    title: 'سورة ' + (C.surah(n)?.name ?? ''),
    subtitle: chosen.name + (chosen.rewaya ? ' · ' + chosen.rewaya : ''),
    url: Api.audioPath(chosen.id, n),
    image: thumbById(chosen.id) ?? chosen.imgUrl,
  }))
  const index = numbers.indexOf(surahNumber)
  return { reciter: chosen, queue, start: index < 0 ? 0 : index }
}

/**
 * The words a text search should ignore: the reciter's name, honorifics and the
 * verbs around them, so «آية الكرسي بصوت المنشاوي» searches «آية الكرسي».
 */
function stripRequestWords(text: string, readers: Reciter[]): string {
  let padded = ' ' + phrase(text) + ' '
  // «... بصوت عبد الباسط»: whoever he named, the name is not part of the verse he is
  // quoting, so the whole tail comes off before the search.
  const at = padded.indexOf(' بصوت ')
  if (at >= 0) padded = padded.slice(0, at + 1)
  const reciter = reciterByName(text, readers)
  if (reciter) {
    for (const form of [reciter.name, reciter.englishName]) {
      const value = phrase(form)
      if (value) padded = padded.split(' ' + value + ' ').join(' ')
    }
    for (const word of phrase(reciter.name).split(' ')) {
      if (word.length > 2) padded = padded.split(' ' + word + ' ').join(' ')
    }
  }
  for (const word of ['بصوت', 'تلاوه', 'قارئ', 'الشيخ', 'شغل', 'سمعني', 'اسمع', 'شغللي', 'ابدا', 'دوس', 'play', 'لي']) {
    padded = padded.split(' ' + phrase(word) + ' ').join(' ')
  }
  return padded.replace(/\s+/g, ' ').trim()
}

/** The text-search answer: the closest ayah, named, with the reciter he asked for. */
function ayahSearchMessages(hits: { surah: number; number: number }[], request: string, ctx: AnswerContext): Message[] {
  return hits.slice(0, 2).map((hit) => {
    const reciter = reciterByName(request, ctx.readers, hit.surah)
    const chosen = reciter ? firstTilawa(reciter, ctx.readers) : null
    const note =
      chosen && !ayahFile(chosen.id, hit.surah, hit.number)
        ? `${chosen.name} مالوش تسجيل آية-بآية، فالتشغيل هيبقى للسورة كاملة.`
        : undefined
    return bot({
      kind: 'ayah',
      surah: hit.surah,
      ayah: hit.number,
      reciter: chosen?.name,
      note,
      confirm: true,
    })
  })
}

function ayahMessages(surahNumber: number, ayahNumber: number, reciterName = '', note?: string): Message[] {
  const surah = C.surah(surahNumber)
  const entry = C.ayahs(surahNumber).find((a) => a.number === ayahNumber)
  if (!surah || !entry) {
    return [
      bot({
        kind: 'notfound',
        query: `الآية ${arabic(ayahNumber)} من سورة ${surah?.name ?? ''}`,
      }),
    ]
  }
  return [bot({ kind: 'ayah', surah: surahNumber, ayah: ayahNumber, reciter: reciterName || undefined, note })]
}

function videoAnswer(kind: 'youtube' | 'reels', request: string, ctx: AnswerContext): Promise<Answer> {
  const named = namedSpeaker(request, ctx)
  if (kind === 'youtube' || named) {
    const url = named
      ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(named + ' فيديو')
      : 'https://www.youtube.com'
    return Api.cardsLocal().then((pool) => {
      const pick =
        (named
          ? pool.find(
              (c) => phrase(c.title).includes(phrase(named)) || phrase(c.channel).includes(phrase(named)),
            )
          : undefined) ?? pool[0]
      return {
        messages: [bot({ kind: 'video', speaker: named ?? '', url, pick })],
        robot: 'idle' as const,
      }
    })
  }
  return Api.reels().then((clips) => ({
    messages: [bot({ kind: 'reels', clips: clips.slice(0, 4) })],
    robot: 'idle' as const,
  }))
}

function namedSpeaker(request: string, ctx: AnswerContext): string | null {
  const n = phrase(request)
  const names = [...ctx.readers.map((r) => r.name), ...ctx.sheikhs.map((s) => s.name)]
  const hits = names.filter((name) => name && n.includes(phrase(name)))
  return hits.length ? hits.sort((a, b) => b.length - a.length)[0] : null
}

async function sectionAnswer(section: Section, request: string): Promise<Answer> {
  const [items, speakers] = await Promise.all([
    Api.section(section.path, section.label).catch(() => [] as AudioItem[]),
    Api.speakers(section.path).catch(() => []),
  ])
  if (!items.length) {
    return {
      messages: [
        bot({ kind: 'text', lines: [{ text: 'تعذر جلب ' + section.title + ' الآن.', variant: 'body' }] }),
      ],
    }
  }
  const wanted = phrase(request)
  const sectionWords = phrase(section.label + ' ' + section.title)
    .split(' ')
    .filter(Boolean)
  const asked = wanted
    .split(' ')
    .filter((w) => w.length > 3 && !sectionWords.some((s) => s.includes(w) || w.includes(s)))
  const wantsList = ['كل', 'قائمه', 'قائمة', 'اعرض', 'هات'].some((k) => wanted.includes(k))
  const matches = asked.length
    ? items
        .filter((item) => {
          const t = phrase(item.title)
          return t && asked.some((w) => t.includes(w))
        })
        .sort((a, b) => {
          const score = (item: AudioItem) => {
            const t = phrase(item.title)
            return asked.filter((w) => t.includes(w)).length * 100 + t.length
          }
          return score(b) - score(a)
        })
    : []

  if (matches.length) {
    const item = matches[0]
    const speaker = speakers.find((s) => item.subtitle.includes(s.name))
    return {
      messages: [
        bot({
          kind: 'item',
          title: item.title,
          subtitle: item.subtitle,
          speaker: speaker?.name ?? '',
          image: speaker?.imgUrl ?? '',
          url: item.url,
        }),
      ],
    }
  }
  if (wantsList) {
    return {
      messages: [
        bot({ kind: 'audio-list', title: section.title, items: items.slice(0, 8), speakers }),
      ],
    }
  }
  return { messages: [bot({ kind: 'section-ask', title: section.title })] }
}

async function radioAnswer(): Promise<Answer> {
  const stations = await Api.radios().catch(() => [])
  if (!stations.length) {
    return {
      messages: [bot({ kind: 'text', lines: [{ text: 'تعذر جلب الإذاعات الآن.', variant: 'body' }] })],
    }
  }
  return { messages: [bot({ kind: 'radio', stations: stations.slice(0, 4) })] }
}

/** What a request carries about editions, whether one was named or only asked for. */
export type EditionAsk = {
  tafsirId: string | null
  translationId: string | null
  wantsTafsir: boolean
  wantsTranslation: boolean
}

function wantsEdition(ask: EditionAsk): boolean {
  return Boolean(ask.tafsirId || ask.translationId || ask.wantsTafsir || ask.wantsTranslation)
}

/**
 * A verse asked for with تفسير or ترجمة. A named edition is opened straight away; no
 * edition named is a question with the app's own choices, never a silent default —
 * which is what made «ترجم ايه الكرسي» look like a plain ayah request. The parsed
 * language and edition are carried through untouched: dropping them here was the bug.
 */
function editionAnswer(ask: EditionAsk, surah: number, ayah: number): Answer {
  const surahName = C.surah(surah)?.name ?? ''
  if (ask.tafsirId || ask.translationId) {
    const label = ask.translationId
      ? 'الترجمة · ' + labelOf(ask.translationId)
      : labelOf(ask.tafsirId ?? DEFAULT_TAFSIR)
    return {
      messages: [
        bot({
          kind: 'text',
          lines: [{ text: `${label} · الآية ${arabic(ayah)} من سورة ${surahName}`, variant: 'body' }],
        }),
      ],
      open: { surah, ayah, tafsir: ask.tafsirId, translation: ask.translationId },
      remember: { surah, ayah },
      robot: 'happy',
    }
  }
  if (ask.wantsTranslation) {
    return { messages: [bot({ kind: 'ask-translation', surah, ayah })], remember: { surah, ayah }, robot: 'idle' }
  }
  return { messages: [bot({ kind: 'ask-tafsir', surah, ayah })], remember: { surah, ayah }, robot: 'idle' }
}

/** The surahs offered when an ayah number arrives without one. */
export const COMMON_SURAHS = [1, 2, 3, 4, 18, 36, 55, 67, 112]

/**
 * The one place an unspecified ayah turns into a question. The number and the edition
 * request are kept so the reply «البقرة» completes what he asked for, rather than
 * starting a new, different request.
 */
function askWhichSurah(ask: EditionAsk, ayah: number): Answer {
  const pending: PendingAyah = {
    ayah,
    tafsir: ask.tafsirId,
    translation: ask.translationId,
    wantsTafsir: ask.wantsTafsir,
    wantsTranslation: ask.wantsTranslation,
  }
  return { messages: [bot({ kind: 'ask-surah', ...pending })], pending, robot: 'idle' }
}

/**
 * The answer for an ayah the conversation already settled on — a chip pressed on the
 * card that asked which surah, or which edition. Same rule as a typed request: a named
 * edition opens, an unspecified one is asked for.
 */
export function answerForAyah(ask: EditionAsk, surah: number, ayah: number): Answer {
  if (wantsEdition(ask)) return editionAnswer(ask, surah, ayah)
  return {
    messages: [bot({ kind: 'ayah', surah, ayah })],
    remember: { surah, ayah },
    robot: 'happy',
  }
}


/** The words he put after «بصوت»: a reciter's name, or something we do not know. */
function voicePhrase(text: string): string {
  const t = C.normalize(text)
  const at = t.indexOf('بصوت')
  if (at < 0) return ''
  return t
    .slice(at + 4)
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join(' ')
}

/** The readers whose names share a word with what he said, best first. */
function nearestReaders(phrase: string, readers: Reciter[], limit = 3): Reciter[] {
  const wanted = C.normalize(phrase).replace(/\s+/g, '')
  const words = C.normalize(phrase)
    .split(/\s+/)
    .map((w) => stripPrefix(w))
    .filter((w) => w.length >= 3)
  const scored = readers
    .map((reader) => {
      const name = C.normalize(reader.name)
      const flat = name.replace(/\s+/g, '')
      let score = 0
      if (wanted.length >= 3 && flat.includes(wanted)) score += 10
      for (const word of words) if (name.includes(word)) score += 3
      if (hasVerifiedAudio(reader.id)) score += 1
      return { reader, score }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
  const list = scored.length ? scored : readers.map((reader) => ({ reader, score: 0 }))
  return list.slice(0, limit).map((item) => item.reader)
}

/**
 * A reciter he named that the app cannot find. The app never quietly plays someone
 * else under that name: it says so and offers readers that do exist, each chip
 * carrying the request it stands for.
 */
function reciterMiss(
  phrase: string,
  surah: number,
  ayah: number,
  readers: Reciter[],
): Answer | null {
  if (!phrase || readers.length === 0) return null
  if (reciterByName(phrase, readers)) return null
  const surahName = C.surah(surah)?.name ?? ''
  const suggestions: Suggestion[] = nearestReaders(phrase, readers).map((reader) => ({
    label: reader.name,
    query:
      ayah > 0
        ? `سورة ${surahName} الآية ${ayah} بصوت ${reader.name}`
        : `سورة ${surahName} بصوت ${reader.name}`,
  }))
  if (ayah > 0) suggestions.push({ label: 'الآية من غير قارئ', query: `سورة ${surahName} الآية ${ayah}` })
  else suggestions.push({ label: 'السورة من غير قارئ', query: `سورة ${surahName}` })
  return {
    messages: [bot({ kind: 'reciter-miss', phrase, suggestions })],
    remember: { surah, ayah: ayah || undefined },
    robot: 'idle',
  }
}

/** The verse card for a named ayah, carrying the reciter he asked for. */
function verseCard(surah: number, ayah: number, request: string, ctx: AnswerContext): Answer {
  const named = reciterByName(request, ctx.readers, surah)
  const chosen = named ? firstTilawa(named, ctx.readers) : null
  const note =
    chosen && !ayahFile(chosen.id, surah, ayah)
      ? `${chosen.name} مالوش تسجيل آية-بآية، فالتشغيل هيبقى للسورة كاملة.`
      : undefined
  return {
    messages: ayahMessages(surah, ayah, chosen?.name ?? '', note),
    remember: { surah, ayah, reciter: chosen?.name },
    robot: 'happy',
  }
}

/**
 * An ayah he named, with the reciter he named. A name the app cannot place is a
 * question, never a silent substitution.
 */
function verseOrMiss(surah: number, ayah: number, request: string, ctx: AnswerContext): Answer {
  const miss = reciterMiss(voicePhrase(request), surah, ayah, ctx.readers)
  if (miss) return miss
  return verseCard(surah, ayah, request, ctx)
}


/** True when the words themselves are the request, not a surah or an ayah's name. */
function looksQuoted(text: string): boolean {
  const t = C.normalize(text)
  if (/سور(ه|ة)|ايه|الايه|ايات/.test(t)) return false
  return t.split(/\s+/).filter(Boolean).length >= 3
}

/**
 * The verse, taken from the words he typed, before any guessing about surahs or
 * reciters. An exact quote is that verse; a quote with one wrong or dropped letter
 * per word is still that verse; anything looser is offered as text to choose from,
 * because playing a verse he did not ask for is worse than saying it is not there.
 */
function quoteAnswer(text: string, ctx: AnswerContext): Answer | null {
  const searchable = stripRequestWords(text, ctx.readers)
  const query = searchable.length >= 2 ? searchable : text

  const exact = C.search(query, 3)
  if (exact.length) {
    const picked = exact.slice(0, 2)
    return {
      messages: ayahSearchMessages(picked, text, ctx),
      remember: { surah: picked[0].surah, ayah: picked[0].number },
      robot: 'happy',
    }
  }

  const near = C.searchNear(query, 3)
  if (!near.length) return null
  const best = near[0]
  if (best.coverage >= 0.999) {
    const reciter = reciterByName(text, ctx.readers, best.entry.surah)
    const chosen = reciter ? firstTilawa(reciter, ctx.readers) : null
    const note =
      chosen && !ayahFile(chosen.id, best.entry.surah, best.entry.number)
        ? `${chosen.name} مالوش تسجيل آية-بآية، فالتشغيل هيبقى للسورة كاملة.`
        : undefined
    return {
      messages: [
        bot({
          kind: 'ayah',
          surah: best.entry.surah,
          ayah: best.entry.number,
          reciter: chosen?.name,
          note,
          confirm: true,
        }),
      ],
      remember: { surah: best.entry.surah, ayah: best.entry.number, reciter: chosen?.name },
      robot: 'happy',
    }
  }
  return {
    messages: [
      bot({
        kind: 'verse-choice',
        items: near.map((item) => ({ surah: item.entry.surah, ayah: item.entry.number })),
      }),
    ],
    robot: 'idle',
  }
}

/** The conversation's brain: greetings, «بعدها», «تفسير», video asks, then the parser,
 * then a plain-text Quran search. Port of ChatFragment.respond().
 */
export async function answerFor(raw: string, ctx: AnswerContext): Promise<Answer> {
  const t = raw.trim()

  // He was asked which surah an ayah number belongs to. A short reply that names one
  // completes the request he already made; anything else drops the question.
  if (ctx.pending) {
    const only = surahIn(t)
    const words = t.split(/\s+/).filter(Boolean).length
    if (only && words <= 3) {
      const asked = ctx.pending
      const ask: EditionAsk = {
        tafsirId: asked.tafsir,
        translationId: asked.translation,
        wantsTafsir: asked.wantsTafsir,
        wantsTranslation: asked.wantsTranslation,
      }
      if (wantsEdition(ask)) return editionAnswer(ask, only.number, asked.ayah)
      return {
        messages: ayahMessages(only.number, asked.ayah),
        remember: { surah: only.number, ayah: asked.ayah },
        robot: 'happy',
      }
    }
  }

  if (isGreeting(t)) {
    return {
      messages: [
        bot({
          kind: 'greeting',
          title: 'وعليكم السلام ورحمة الله وبركاته، أنا عبدالله مساعدك الذكي.',
          sub: 'اسألني عن آية أو تلاوة أو خطبة وأجهّزها لك.',
        }),
      ],
      robot: 'happy',
    }
  }

  const wantsNext = t.includes('بعدها') || t.includes('اللي بعد') || t.includes('التالية')
  const wantsPlay = t.includes('شغل') || t.includes('شغّل') || t.includes('سمعني') || t.includes('play')

  if (wantsNext && ctx.lastAyah > 0 && ctx.lastSurah > 0) {
    return { messages: ayahMessages(ctx.lastSurah, ctx.lastAyah + 1), robot: 'happy' }
  }

  const video = videoIntent(t)
  if (video) return videoAnswer(video, t, ctx)

  // The words of a verse come before any guess about a surah or a reciter: his
  // sentence is the verse, and «صالح» inside it is not a reciter's name.
  if (looksQuoted(t)) {
    const quoted = quoteAnswer(t, ctx)
    if (quoted) return quoted
  }

  const p = parseIntent(t, ctx.readers)
  const namesVerse = p.ayahNumber > 0 || p.surahNumber > 0

  // «تفسير» on its own means the ayah he was just reading. A verse he names wins over
  // that: a specific request executes, an unspecified one is a question.
  if (t.includes('تفسير') && !namesVerse && ctx.lastAyah > 0 && ctx.lastSurah > 0) {
    return {
      messages: [bot({ kind: 'tafsir', surah: ctx.lastSurah, ayah: ctx.lastAyah })],
      robot: 'happy',
    }
  }

  // A named surah with an ayah phrase is that ayah, never the surah from its start.
  // A verse the parser already identified («آية الكرسي») is left to the ayah path.
  const namedSurah = p.ayahNumber === 0 ? surahIn(t) : null
  if (namedSurah) {
    const phraseAyah = ayahPhrase(t, namedSurah.number)
    if (phraseAyah > 0) {
      if (wantsEdition(p)) return editionAnswer(p, namedSurah.number, phraseAyah)
      return verseOrMiss(namedSurah.number, phraseAyah, t, ctx)
    }
    if (phraseAyah < 0) {
      return {
        messages: [
          bot({
            kind: 'text',
            lines: [
              { text: 'مش فاهم رقم الآية في الطلب.', variant: 'body' },
              { text: 'اكتب مثلًا: «سورة ق الآية ٤٥» أو «سورة ق الآية الأخيرة».', variant: 'mute' },
            ],
          }),
        ],
        robot: 'idle',
      }
    }
  }

  // An ayah number with no surah asks which surah, and keeps the number.
  if (p.ayahNumber > 0 && p.surahNumber === 0) return askWhichSurah(p, p.ayahNumber)

  if (p.ayahNumber > 0 && p.surahNumber > 0) {
    if (wantsEdition(p)) return editionAnswer(p, p.surahNumber, p.ayahNumber)
    return verseOrMiss(p.surahNumber, p.ayahNumber, t, ctx)
  }

  if (p.surahNumber > 0) {
    if (!p.reciterQuery) {
      const miss = reciterMiss(voicePhrase(t), p.surahNumber, 0, ctx.readers)
      if (miss) return miss
    }
    const named = reciterByName(t, ctx.readers, p.surahNumber)?.name ?? ''
    const reciter = p.reciterQuery || named || ctx.lastReciter
    const resolved = resolvePlay(p.surahNumber, reciter, p.rewayaQuery, ctx.readers)
    const hasRewaya =
      !p.rewayaQuery || !resolved || !tilawaFor(resolved.reciter, ctx.readers, p.rewayaQuery)
    if (resolved?.missing) {
      const surahName = C.surah(p.surahNumber)?.name ?? ''
      const alt = ctx.readers.find((r) => hasSurah(r, p.surahNumber) && r.id !== resolved.reciter.id)
      return {
        messages: [
          bot({
            kind: 'text',
            lines: [
              {
                text: `${resolved.reciter.name} مالوش تسجيل لسورة ${surahName} عندنا، فمش هشغّل سورة تانية مكانها.`,
                variant: 'body',
              },
              ...(alt
                ? [{ text: `السورة دي متاحة عند ${alt.name} لو تحب.`, variant: 'mute' as const }]
                : []),
            ],
          }),
        ],
        remember: { surah: p.surahNumber },
        robot: 'idle',
      }
    }
    return {
      messages: [
        bot({
          kind: 'play',
          surah: p.surahNumber,
          reciter: resolved?.reciter.name ?? reciter,
          rewaya: p.rewayaQuery,
          note: hasRewaya ? undefined : 'لا تتوفر رواية ' + p.rewayaQuery + ' عند ' + reciter + '، اختر رواية أخرى.',
        }),
      ],
      play: wantsPlay || p.play ? { queue: resolved?.queue ?? [], start: resolved?.start ?? 0 } : undefined,
      remember: { surah: p.surahNumber, reciter: resolved?.reciter.name },
      robot: 'happy',
    }
  }

  if (p.radio) return radioAnswer()

  const section = sectionFor(t)
  if (section) return sectionAnswer(section, t)

  // Ayah by text: the reciter's name and the verbs come off first, then the
  // verse index is searched, and the answer names the surah and the ayah.
  const searchable = stripRequestWords(t, ctx.readers)
  const hits = C.search(searchable.length >= 2 ? searchable : t, 3)
  if (hits.length) {
    const picked = hits.slice(0, 2)
    return {
      messages: ayahSearchMessages(picked, t, ctx),
      remember: { surah: picked[0].surah, ayah: picked[0].number },
      robot: 'happy',
    }
  }

  // Not an exact quote. Every word landing on a word of one verse — within a letter —
  // is that verse; anything looser is offered as text, because playing a verse he did
  // not ask for is worse than saying so.
  const near = C.searchNear(searchable.length >= 2 ? searchable : t, 3)
  if (near.length) {
    const best = near[0]
    if (best.coverage >= 0.999) {
      const reciter = reciterByName(t, ctx.readers, best.entry.surah)
      const chosen = reciter ? firstTilawa(reciter, ctx.readers) : null
      const note =
        chosen && !ayahFile(chosen.id, best.entry.surah, best.entry.number)
          ? `${chosen.name} مالوش تسجيل آية-بآية، فالتشغيل هيبقى للسورة كاملة.`
          : undefined
      return {
        messages: [
          bot({
            kind: 'ayah',
            surah: best.entry.surah,
            ayah: best.entry.number,
            reciter: chosen?.name,
            note,
            confirm: true,
          }),
        ],
        remember: { surah: best.entry.surah, ayah: best.entry.number, reciter: chosen?.name },
        robot: 'happy',
      }
    }
    return {
      messages: [
        bot({
          kind: 'verse-choice',
          items: near.map((item) => ({ surah: item.entry.surah, ayah: item.entry.number })),
        }),
      ],
      robot: 'idle',
    }
  }

  // The next step offered is always something that resolves: a surah the app knows,
  // never the request that just failed.
  const asked = phrase(t)
  const suggestions: Suggestion[] = p.candidates
    .filter((c) => c.startsWith('سورة ') && phrase(c) !== asked)
    .slice(0, 3)
    .map((c) => ({ label: c, query: c }))
  return { messages: [bot({ kind: 'notfound', query: t, suggestions })], robot: 'notfound' }
}

export { surahMeta }
