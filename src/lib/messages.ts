import type { AudioItem, RadioStation, Speaker, VideoCard } from './types'

/** One line inside an answer card. */
export type Line = { text: string; variant?: 'body' | 'small' | 'quran' | 'mute' | 'danger' }

export type BotMessage =
  | { kind: 'text'; lines: Line[] }
  | { kind: 'greeting'; title: string; sub: string }
  | { kind: 'ayah'; surah: number; ayah: number; reciter?: string; note?: string; confirm?: boolean }
  | { kind: 'tafsir'; surah: number; ayah: number }
  | { kind: 'play'; surah: number; reciter: string; rewaya: string; note?: string }
  | { kind: 'radio'; stations: RadioStation[] }
  | { kind: 'audio-list'; title: string; items: AudioItem[]; speakers: Speaker[] }
  | { kind: 'section-ask'; title: string }
  | { kind: 'video'; speaker: string; url: string; pick?: VideoCard }
  | { kind: 'reels'; clips: { title: string; url: string }[] }
  | { kind: 'item'; title: string; subtitle: string; speaker: string; image: string; url: string }
  | { kind: 'notfound'; query: string }

export type Message =
  | { id: string; role: 'user'; text: string; at: string }
  | ({ id: string; role: 'bot'; at: string } & BotMessage)

let counter = 0
export function nextId(prefix = 'm'): string {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}-${counter}`
}
