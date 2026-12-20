import * as Api from './api'
import { ayahFile } from './audioSources'
import * as C from './corpus'
import { arabic } from './arabic'
import { isGreeting, parseIntent, sectionFor, videoIntent } from './intent'
import type { Section } from './intent'
import { nextId } from './messages'
import type { BotMessage, Message } from './messages'
import { phrase } from './normalizer'
import { thumbById } from './images'
import { firstTilawa, hasSurah, reciterByName, tilawaFor } from './resolver'
import type { AudioItem, Reciter, Sheikh, Track } from './types'

export type AnswerContext = {
  readers: Reciter[]
  sheikhs: Sheikh[]
  lastSurah: number
  lastAyah: number
  lastReciter: string
}

export type Answer = {
  messages: Message[]
  /** Set when the request also asks to start playing right away. */
  play?: { queue: Track[]; start: number }
  /** Remembered so «الآية التالية» and «تفسير» work on the next turn. */
  remember?: { surah?: number; ayah?: number; reciter?: string }
  robot?: 'idle' | 'happy' | 'notfound'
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

/**
 * The conversation's brain: greetings, «بعدها», «تفسير», video asks, then the parser,
 * then a plain-text Quran search. Port of ChatFragment.respond().
 */
export async function answerFor(raw: string, ctx: AnswerContext): Promise<Answer> {
  const t = raw.trim()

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
  const wantsTafsir = t.includes('تفسير')
  const wantsPlay = t.includes('شغل') || t.includes('شغّل') || t.includes('سمعني') || t.includes('play')

  if (wantsNext && ctx.lastAyah > 0 && ctx.lastSurah > 0) {
    return { messages: ayahMessages(ctx.lastSurah, ctx.lastAyah + 1), robot: 'happy' }
  }
  if (wantsTafsir && ctx.lastAyah > 0 && ctx.lastSurah > 0) {
    return {
      messages: [bot({ kind: 'tafsir', surah: ctx.lastSurah, ayah: ctx.lastAyah })],
      robot: 'happy',
    }
  }

  const video = videoIntent(t)
  if (video) return videoAnswer(video, t, ctx)

  const p = parseIntent(t, ctx.readers)

  if (p.ayahNumber > 0 && p.surahNumber > 0) {
    // A named ayah («آية الكرسي») still carries the reciter he asked for.
    const named = reciterByName(t, ctx.readers, p.surahNumber)
    const chosen = named ? firstTilawa(named, ctx.readers) : null
    const note =
      chosen && !ayahFile(chosen.id, p.surahNumber, p.ayahNumber)
        ? `${chosen.name} مالوش تسجيل آية-بآية، فالتشغيل هيبقى للسورة كاملة.`
        : undefined
    return {
      messages: ayahMessages(p.surahNumber, p.ayahNumber, chosen?.name ?? '', note),
      remember: { surah: p.surahNumber, ayah: p.ayahNumber, reciter: chosen?.name },
      robot: 'happy',
    }
  }

  if (p.surahNumber > 0) {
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

  return { messages: [bot({ kind: 'notfound', query: t })], robot: 'notfound' }
}

export { surahMeta }
