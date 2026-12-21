import type { AudioItem, RadioStation, Speaker, VideoCard } from './types'

/** One line inside an answer card. */
export type Line = { text: string; variant?: 'body' | 'small' | 'quran' | 'mute' | 'danger' }

/** A chip that carries the exact request it stands for, so it cannot misfire. */
export type Suggestion = { label: string; query: string }

export type BotMessage =
  | { kind: 'text'; lines: Line[] }
  | {
      kind: 'chips'
      line: string
      hint?: string
      items: { label: string; query: string }[]
      /** Set once a choice was taken: the question is spent and its chips do nothing. */
      used?: boolean
    }
  | { kind: 'greeting'; title: string; sub: string }
  | {
      kind: 'ayah'
      surah: number
      ayah: number
      reciter?: string
      /** The exact recording (key/rewaya/tilawa) the card must play, when one was resolved. */
      reciterId?: string
      note?: string
      confirm?: boolean
      /** Set when the card is a range: the player runs from `ayah` to `to` in order. */
      to?: number
      /** The surah spans a range covers, in order (a juz can cross surahs). */
      segments?: { surah: number; from: number; to: number }[]
      /** The range named in his words, e.g. «الجزء ٣» or «الآيات ٥–١٢». */
      label?: string
      /** A translation or tafsir shown under the Arabic verse, with its own attribution. */
      edition?: { id: string; kind: 'translation' | 'tafsir' }
    }
  | { kind: 'tafsir'; surah: number; ayah: number }
  // A request for a translation or a tafsir that did not name one: the card asks,
  // with the app's own choices, instead of picking a default for him.
  | { kind: 'ask-translation'; surah: number; ayah: number }
  | { kind: 'ask-tafsir'; surah: number; ayah: number }
  // An ayah number with no surah. The number and the edition request wait here until
  // he names the surah, either on a chip or by typing it.
  | {
      kind: 'ask-surah'
      ayah: number
      tafsir: string | null
      translation: string | null
      wantsTafsir: boolean
      wantsTranslation: boolean
    }
  | { kind: 'play'; surah: number; reciter: string; rewaya: string; note?: string }
  | { kind: 'radio'; stations: RadioStation[] }
  | { kind: 'audio-list'; title: string; items: AudioItem[]; speakers: Speaker[] }
  | { kind: 'section-ask'; title: string }
  | { kind: 'video'; speaker: string; url: string; pick?: VideoCard }
  | { kind: 'reels'; clips: { title: string; url: string }[] }
  | { kind: 'item'; title: string; subtitle: string; speaker: string; image: string; url: string }
  // Verses that are close to what he typed but not an exact quote: shown as text to
  // choose from, never played in his place.
  | { kind: 'verse-choice'; items: { surah: number; ayah: number }[] }
  | {
      kind: 'notfound'
      query: string
      /** Real, resolvable next steps — never the query that just failed. */
      suggestions?: Suggestion[]
    }
  // A reciter named by a phrase the app does not know: it asks instead of quietly
  // playing someone else in his place.
  | { kind: 'reciter-miss'; phrase: string; suggestions: Suggestion[] }

export type Message =
  | { id: string; role: 'user'; text: string; at: string }
  | ({ id: string; role: 'bot'; at: string } & BotMessage)

let counter = 0
export function nextId(prefix = 'm'): string {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}-${counter}`
}
