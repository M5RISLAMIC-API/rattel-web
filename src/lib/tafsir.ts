import { read, write } from './storage'

/**
 * Tafsir and translation for a single ayah. The m5rislamic-api worker serves no such
 * route, so these come from the alquran.cloud edition API, exactly the editions the
 * Kotlin app offers. The chosen edition is kept across launches.
 */
export type Edition = { id: string; label: string; rtl: boolean }

export const TAFSIRS: Edition[] = [
  { id: 'ar.muyassar', label: 'التفسير الميسر', rtl: true },
  { id: 'ar.katheer', label: 'تفسير ابن كثير', rtl: true },
  { id: 'ar.saadi', label: 'تفسير السعدي', rtl: true },
  { id: 'ar.tabari', label: 'تفسير الطبري', rtl: true },
  { id: 'ar.qurtubi', label: 'تفسير القرطبي', rtl: true },
  { id: 'ar.baghawi', label: 'تفسير البغوي', rtl: true },
  { id: 'ar.jalalayn', label: 'تفسير الجلالين', rtl: true },
]

export const TRANSLATIONS: Edition[] = [
  { id: 'en.sahih', label: 'English · Sahih International', rtl: false },
  { id: 'en.pickthall', label: 'English · Pickthall', rtl: false },
  { id: 'fr.hamidullah', label: 'Français · Hamidullah', rtl: false },
  { id: 'id.indonesian', label: 'Bahasa Indonesia', rtl: false },
  { id: 'tr.diyanet', label: 'Türkçe · Diyanet', rtl: false },
  { id: 'es.cortes', label: 'Español · Cortés', rtl: false },
  { id: 'ur.jalandhry', label: 'اردو · جالندھری', rtl: true },
  { id: 'bn.bengali', label: 'বাংলা', rtl: false },
]

export const DEFAULT_TAFSIR = 'ar.muyassar'
export const DEFAULT_TRANSLATION = 'en.sahih'

/**
 * The choices an unspecified request is asked with. The app names four languages and
 * offers Arabic as tafsir, because the app has no Arabic *translation* of its own: an
 * Arabic reader is reading the tafsir. The parser still recognises the other editions
 * (Spanish, Urdu, Bengali, Pickthall) when they are named outright.
 */
export type Choice = { label: string; id: string }

export const LANGUAGE_CHOICES: Choice[] = [
  { label: 'إنجليزي', id: 'en.sahih' },
  { label: 'فرنسي', id: 'fr.hamidullah' },
  { label: 'تركي', id: 'tr.diyanet' },
  { label: 'إندونيسي', id: 'id.indonesian' },
]

export const TAFSIR_CHOICES: Choice[] = [
  { label: 'الميسر', id: 'ar.muyassar' },
  { label: 'ابن كثير', id: 'ar.katheer' },
  { label: 'السعدي', id: 'ar.saadi' },
  { label: 'الطبري', id: 'ar.tabari' },
  { label: 'القرطبي', id: 'ar.qurtubi' },
  { label: 'البغوي', id: 'ar.baghawi' },
  { label: 'الجلالين', id: 'ar.jalalayn' },
]

const BASE = 'https://api.alquran.cloud/v1/ayah/'
const cache = new Map<string, string>()

export function labelOf(id: string): string {
  return [...TAFSIRS, ...TRANSLATIONS].find((e) => e.id === id)?.label ?? id
}

export function isRtl(id: string): boolean {
  return [...TAFSIRS, ...TRANSLATIONS].find((e) => e.id === id)?.rtl ?? true
}

export function storedTafsir(): string {
  return read('rattel:tafsir') || DEFAULT_TAFSIR
}

export function storedTranslation(): string {
  return read('rattel:translation') || DEFAULT_TRANSLATION
}

export function rememberTafsir(id: string): void {
  write('rattel:tafsir', id)
}

export function rememberTranslation(id: string): void {
  write('rattel:translation', id)
}

/** One edition's text for one ayah; cached per edition+ayah for the session. */
export async function fetchEdition(edition: string, surah: number, ayah: number): Promise<string> {
  const key = `${edition}:${surah}:${ayah}`
  const hit = cache.get(key)
  if (hit) return hit

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const res = await fetch(`${BASE}${surah}:${ayah}/${edition}`, { signal: controller.signal })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const body = (await res.json()) as { data?: { text?: string } }
    const text = body.data?.text?.trim()
    if (!text) throw new Error('empty')
    cache.set(key, text)
    return text
  } finally {
    clearTimeout(timer)
  }
}
