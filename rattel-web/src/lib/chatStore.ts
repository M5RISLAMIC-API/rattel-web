import * as C from './corpus'
import type { Message } from './messages'

/**
 * The stored conversation, read back through the current components.
 *
 * The thread is kept as structured entries, never as rendered text, but the shape of
 * an entry has moved between versions (a card gained a note, an asking card appeared,
 * the greeting gained a second line). Everything here maps an older entry onto the
 * current kind and fills what is missing from the corpus, so a conversation written by
 * an earlier version renders exactly like one written today — same chrome, same
 * measure, same chips. Nothing is re-rendered from stored text, and nothing is dropped
 * that can still be shown.
 */

export const CHAT_KEY = 'rattel:chat:v2'
/** The key the 1.15/1.16 builds wrote. Read once, then migrated. */
const LEGACY_KEY = 'rattel:chat:v1'
const LIMIT = 60

type Raw = Record<string, unknown>

const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : typeof value === 'number' ? String(value) : fallback
const num = (value: unknown, fallback = 0): number => {
  const n = typeof value === 'number' ? value : Number(str(value).replace(/[٠-٩]/g, (d) => String(d.codePointAt(0)! - 0x0660)))
  return Number.isFinite(n) ? n : fallback
}
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const obj = (value: unknown): Raw => (value && typeof value === 'object' ? (value as Raw) : {})

/**
 * A verse that still exists in the corpus, or null. The thread is read at mount, which
 * can be before the Quran index has finished loading: an entry is then trusted as it
 * stands rather than dropped, because dropping it would cost him that card for good.
 */
function verse(surah: unknown, ayah: unknown): { surah: number; ayah: number } | null {
  const s = num(surah)
  const a = num(ayah)
  if (!s || !a) return null
  if (!C.corpusReady()) return { surah: s, ayah: a }
  if (!C.surah(s)) return null
  if (!C.ayahs(s).some((entry) => entry.number === a)) return null
  return { surah: s, ayah: a }
}

function lines(value: unknown): { text: string; variant?: 'body' | 'small' | 'quran' | 'mute' | 'danger' }[] {
  if (typeof value === 'string') return value.trim() ? [{ text: value, variant: 'body' }] : []
  return arr(value)
    .map((item) => {
      if (typeof item === 'string') return { text: item, variant: 'body' as const }
      const o = obj(item)
      const text = str(o.text) || str(o.body)
      if (!text) return null
      const variant = str(o.variant)
      return {
        text,
        variant: (['body', 'small', 'quran', 'mute', 'danger'].includes(variant) ? variant : 'body') as
          | 'body'
          | 'small'
          | 'quran'
          | 'mute'
          | 'danger',
      }
    })
    .filter((item): item is { text: string; variant: 'body' | 'small' | 'quran' | 'mute' | 'danger' } => Boolean(item))
}

