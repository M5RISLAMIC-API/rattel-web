import { audioPath, origin } from './api'

/**
 * Every place the app can get a recitation from, in the order it should try them:
 * the API route first, then the verified per-ayah CDN folders. Port of AudioSources.kt.
 */
const AYAH_FOLDERS: Record<string, string> = {
  // Keys are the API's own reciter keys, which is what `id.split('/')[0]` returns.
  Mohammedalminshawi: 'Minshawy_Murattal_128kbps',
  Mahmoudalhosary: 'Husary_128kbps',
  Abdulbasitabdulsamad: 'Abdul_Basit_Mujawwad_128kbps',
  Maherelmuaiqly: 'MaherAlMuaiqly128kbps',
  Saudalshuraim: 'Saood_ash-Shuraym_128kbps',
  // Older spellings, kept so a key rename on the API cannot silently drop audio.
  Abdulbasit: 'Abdul_Basit_Murattal_192kbps',
  MaherAlMuaiqly: 'MaherAlMuaiqly128kbps',
  SaoodAlShuraim: 'Saood_ash-Shuraym_128kbps',
}

const CDN_FOLDERS: Record<string, string> = {
  Mohammedalminshawi: 'muhammad-minshawi/r1',
}

function pad(n: number): string {
  return n < 10 ? '00' + n : n < 100 ? '0' + n : String(n)
}

function short(reciterId: string): string {
  return reciterId.split('/')[0]
}

export function directCdn(reciterId: string, surahNumber: number): string | null {
  const folder = CDN_FOLDERS[short(reciterId)]
  return folder ? `https://cdn.mp3quran.net/audio/${folder}/${pad(surahNumber)}.mp3` : null
}

/** True when we know a working per-ayah or CDN folder for this reciter. */
export const VERIFIED_KEYS = Object.keys(AYAH_FOLDERS)

export function hasVerifiedAudio(reciterId: string): boolean {
  const key = short(reciterId)
  return Boolean(AYAH_FOLDERS[key] || CDN_FOLDERS[key])
}

/** A single ayah file, when this reciter has a per-ayah set. */
export function ayahFile(reciterId: string, surahNumber: number, ayah: number): string | null {
  const folder = AYAH_FOLDERS[short(reciterId)]
  return folder ? `https://everyayah.com/data/${folder}/${pad(surahNumber)}${pad(ayah)}.mp3` : null
}

/**
 * True when this track is a file we can save: API audio routes and real media
 * files, never a YouTube link and never a live radio stream.
 */
export function isDownloadable(url: string): boolean {
  if (!url) return false
  if (/youtu\.?be|youtube\.com/.test(url)) return false
  if (url.startsWith('/audio/')) return true
  if (/\.(mp3|m4a|mp4|ogg|aac)(\?|$)/i.test(url)) return true
  if (/everyayah|mp3quran|archive\.org|qurancdn/i.test(url)) return true
  return false
}

/** The full fallback chain for a surah: the API route, then the direct CDN. */
export function candidates(reciterId: string, surahNumber: number): string[] {
  const path = audioPath(reciterId, surahNumber)
  const list = [origin() + path]
  const cdn = directCdn(reciterId, surahNumber)
  if (cdn) list.push(cdn)
  return list
}
