import { audioPath, legacyAudioPath, origin } from './api'

/**
 * Every place the app can get a recitation from, in the order it should try them:
 * the reader's own recording, the short-key route, then a verified full-surah CDN
 * folder. Port of AudioSources.kt.
 *
 * A reader id carries three segments — `Abdulbasitabdulsamad/hafs-an-asim/murattal`,
 * `Mahmoudalhosary/warsh-an-nafi/murattal`: the key, the rewaya and the tilawa. Audio
 * is filed per rewaya and tilawa, so every table here is keyed by the whole id. Keyed
 * by the short key, a مرتّل request was served the مجوّد folder and a ورش request the
 * حفص one — a different recitation than the one he asked for, which is what he heard.
 */
const AYAH_FOLDERS: Record<string, string> = {
  'Mohammedalminshawi/hafs-an-asim/murattal': 'Minshawy_Murattal_128kbps',
  'Mohammedalminshawi/hafs-an-asim/mujawwad': 'Minshawy_Mujawwad_64kbps',
  'Mahmoudalhosary/hafs-an-asim/murattal': 'Husary_128kbps',
  'Mahmoudalhosary/hafs-an-asim/muallim': 'Husary_Muallim_128kbps',
  'Abdulbasitabdulsamad/hafs-an-asim/murattal': 'Abdul_Basit_Murattal_192kbps',
  'Abdulbasitabdulsamad/hafs-an-asim/mujawwad': 'Abdul_Basit_Mujawwad_128kbps',
  'Maherelmuaiqly/hafs-an-asim/murattal': 'MaherAlMuaiqly128kbps',
  'Saudalshuraim/hafs-an-asim/murattal': 'Saood_ash-Shuraym_128kbps',
}

const CDN_FOLDERS: Record<string, string> = {
  'Mohammedalminshawi/hafs-an-asim/murattal': 'muhammad-minshawi/r1',
}

/** The folder for exactly this recording, or null: never another rewaya's folder. */
function folderFor(table: Record<string, string>, reciterId: string): string | null {
  const id = reciterId.trim().replace(/^\/+|\/+$/g, '')
  return table[id] ?? null
}

function pad(n: number): string {
  return n < 10 ? '00' + n : n < 100 ? '0' + n : String(n)
}

export function directCdn(reciterId: string, surahNumber: number): string | null {
  const folder = folderFor(CDN_FOLDERS, reciterId)
  return folder ? `https://cdn.mp3quran.net/audio/${folder}/${pad(surahNumber)}.mp3` : null
}

/** True when we know a working per-ayah or CDN folder for this reciter. */
export const VERIFIED_KEYS = Object.keys(AYAH_FOLDERS)

export function hasVerifiedAudio(reciterId: string): boolean {
  return Boolean(folderFor(AYAH_FOLDERS, reciterId) || folderFor(CDN_FOLDERS, reciterId))
}

/** A single ayah file, when this reciter has a per-ayah set. */
export function ayahFile(reciterId: string, surahNumber: number, ayah: number): string | null {
  const folder = folderFor(AYAH_FOLDERS, reciterId)
  return folder ? `https://everyayah.com/data/${folder}/${pad(surahNumber)}${pad(ayah)}.mp3` : null
}

/**
 * True when this track is a file we can save: API audio routes and real media
 * files, never a YouTube link and never a live radio stream.
 */
export function isDownloadable(url: string): boolean {
  if (!url) return false
  if (/youtu\.?be|youtube\.com/.test(url)) return false
  if (url.startsWith('/audio/') || url.startsWith('/Qari/')) return true
  if (/\.(mp3|m4a|mp4|ogg|aac)(\?|$)/i.test(url)) return true
  if (/everyayah|mp3quran|archive\.org|qurancdn/i.test(url)) return true
  return false
}

/**
 * The full fallback chain for a surah: the reader's own recording first, then the old
 * short-key route (same reader, default recording), then a verified CDN folder. When
 * none of them has it the caller says he has no recording — another reciter's file is
 * never played in its place.
 */
export function candidates(reciterId: string, surahNumber: number): string[] {
  const path = audioPath(reciterId, surahNumber)
  const legacy = legacyAudioPath(reciterId, surahNumber)
  const list = [origin() + path]
  if (legacy !== path) list.push(origin() + legacy)
  const cdn = directCdn(reciterId, surahNumber)
  if (cdn) list.push(cdn)
  return list
}
