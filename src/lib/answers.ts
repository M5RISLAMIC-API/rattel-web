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
import { ayahPhrase, firstTilawa, hasSurah, reciterByName, stripPrefix, surahIn, variantFor } from './resolver'
import { DEFAULT_TAFSIR, DEFAULT_TRANSLATION, labelOf } from './tafsir'
import type { AudioItem, Reciter, Sheikh, Track } from './types'
import { emptyRequest } from './session'
import type { RequestState } from './session'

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
  /** The translation language he last asked for, so «فرنسي» can follow «انجليزي». */
  lastTranslation?: string | null
  /** Set while the last answer asked which surah an ayah number belongs to. */
  pending?: PendingAyah | null
  /** A modifier that arrived before there was a verse to apply it to. */
  pendingModifier?: {
    reciter?: string
    /** The rewaya or tilawa word that came with the reader, so a chip keeps it. */
    rewaya?: string
    translation?: string | null
    tafsir?: string | null
  } | null
  /** How many times the question has been asked in a row without an answer. */
  pendingAsks?: number
  /** The conversation's current request: what a new message starts from. */
  state?: RequestState | null
}

export type Answer = {
  messages: Message[]
  /** Set when the request also asks to start playing right away. */
  play?: { queue: Track[]; start: number }
  /** Remembered so «الآية التالية» and «تفسير» work on the next turn. */
  remember?: { surah?: number; ayah?: number; reciter?: string; translation?: string | null }
  robot?: 'idle' | 'happy' | 'notfound'
  /** Open the ayah page on the edition the request named. */
  open?: { surah: number; ayah: number; tafsir?: string | null; translation?: string | null }
  /** The answer asked which surah: the number and the request wait for his reply. */
  pending?: PendingAyah
  /** A modifier waiting for the verse that will consume it. */
  pendingModifier?: { reciter?: string; translation?: string | null; tafsir?: string | null } | null
  /** The conversation state after this answer, for the next turn to start from. */
  state?: RequestState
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
  const chosen = (rewaya ? variantFor(pick, readers, rewaya) : null) ?? firstTilawa(pick, readers)
  // A reciter's folder does not always hold all 114. Starting the queue at its
  // first entry would play a different surah than the one he asked for.
  if (!hasSurah(chosen, surahNumber)) return { reciter: chosen, queue: [], start: 0, missing: true }
  const numbers = (chosen.surahs.length ? chosen.surahs.slice() : Array.from({ length: 114 }, (_, i) => i + 1)).sort(
    (a, b) => a - b,
  )
  const queue: Track[] = numbers.map((n) => ({
    title: 'سورة ' + (C.surah(n)?.name ?? ''),
    subtitle: chosen.name + (chosen.rewaya ? ' · ' + chosen.rewaya : ''),
    // Absolute against the API origin: on the published site a bare path resolves
    // against m5rislamic-api.github.io and 404s before the player ever loads it.
    url: Api.absoluteUrl(Api.audioPath(chosen.id, n)),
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

function ayahMessages(
  surahNumber: number,
  ayahNumber: number,
  reciterName = '',
  note?: string,
  reciterId?: string,
): Message[] {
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
  return [
    bot({
      kind: 'ayah',
      surah: surahNumber,
      ayah: ayahNumber,
      reciter: reciterName || undefined,
      reciterId,
      note,
    }),
  ]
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
  if (ask.tafsirId || ask.translationId) {
    // The verse first, in the Quran font, then the edition under it with its own name:
    // a translation or a tafsir on its own is not the answer he asked for.
    const edition = ask.translationId
      ? { id: ask.translationId, kind: 'translation' as const }
      : { id: ask.tafsirId ?? DEFAULT_TAFSIR, kind: 'tafsir' as const }
    return {
      messages: [
        bot({ kind: 'ayah', surah, ayah, edition }),
      ],
      remember: { surah, ayah, translation: ask.translationId },
      robot: 'happy',
    }
  }
  if (ask.wantsTranslation) {
    return { messages: [bot({ kind: 'ask-translation', surah, ayah })], remember: { surah, ayah }, robot: 'idle' }
  }
  // Tafsir with no edition named: the Arabic verse with the app's own tafsir under it,
  // not a question and not a link. The other tafsirs stay one chip away.
  return {
    messages: [bot({ kind: 'ayah', surah, ayah, edition: { id: DEFAULT_TAFSIR, kind: 'tafsir' } })],
    remember: { surah, ayah },
    robot: 'happy',
  }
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
function verseCard(
  surah: number,
  ayah: number,
  request: string,
  ctx: AnswerContext,
  reciterId?: string,
): Answer {
  // The exact recording, when the caller resolved one: a named rewaya must reach the
  // card as its own id, or the card falls back to the reader's default recording.
  const exact = reciterId ? ctx.readers.find((r) => r.id === reciterId) ?? null : null
  const named = exact ?? reciterByName(request, ctx.readers, surah)
  const chosen = exact ?? (named ? firstTilawa(named, ctx.readers) : null)
  const note =
    chosen && !ayahFile(chosen.id, surah, ayah)
      ? `${chosen.name} مالوش تسجيل آية-بآية، فالتشغيل هيبقى للسورة كاملة.`
      : undefined
  return {
    messages: ayahMessages(surah, ayah, chosen?.name ?? '', note, chosen?.id),
    remember: { surah, ayah, reciter: chosen?.name },
    robot: 'happy',
  }
}

/**
 * An ayah he named, with the reciter he named. A name the app cannot place is a
 * question, never a silent substitution.
 */
function verseOrMiss(
  surah: number,
  ayah: number,
  request: string,
  ctx: AnswerContext,
  reciterId?: string,
): Answer {
  const miss = reciterMiss(voicePhrase(request), surah, ayah, ctx.readers)
  if (miss) return miss
  return verseCard(surah, ayah, request, ctx, reciterId)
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
/**
 * Drops the verse of the previous turn when his own words do not carry it. AyahRoute.kt
 * does this with a full ranking; the rule that matters here is that a phrase search may
 * not answer with the verse it answered with a moment ago unless that verse really
 * contains what he typed — «ان الله مع الصابرين» kept returning الرعد ٢٩.
 */
function dropRepeated<T extends { surah: number; number: number; text: string }>(list: T[], text: string, ctx: AnswerContext): T[] {
  if (!ctx.lastSurah || !ctx.lastAyah || list.length < 2) return list
  const tokens = C.normalize(text)
    .split(' ')
    .filter((word) => word.length >= 3)
  if (!tokens.length) return list
  const longest = tokens.slice().sort((a, b) => b.length - a.length)[0]
  return list.filter((item) => {
    const repeated = item.surah === ctx.lastSurah && item.number === ctx.lastAyah
    return !repeated || C.normalize(item.text).includes(longest)
  })
}

/**
 * The last pass, ported from AyahRoute.kt: compare with every alef removed.
 *
 * The Uthmani text writes a superscript alef where people type a full one, and
 * normalize() drops it, so «الصابرين» is indexed as «الصبرين» and an exact search for
 * what he typed finds nothing. Only the alef-stripped forms are compared here, and this
 * runs only after both exact searches failed, so it cannot loosen a working match.
 */
function alefInsensitive(text: string): ReturnType<typeof C.search> {
  const wanted = C.normalize(text)
    .split(' ')
    .filter((word) => word.length >= 4)
    .map((word) => word.replace(/ا/g, ''))
    .filter((word) => word.length >= 3)
  if (!wanted.length) return []
  const scored: { entry: ReturnType<typeof C.search>[number]; score: number }[] = []
  for (let n = 1; n <= 114; n++) {
    for (const entry of C.ayahs(n)) {
      const body = C.normalize(entry.text).replace(/ا/g, '')
      const carried = wanted.filter((word) => body.includes(word)).length
      if (carried) scored.push({ entry, score: carried })
    }
  }
  if (!scored.length) return []
  const best = Math.max(...scored.map((item) => item.score))
  // One shared word is not a verse: «حاجة حلوة» must not invent one.
  if (best < 2) return []
  return scored
    .filter((item) => item.score === best)
    .slice(0, 6)
    .map((item) => item.entry)
}

/**
 * The verse he quoted, searched inside one surah only.
 *
 * «نص ثم سورة» means: look for these words in this surah. If they are not there, say so
 * and offer the nearest ayahs of that surah — never answer from another surah.
 */
function quoteInSurah(text: string, surah: number, ctx: AnswerContext): Answer | null {
  const surahName = C.surah(surah)?.name ?? ''
  // The verse words only: the surah he named, «سورة», the reader and the request words
  // are not part of the verse, and «سورة الحجر» alone must not become a search.
  const surahWords = C.normalize(surahName).split(' ').filter(Boolean)
  const wanted = C.normalize(stripRequestWords(text, ctx.readers))
    .split(' ')
    .filter((w) => w.length >= 3 && !/^سور|^ايه|^الايه/.test(w) && !surahWords.includes(w))
  if (wanted.length < 2) return null
  const ayahs = C.ayahs(surah)
  if (!ayahs.length) return null
  const scored = ayahs.map((entry) => {
    const body = C.normalize(entry.text)
    const flat = body.replace(/ا/g, '')
    const carried = wanted.filter((w) => body.includes(w) || flat.includes(w.replace(/ا/g, ''))).length
    return { entry, carried }
  })
  const best = Math.max(...scored.map((s) => s.carried))
  const reciter = reciterByName(text, ctx.readers, surah)
  const chosen = reciter ? firstTilawa(reciter, ctx.readers) : null
  if (best >= 2) {
    const top = scored.filter((s) => s.carried === best).slice(0, 2)
    return {
      messages: ayahSearchMessages(
        top.map((s) => ({ surah, number: s.entry.number })),
        text,
        ctx,
      ),
      remember: { surah, ayah: top[0].entry.number, reciter: chosen?.name },
      robot: 'happy',
    }
  }
  // Not in this surah: name it, and offer what is there rather than answering elsewhere.
  // The reader he named is the instruction even when the verse is not in this surah:
  // the choice he picks must play in that reader's voice.
  const voice = chosen?.name ? ` بصوت ${chosen.name}` : ''
  const items = scored.slice(0, 3).map((s) => ({
    label: `الآية ${arabic(s.entry.number)}`,
    query: `${surahName} ${s.entry.number}${voice}`,
  }))
  return {
    messages: [
      bot({
        kind: 'chips',
        line: `مفيش الآية دي بكلماتها في سورة ${surahName}.`,
        hint: 'اختار آية من السورة، أو اكتب نص تاني.',
        items,
      }),
    ],
    robot: 'idle',
  }
}

/** The surah he named outright with «سورة X», or 0. */
function explicitSurahIn(text: string): number {
  const words = C.normalize(text).split(' ')
  const at = words.findIndex((w) => w === 'سوره' || w === 'سور' || w === 'سورة')
  if (at < 0) return 0
  const found =
    C.searchSurahs(words.slice(at + 1, at + 3).join(' '))[0] ??
    C.searchSurahs(words[at + 1] ?? '')[0] ??
    C.searchSurahs(words[at + 2] ?? '')[0]
  return found?.number ?? 0
}

function quoteAnswer(text: string, ctx: AnswerContext): Answer | null {
  const searchable = stripRequestWords(text, ctx.readers)
  const query = searchable.length >= 2 ? searchable : text

  const exact = dropRepeated(C.search(query, 3), text, ctx)
  if (exact.length) {
    const picked = exact.slice(0, 2)
    return {
      messages: ayahSearchMessages(picked, text, ctx),
      remember: { surah: picked[0].surah, ayah: picked[0].number },
      robot: 'happy',
    }
  }

  const alef = dropRepeated(alefInsensitive(query), text, ctx)
  if (alef.length) {
    const first = alef[0]
    // The reader he named travels with the verse here too: this fallback used to return
    // the verse alone, so «… سُورَ يَاسِر الدوسري» played the default reader.
    const named = reciterByName(text, ctx.readers, first.surah)
    const chosen = named ? firstTilawa(named, ctx.readers) : null
    const note =
      chosen && !ayahFile(chosen.id, first.surah, first.number)
        ? `${chosen.name} مالوش تسجيل آية-بآية، فالتشغيل هيبقى للسورة كاملة.`
        : undefined
    return {
      messages: ayahMessages(first.surah, first.number, chosen?.name ?? '', note, chosen?.id),
      remember: { surah: first.surah, ayah: first.number, reciter: chosen?.name },
      robot: 'happy',
    }
  }

  const near = dropRepeated(
    C.searchNear(query, 3).map((item) => ({
      surah: item.entry.surah,
      number: item.entry.number,
      text: item.entry.text,
      item,
    })),
    text,
    ctx,
  )
  if (!near.length) return null
  const best = near[0].item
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
          reciterId: chosen?.id,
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
        items: near.map((item) => ({ surah: item.item.entry.surah, ayah: item.item.entry.number })),
      }),
    ],
    robot: 'idle',
  }
}

/** The conversation's brain: greetings, «بعدها», «تفسير», video asks, then the parser,
 * then a plain-text Quran search. Port of ChatFragment.respond().
 */
export async function answerFor(raw: string, ctx: AnswerContext): Promise<Answer> {
  const answer = await answerInner(raw, ctx)
  // One owner for the carry rules: every answer leaves the conversation in a known state.
  try {
    return { ...answer, state: nextState(ctx.state ?? emptyRequest(), raw, ctx, answer) }
  } catch {
    return answer
  }
}

/**
 * The state a message leaves behind. A slot the message names is overwritten; every other
 * slot is carried from the previous request. Two carries are refused because they would
 * make the answer wrong: an ayah number into a different surah, and a tafsir edition into
 * a request that asked for a translation (and the reverse).
 */
function nextState(prev: RequestState, raw: string, ctx: AnswerContext, answer: Answer): RequestState {
  const p = parseIntent(raw, ctx.readers)
  const rem = answer.remember ?? {}
  const next: RequestState = { ...prev }

  const namedSurah = rem.surah ?? p.surahNumber
  const namedAyah = rem.ayah ?? p.ayahNumber
  const surahChanged = namedSurah > 0 && namedSurah !== prev.surah

  if (namedSurah > 0) next.surah = namedSurah
  if (namedAyah > 0) next.ayah = namedAyah
  // A surah card carries ayah 0 on purpose: after a whole surah there is no verse on screen.
  if (rem.ayah === 0) next.ayah = 0
  // Never an ayah number from one surah into another.
  if (surahChanged && !namedAyah) next.ayah = 0

  // Only a reader he typed counts here: every verse card reports the reader it played,
  // and treating that as "named" made every verse look like a one-off.
  if (p.reciterQuery) {
    next.reciterName = p.reciterQuery
    next.rewaya = p.rewayaQuery || ''
    next.tilawa = p.tilawaQuery || ''
    // His rule is the simple one: the reader stays in account until he names another.
    // A reader named with one verse is not a one-off (the Android build carries it too).
    next.oneOffReader = false
  }

  // The editions are exclusive: whichever the request named wins and clears the other.
  const namedTranslation = rem.translation ?? p.translationId
  if (namedTranslation) {
    next.translation = namedTranslation
    next.tafsir = null
  }
  if (p.tafsirId) {
    next.tafsir = p.tafsirId
    next.translation = null
  }

  if (next.reciterName) {
    const base = reciterByName(next.reciterName, ctx.readers, next.surah || 0)
    const variant = next.rewaya || next.tilawa
    const pick = base ? ((variant ? variantFor(base, ctx.readers, variant) : null) ?? firstTilawa(base, ctx.readers)) : null
    next.reciterId = pick?.id ?? ''
  }
  return next
}

async function answerInner(raw: string, ctx: AnswerContext): Promise<Answer> {
  let t = raw.trim()

  // «كمّل» is not a new request: it carries on with the surah and the reader in hand.
  const st0 = ctx.state ?? null
  if (st0 && st0.surah > 0 && /^(كمل|كملها|continue)(?=\s|$)/.test(C.normalize(t).trim())) {
    const name = C.surah(st0.surah)?.name ?? ''
    t = `شغل سورة ${name}${st0.reciterName ? ' بصوت ' + st0.reciterName : ''}`
  }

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

  // «سورة الحجر» named outright scopes the search, even when the verse text carries
  // another surah's name («… خلقنا الإنسان …» must not open سورة الإنسان), and even
  // though that surah word is exactly what stops looksQuoted from firing.
  const explicitSurah = explicitSurahIn(t)
  if (explicitSurah > 0) {
    const scoped = quoteInSurah(t, explicitSurah, ctx)
    if (scoped) return scoped
  }

  // The words of a verse come before any guess about a surah or a reciter: his
  // sentence is the verse, and «صالح» inside it is not a reciter's name.
  if (looksQuoted(t)) {
    const quoted = quoteAnswer(t, ctx)
    if (quoted) return quoted
  }

  const p = parseIntent(t, ctx.readers)
  // A surah word that only exists inside the reader's own name is not a surah: «محمد صديق
  // المنشاوي» opened سورة محمد because «محمد» was read as surah 47. The reader span wins.
  if (p.surahNumber > 0 && p.reciterQuery) {
    const reciterFlat = C.normalize(p.reciterQuery).replace(/\s+/g, '')
    const surahFlat = C.normalize(C.surah(p.surahNumber)?.name ?? '').replace(/\s+/g, '')
    // Only when the message is longer than the surah's own name: «يوسف» on its own is the
    // surah, not a reader whose name happens to contain «يوسف».
    const messageFlat = C.normalize(t).replace(/\s+/g, '')
    if (surahFlat && reciterFlat.includes(surahFlat) && messageFlat !== surahFlat) p.surahNumber = 0
    // «ياسر الدوسري» on its own opened سورة الإسراء: the fuzzy surah match scored a word of
    // the reader's own name. When every word of the message is part of the reader's name,
    // the message names a reader and no surah.
    const bare = C.normalize(t)
      .split(' ')
      .filter((w) => w && w !== 'بصوت' && w !== 'سوره' && w !== 'سورة' && w !== 'سور')
    const nameWords = new Set(reciterFlat ? C.normalize(p.reciterQuery).split(' ').filter(Boolean) : [])
    if (bare.length && nameWords.size && bare.every((w) => nameWords.has(w))) p.surahNumber = 0
  }
  // «سورة الحجر» is the surah he named, even when the verse text carries another surah's
  // name («… خلقنا الإنسان …» read as سورة الإنسان). The explicit «سورة X» wins.
  if (explicitSurah > 0) p.surahNumber = explicitSurah
  // The previous request is the context (his rule: «الطلب السابق يكون في الحساب»): a
  // message only overwrites the slots it names. An ayah number with no surah belongs to
  // the surah we are on, and a reader he did not re-name is still the reader.
  const st = ctx.state ?? null
  let carriedReaderId = ''
  if (st) {
    if (p.ayahNumber > 0 && p.surahNumber === 0 && st.surah > 0) p.surahNumber = st.surah
    // A reader he pinned to one verse («الحجر ٢٦ بصوت ياسر») is a one-off: it does not
    // follow him into a different surah. Any other reader carries.
    const surahChanged = p.surahNumber > 0 && p.surahNumber !== st.surah
    const dropOneOff = surahChanged && st.oneOffReader
    if (!p.reciterQuery && st.reciterName && !dropOneOff) {
      p.reciterQuery = st.reciterName
      carriedReaderId = st.reciterId
    }
    // The surah branch falls back to the last reader it played; a dropped one-off reader
    // must not come back through that door.
    if (dropOneOff) {
      ctx = {
        ...ctx,
        lastReciter: '',
        state: { ...st, reciterName: '', reciterId: '', rewaya: '', tilawa: '', oneOffReader: false },
      }
    }
  }
  const namesVerse = p.ayahNumber > 0 || p.surahNumber > 0
  // A modifier that was waiting for a verse applies to the first verse or surah that
  // arrives, and only where the message names nothing of its own: «الحصري» then «سورة
  // يوسف» plays يوسف in الحصري, while «آية الكرسي بصوت المنشاوي» keeps المنشاوي.
  if (ctx.pendingModifier && namesVerse) {
    if (!p.reciterQuery && ctx.pendingModifier.reciter) p.reciterQuery = ctx.pendingModifier.reciter
    if (!p.translationId && ctx.pendingModifier.translation) {
      p.translationId = ctx.pendingModifier.translation
      p.wantsTranslation = true
    }
    if (!p.tafsirId && ctx.pendingModifier.tafsir) {
      p.tafsirId = ctx.pendingModifier.tafsir
      p.wantsTafsir = true
    }
  }

  // «تفسير» on its own means the ayah he was just reading. A verse he names wins over
  // that: a specific request executes, an unspecified one is a question.
  if (t.includes('تفسير') && !namesVerse && ctx.lastAyah > 0 && ctx.lastSurah > 0) {
    // The verse he was just reading, with the tafsir under it — not a link card.
    return {
      messages: [
        bot({
          kind: 'ayah',
          surah: ctx.lastSurah,
          ayah: ctx.lastAyah,
          edition: { id: DEFAULT_TAFSIR, kind: 'tafsir' },
        }),
      ],
      remember: { surah: ctx.lastSurah, ayah: ctx.lastAyah },
      robot: 'happy',
    }
  }

  // What the conversation is on. Port of the app's FollowUp.resolve, and it runs before
  // the surah and tafsir branches: a message that names no verse of its own changes one
  // thing about the verse we are already on. The language is read before the reader,
  // because «بالتركي» is a language and not a reader called التركي.
  {
    const squash = (value: string) => C.normalize(value).replace(/\s+/g, '')
    const languageWord = p.translationId ?? (p.wantsTranslation ? ctx.lastTranslation ?? null : null)
    const tafsirWord = p.wantsTafsir
    // A reader is only taken from an explicit «بصوت X» or from his whole name as typed:
    // a fuzzy single word («حلوة») once resolved to a reader called مختار الحاج.
    const explicit = C.normalize(t).includes('بصوت')
    // His whole message is the reader's name, or his name sits inside it: «الحصري» is
    // enough, «حلوة» is not.
    // A reader counts when a run of at least four letters of his name is in the message
    // as typed. «الحصري» and «عبد الباسط مرتّل» qualify; «حلوة» shares three letters with
    // مختار الحاج and must not.
    const flat = squash(t)
    // Resolver.kt's test: a reader is identified by a distinctive word of his own name —
    // not a word shared by many readers — and that word has to be in the message. «حلوة»
    // is not a word of any reader's name, so nothing matches and the answer is the question.
    const nameWords = (r: (typeof ctx.readers)[number]) =>
      C.normalize(r.name)
        .split(' ')
        .map((w) => w.trim())
        .filter((w) => w.length >= 4)
    // Counted over distinct names: a reader with ten recordings is still one person.
    const carried = new Map<string, number>()
    const seenNames = new Set<string>()
    for (const r of ctx.readers) {
      const key = C.normalize(r.name)
      if (seenNames.has(key)) continue
      seenNames.add(key)
      for (const w of nameWords(r)) carried.set(w, (carried.get(w) ?? 0) + 1)
    }
    const exactName =
      Boolean(p.reciterQuery) &&
      ctx.readers.some((r) => nameWords(r).some((w) => (carried.get(w) ?? 0) <= 3 && flat.includes(w)))
    const reciterWord = explicit || exactName ? p.reciterQuery : ''
    if (!namesVerse && (languageWord || tafsirWord || reciterWord)) {
      // A surah is held but no verse: ask which ayah of it, rather than failing on
      // «فرنسي» right after a surah card.
      if (ctx.lastSurah && !ctx.lastAyah && (languageWord || tafsirWord)) {
        const surahName = C.surah(ctx.lastSurah)?.name ?? ''
        const items = [1, 2, 3].map((n) => ({ label: `الآية ${arabic(n)}`, query: `${surahName} ${n}` }))
        return {
          pendingModifier: {
            ...(ctx.pendingModifier ?? {}),
            ...(languageWord ? { translation: languageWord } : {}),
            ...(tafsirWord ? { tafsir: DEFAULT_TAFSIR } : {}),
          },
          messages: [
            bot({
              kind: 'chips',
              line: `أي آية من ${surahName} تحب ${languageWord ? 'أترجمها' : 'أفسّرها'}؟`,
              hint: 'اختار آية، أو اكتب رقمها.',
              items,
            }),
          ],
          robot: 'idle',
        }
      }
      if (!ctx.lastSurah || !ctx.lastAyah) {
        // Nothing to apply it to yet: the modifier waits, and the next verse or surah
        // consumes it. A newer one replaces it, and the question names what it holds.
        const variantWord = p.rewayaQuery || p.tilawaQuery
        const waiting = {
          ...(ctx.pendingModifier ?? {}),
          ...(reciterWord ? { reciter: reciterWord } : {}),
          ...(variantWord ? { rewaya: variantWord } : {}),
          ...(languageWord ? { translation: languageWord } : {}),
          ...(tafsirWord ? { tafsir: DEFAULT_TAFSIR } : {}),
        }
        const asks = ctx.pendingAsks ?? 0
        // Two unanswered questions in a row end in a plain line, never a third copy of
        // the same question.
        if (asks >= 2) {
          return {
            pendingModifier: null,
            messages: [
              bot({
                kind: 'text',
                lines: [{ text: 'مش فاهم، قولي اسم السورة أو رقم الآية وأنا أنفّذ طلبك.', variant: 'body' }],
              }),
            ],
            robot: 'idle',
          }
        }
        const held = waiting.reciter
          ? `تمام، ${waiting.reciter}${variantWord ? ' — ' + variantWord : ''}`
          : waiting.translation
            ? `تمام، ${labelOf(waiting.translation)}`
            : waiting.tafsir
              ? 'تمام، التفسير'
              : ''
        // Tappable choices, each one a request that resolves on its own and carries the
        // held modifier: the last thing he played here, then two short surahs and the
        // verse everyone asks for. Only choices that really resolve are offered.
        const chips: { label: string; query: string }[] = []
        if (ctx.lastSurah && ctx.lastAyah) {
          const name = C.surah(ctx.lastSurah)?.name ?? ''
          chips.push({ label: `الآية ${arabic(ctx.lastAyah)} من ${name}`, query: `${name} ${ctx.lastAyah}` })
        }
        chips.push({ label: 'آية الكرسي', query: 'آية الكرسي' })
        chips.push({ label: 'سورة يوسف', query: 'سورة يوسف' })
        chips.push({ label: 'سورة الملك', query: 'سورة الملك' })
        return {
          pendingModifier: waiting,
          messages: [
            bot({
              kind: 'chips',
              line: held
                ? `${held} — أي سورة أو آية؟`
                : 'قولي الآية الأول، وأنا أطبّق الطلب ده عليها على طول.',
              hint: 'اختار من اللي تحت، أو اكتب بنفسك.',
              items: chips,
            }),
          ],
          robot: 'idle',
        }
      }
      if (languageWord) {
        return editionAnswer(
          { tafsirId: null, translationId: languageWord, wantsTafsir: false, wantsTranslation: true },
          ctx.lastSurah,
          ctx.lastAyah,
        )
      }
      if (reciterWord) {
        const variant = p.rewayaQuery || p.tilawaQuery
        if (variant) {
          const pick = reciterByName(reciterWord, ctx.readers, ctx.lastSurah)
          const has = pick ? variantFor(pick, ctx.readers, variant) : null
          if (!has) {
            return {
              messages: [
                bot({
                  kind: 'text',
                  lines: [
                    {
                      text: `${reciterWord} مالوش تسجيل برواية ${variant}، اختار رواية تانية.`,
                      variant: 'body',
                    },
                  ],
                }),
              ],
              robot: 'idle',
            }
          }
          return verseOrMiss(ctx.lastSurah, ctx.lastAyah, `${reciterWord} ${variant}`, ctx, has.id)
        }
        return verseOrMiss(ctx.lastSurah, ctx.lastAyah, reciterWord, ctx)
      }
      return editionAnswer(
        { tafsirId: DEFAULT_TAFSIR, translationId: null, wantsTafsir: true, wantsTranslation: false },
        ctx.lastSurah,
        ctx.lastAyah,
      )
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
    const variantWord = p.rewayaQuery || p.tilawaQuery
    const base = reciterByName(p.reciterQuery || t, ctx.readers, p.surahNumber)
    const variantPick = variantWord && base ? variantFor(base, ctx.readers, variantWord) : null
    return verseOrMiss(p.surahNumber, p.ayahNumber, t, ctx, variantPick?.id ?? (carriedReaderId || undefined))
  }

  if (p.surahNumber > 0) {
    if (!p.reciterQuery) {
      const miss = reciterMiss(voicePhrase(t), p.surahNumber, 0, ctx.readers)
      if (miss) return miss
    }
    const named = reciterByName(t, ctx.readers, p.surahNumber)?.name ?? ''
    // A pending modifier is spent here too: «الحصري ورش» then a chip must play ورش,
    // not the reader's default recording.
    const pending = ctx.pendingModifier ?? null
    const reciter = p.reciterQuery || named || pending?.reciter || ctx.lastReciter
    // A named rewaya or tilawa both pick the recording: «ورش» and «مرتّل» are not
    // interchangeable with the reader's default file.
    const variantQuery = p.rewayaQuery || p.tilawaQuery || (pending?.reciter ? pending.rewaya ?? '' : '')
    const resolved = resolvePlay(p.surahNumber, reciter, variantQuery, ctx.readers)
    const hasVariant =
      !variantQuery || Boolean(resolved && variantFor(resolved.reciter, ctx.readers, variantQuery))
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
    const editionAsk: EditionAsk = {
      tafsirId: p.tafsirId,
      // «مع الترجمة» names no language: the default translation is the answer, not a tafsir.
      translationId: p.translationId ?? (p.wantsTranslation ? DEFAULT_TRANSLATION : null),
      wantsTafsir: p.wantsTafsir,
      wantsTranslation: p.wantsTranslation,
    }
    if (wantsEdition(editionAsk)) {
      // A whole surah is 111 ayahs: the translation is delivered per ayah, not as one
      // block, so the card says that and offers the first ayahs with it.
      const label = editionAsk.translationId
        ? labelOf(editionAsk.translationId)
        : labelOf(editionAsk.tafsirId ?? DEFAULT_TAFSIR)
      const first = [1, 2, 3].map((n) => ({
        label: `الآية ${arabic(n)} مع ${editionAsk.translationId ? 'الترجمة' : 'التفسير'}`,
        query: `${C.surah(p.surahNumber)?.name ?? ''} ${n}`,
      }))
      return {
        messages: [
          bot({
            kind: 'play',
            surah: p.surahNumber,
            reciter: resolved?.reciter.name ?? reciter,
            rewaya: variantQuery,
            note: `${label} بيتحمّل آية آية، مش للسورة كلها. اختار آية من اللي تحت.`,
          }),
          bot({
            kind: 'chips',
            line: `آيات ${C.surah(p.surahNumber)?.name ?? ''} مع ${editionAsk.translationId ? 'الترجمة' : 'التفسير'}`,
            hint: 'أو اكتب رقم الآية.',
            items: first,
          }),
        ],
        play: wantsPlay || p.play ? { queue: resolved?.queue ?? [], start: resolved?.start ?? 0 } : undefined,
        remember: { surah: p.surahNumber, ayah: 0, reciter: resolved?.reciter.name },
        robot: 'happy',
      }
    }
    return {
      messages: [
        bot({
          kind: 'play',
          surah: p.surahNumber,
          reciter: resolved?.reciter.name ?? reciter,
          rewaya: variantQuery,
          note: hasVariant
            ? undefined
            : 'مفيش تسجيل ب' + variantQuery + ' عند ' + reciter + '، اختار رواية أو تلاوة تانية.',
        }),
      ],
      play: wantsPlay || p.play ? { queue: resolved?.queue ?? [], start: resolved?.start ?? 0 } : undefined,
      remember: { surah: p.surahNumber, ayah: 0, reciter: resolved?.reciter.name },
      robot: 'happy',
    }
  }

  if (p.radio) return radioAnswer()

  const section = sectionFor(t)
  if (section) return sectionAnswer(section, t)

  // Ayah by text: the reciter's name and the verbs come off first, then the
  // verse index is searched, and the answer names the surah and the ayah.
  const searchable = stripRequestWords(t, ctx.readers)
  const query = searchable.length >= 2 ? searchable : t
  // «قلوبهم وجلا» missed «وَقُلُوبُهُمۡ وَجِلَةٌ»: the corpus writes the ta-marbuta, he wrote
  // an alef. One retry with the last letter of every word dropped finds it.
  const trimmed = query
    .split(' ')
    .map((w) => w.replace(/[اهة]$/, ''))
    .join(' ')
  let hits = C.search(query, 3)
  if (!hits.length && trimmed && trimmed !== query) hits = C.search(trimmed, 3)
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
