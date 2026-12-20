import { ayahFile } from './audioSources'
import { arabic } from './arabic'
import * as C from './corpus'
import { resolvePlay } from './answers'
import { cachedReaders } from './library'
import { firstTilawa, reciterByName } from './resolver'
import type { Track } from './types'

type PlayApi = {
  playTrack: (track: Track) => void
  playQueue: (tracks: Track[], startAt: number) => void
}

/**
 * Play one ayah from the per-ayah chain, falling back to the whole surah when the
 * reciter has no ayah-by-ayah set — the same order ChatFragment.playAyah() uses.
 */
export function playAyahWith(api: PlayApi, surah: number, ayah: number, reciterName = ''): boolean {
  const readers = cachedReaders()
  const pick = (reciterName ? reciterByName(reciterName, readers) : null) ?? readers[0]
  if (!pick) return false
  const chosen = firstTilawa(pick, readers)
  const url = ayahFile(chosen.id, surah, ayah)
  if (!url) return false
  const surahName = C.surah(surah)?.name ?? ''
  api.playTrack({
    title: 'سورة ' + surahName + ' · الآية ' + arabic(ayah),
    subtitle: chosen.name + ' · آية ' + arabic(ayah),
    url,
    image: chosen.imgUrl,
  })
  return true
}

/**
 * The whole surah as a queue for the named (or default) reciter. False when that
 * reciter has no recording of this surah — nothing is started in its place.
 */
export function playSurahWith(api: PlayApi, surah: number, reciterName = ''): boolean {
  const resolved = resolvePlay(surah, reciterName, '', cachedReaders())
  if (!resolved || resolved.missing) return false
  api.playQueue(resolved.queue, resolved.start)
  return true
}
