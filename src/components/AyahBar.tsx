import { useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { arabic, clock } from '../lib/arabic'
import { VERIFIED_KEYS, ayahFile } from '../lib/audioSources'
import * as Api from '../lib/api'
import * as C from '../lib/corpus'
import { thumbById } from '../lib/images'
import { sameItem } from '../lib/itemIdentity'
import { cachedReaders } from '../lib/library'
import { firstTilawa, hasSurah, reciterByName } from '../lib/resolver'
import { usePlayer, usePlayerTime } from '../state/player'
import type { Reciter } from '../lib/types'
import { IconPause, IconPlay } from './Icons'
import { Photo } from './Monogram'
import { Seek } from './Seek'

/**
 * The exact recordings whose per-ayah files we can point at with certainty. Keyed by
 * the whole reader id: one entry per rewaya and tilawa, not one per reader name.
 */
export const PICKABLE = VERIFIED_KEYS

/**
 * The strip under an ayah: who is reciting it, play/pause, where he is in the
 * file. It is a view of the one player, never a second one — the same owner the
 * recitation cards, the mini bar and the full player read.
 */
export function AyahBar({
  surah,
  ayah,
  reciterName = '',
  reciterId,
  pickable = false,
  onPick,
}: {
  surah: number
  ayah: number
  reciterName?: string
  /** The exact recording to play, when the answer resolved one. */
  reciterId?: string
  pickable?: boolean
  onPick?: (name: string) => void
}) {
  const player = usePlayer()
  const time = usePlayerTime()
  const reduced = useReducedMotion()
  const [open, setOpen] = useState(false)
  const readers = cachedReaders()

  const chosen = useMemo(() => {
    if (reciterId) {
      const exact = readers.find((r) => r.id === reciterId)
      if (exact) return exact
    }
    const pick = (reciterName ? reciterByName(reciterName, readers, surah) : null) ?? readers[0]
    return pick ? firstTilawa(pick, readers) : null
  }, [reciterId, reciterName, readers, surah])

  if (!chosen) return null

  const single = ayahFile(chosen.id, surah, ayah)
  const url = single ?? Api.audioPath(chosen.id, surah)
  const isCurrent = sameItem(player.current?.url ?? '', url)
  const playing = isCurrent && player.playing
  const position = isCurrent ? time.position : 0
  const duration = isCurrent ? time.duration : 0
  const surahName = C.surah(surah)?.name ?? ''
  const art = thumbById(chosen.id) ?? chosen.imgUrl

  const toggle = () => {
    if (isCurrent) {
      player.toggle()
      return
    }
    if (single) {
      player.playTrack({
        title: 'سورة ' + surahName + ' · الآية ' + arabic(ayah),
        subtitle: chosen.name + ' · آية ' + arabic(ayah),
        url: single,
        image: art,
      })
      return
    }
    // No per-ayah set for this recording: the surah itself, built from the exact id —
    // playing by name would fall back to the reader's default rewaya (a ورش request
    // played حفص this way).
    if (hasSurah(chosen, surah)) {
      const surahName = C.surah(surah)?.name ?? ''
      player.playTrack({
        title: 'سورة ' + surahName,
        subtitle: chosen.name + (chosen.rewaya ? ' · ' + chosen.rewaya : ''),
        url: Api.audioPath(chosen.id, surah),
        image: art,
      })
    }
  }

  const seen = new Set<string>()
  const list = readers.filter((r: Reciter) => {
    const key = r.id.split('/')[0]
    if (!PICKABLE.includes(r.id) || seen.has(key)) return false
    seen.add(key)
    return true
  })

  return (
    <div className="ayahbar">
      <div className="ayahbar__row">
        <Photo src={art} name={chosen.name} size={38} className="ayahbar__art" />
        <div className="grow ayahbar__text">
          <div className="ayahbar__name ellipsis">{chosen.name}</div>
          <div className="ayahbar__sub ellipsis">
            {[chosen.rewaya || chosen.tilawa, single ? 'آية ' + arabic(ayah) : 'السورة كاملة']
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
        <div className="ayahbar__time">{duration > 0 ? `${clock(position)} / ${clock(duration)}` : clock(0)}</div>
        <motion.button
          type="button"
          className="ayahbar__btn"
          aria-label={playing ? 'إيقاف' : 'تشغيل'}
          whileTap={reduced ? undefined : { scale: 0.92 }}
          onClick={toggle}
        >
          {playing ? <IconPause size={16} /> : <IconPlay size={16} />}
        </motion.button>
      </div>

      <div className="ayahbar__bar">
        <Seek position={position} duration={duration} onSeek={(ms) => isCurrent && player.seekTo(ms)} />
      </div>

      {pickable ? (
        <>
          <button type="button" className="chip ayahbar__pick" onClick={() => setOpen((v) => !v)}>
            القارئ: {chosen.name}
          </button>
          {open ? (
            <div className="ayahbar__list">
              {list.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`edition-item ${r.id.split('/')[0] === chosen.id.split('/')[0] ? 'is-active' : ''}`}
                  onClick={() => {
                    setOpen(false)
                    onPick?.(r.name)
                  }}
                >
                  <span className="grow" style={{ textAlign: 'start' }}>
                    {r.name}
                  </span>
                  {r.id.split('/')[0] === chosen.id.split('/')[0] ? <span>✓</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