/** One stored entry, as the current renderer understands it. Null when it cannot be shown. */
function migrate(entry: unknown): Message | null {
  const raw = obj(entry)
  const role = str(raw.role)
  const at = str(raw.at) || new Date().toISOString()
  const id = str(raw.id) || `legacy-${Math.random().toString(36).slice(2, 9)}`

  if (role === 'user') {
    const text = str(raw.text) || str(raw.body) || str(raw.content)
    return text ? { id, role: 'user', text, at } : null
  }
  if (role !== 'bot') return null

  const kind = str(raw.kind) || (raw.surah ? 'ayah' : 'text')

  switch (kind) {
    case 'greeting':
      return {
        id,
        role: 'bot',
        at,
        kind: 'greeting',
        title: str(raw.title) || 'أهلًا بك، أنا عبدالله. اسألني عن آية أو تلاوة أو خطبة وأجهّزها لك.',
        sub: str(raw.sub) || 'جرّب: «سورة الكهف بصوت ياسر الدوسري» أو «آية الكرسي» أو «شغّل إذاعة»',
      }

    case 'ayah': {
      const found = verse(raw.surah, raw.ayah)
      if (!found) return null
      const reciter = str(raw.reciter)
      const note = str(raw.note)
      return {
        id,
        role: 'bot',
        at,
        kind: 'ayah',
        surah: found.surah,
        ayah: found.ayah,
        ...(reciter ? { reciter } : {}),
        ...(note ? { note } : {}),
        ...(raw.confirm === true ? { confirm: true } : {}),
      }
    }

    case 'tafsir': {
      const found = verse(raw.surah, raw.ayah)
      return found ? { id, role: 'bot', at, kind: 'tafsir', ...found } : null
    }

    case 'ask-translation':
    case 'ask-tafsir': {
      const found = verse(raw.surah, raw.ayah)
      return found ? { id, role: 'bot', at, kind, ...found } : null
    }

    case 'ask-surah': {
      const ayah = num(raw.ayah)
      if (!ayah) return null
      return {
        id,
        role: 'bot',
        at,
        kind: 'ask-surah',
        ayah,
        tafsir: str(raw.tafsir) || null,
        translation: str(raw.translation) || null,
        wantsTafsir: raw.wantsTafsir === true,
        wantsTranslation: raw.wantsTranslation === true,
      }
    }

    case 'play': {
      const surah = num(raw.surah)
      if (!surah || (C.corpusReady() && !C.surah(surah))) return null
      return {
        id,
        role: 'bot',
        at,
        kind: 'play',
        surah,
        reciter: str(raw.reciter),
        rewaya: str(raw.rewaya),
        ...(str(raw.note) ? { note: str(raw.note) } : {}),
      }
    }

    case 'radio': {
      const stations = arr(raw.stations)
        .map((s) => {
          const o = obj(s)
          const url = str(o.url)
          return url ? { title: str(o.title), country: str(o.country), url } : null
        })
        .filter((s): s is { title: string; country: string; url: string } => Boolean(s))
      return stations.length ? { id, role: 'bot', at, kind: 'radio', stations } : null
    }

    case 'audio-list': {
      const items = arr(raw.items)
        .map((s) => {
          const o = obj(s)
          const url = str(o.url)
          return url ? { title: str(o.title), subtitle: str(o.subtitle), url } : null
        })
        .filter((s): s is { title: string; subtitle: string; url: string } => Boolean(s))
      const speakers = arr(raw.speakers)
        .map((s) => {
          const o = obj(s)
          return { name: str(o.name), imgUrl: str(o.imgUrl), tracks: [] }
        })
        .filter((s) => s.name)
      return items.length
        ? { id, role: 'bot', at, kind: 'audio-list', title: str(raw.title) || 'قائمة', items, speakers }
        : null
    }

    case 'section-ask':
      return { id, role: 'bot', at, kind: 'section-ask', title: str(raw.title) || 'القسم' }

    case 'video': {
      const pick = raw.pick ? obj(raw.pick) : null
      const url = str(raw.url) || str(pick?.url)
      if (!url) return null
      return {
        id,
        role: 'bot',
        at,
        kind: 'video',
        speaker: str(raw.speaker),
        url,
        ...(pick && str(pick.url)
          ? {
              pick: {
                title: str(pick.title),
                url: str(pick.url),
                thumb: str(pick.thumb),
                channel: str(pick.channel),
                tag: str(pick.tag),
              },
            }
          : {}),
      }
    }

    case 'reels': {
      const clips = arr(raw.clips)
        .map((c) => {
          const o = obj(c)
          const url = str(o.url)
          return url ? { title: str(o.title), url } : null
        })
        .filter((c): c is { title: string; url: string } => Boolean(c))
      return clips.length ? { id, role: 'bot', at, kind: 'reels', clips } : null
    }

    case 'item': {
      const url = str(raw.url)
      if (!url) return null
      return {
        id,
        role: 'bot',
        at,
        kind: 'item',
        title: str(raw.title) || str(raw.name),
        subtitle: str(raw.subtitle),
        speaker: str(raw.speaker),
        image: str(raw.image),
        url,
      }
    }

    case 'verse-choice': {
      const items = arr(raw.items)
        .map((i) => {
          const o = obj(i)
          const found = verse(o.surah, o.ayah)
          return found
        })
        .filter((i): i is { surah: number; ayah: number } => Boolean(i))
      return items.length ? { id, role: 'bot', at, kind: 'verse-choice', items } : null
    }

    case 'reciter-miss': {
      const suggestions = arr(raw.suggestions)
        .map((s) => {
          const o = obj(s)
          const query = str(o.query)
          return query ? { label: str(o.label) || query, query } : null
        })
        .filter((s): s is { label: string; query: string } => Boolean(s))
      const phrase = str(raw.phrase)
      return phrase ? { id, role: 'bot', at, kind: 'reciter-miss', phrase, suggestions } : null
    }

    case 'notfound': {
      const suggestions = arr(raw.suggestions)
        .map((s) => {
          const o = obj(s)
          const query = str(o.query)
          return query ? { label: str(o.label) || query, query } : null
        })
        .filter((s): s is { label: string; query: string } => Boolean(s))
      return {
        id,
        role: 'bot',
        at,
        kind: 'notfound',
        query: str(raw.query),
        ...(suggestions.length ? { suggestions } : {}),
      }
    }

    default: {
      // Anything else was a line card: keep the words, in the current shape.
      const kept = lines(raw.lines ?? raw.text ?? raw.body)
      return kept.length ? { id, role: 'bot', at, kind: 'text', lines: kept } : null
    }
  }
}

/** Every stored entry, through the current renderer. */
export function migrateThread(raw: unknown): Message[] {
  return arr(raw)
    .map(migrate)
    .filter((m): m is Message => Boolean(m))
    .slice(-LIMIT)
}

/**
 * The conversation as it should be shown now: the current key when it holds anything,
 * otherwise the previous key migrated once and written forward. The old key is left in
 * place, so a bad migration can never cost him his thread.
 */
export function loadThread(
  read: (key: string) => string | null,
  write: (key: string, value: string) => void,
): Message[] {
  const parse = (text: string | null): unknown => {
    if (!text) return null
    try {
      return JSON.parse(text)
    } catch {
      return null
    }
  }

  const current = migrateThread(parse(read(CHAT_KEY)))
  if (current.length) return current

  const legacy = migrateThread(parse(read(LEGACY_KEY)))
  if (legacy.length) {
    try {
      write(CHAT_KEY, JSON.stringify(legacy.slice(-LIMIT)))
    } catch {
      /* a full or blocked store keeps the thread in memory for this visit */
    }
    return legacy
  }
  return []
}

export function saveThread(messages: Message[], write: (key: string, value: string) => void): void {
  write(CHAT_KEY, JSON.stringify(messages.slice(-LIMIT)))
}
