import { motion, useReducedMotion } from 'framer-motion'
import { clock } from '../lib/arabic'
import { sameItem } from '../lib/itemIdentity'
import type { Track } from '../lib/types'
import { usePlayer, usePlayerTime } from '../state/player'
import { DownloadPill } from './DownloadPill'
import { IconNext, IconPause, IconPlay, IconPrev } from './Icons'
import { Photo } from './Monogram'
import { Seek } from './Seek'

export type PlayerCardProps = {
  queue: Track[]
  startAt?: number
  art?: string
  name: string
  rewaya?: string
  meta?: string
  downloadUrl?: string
  downloadTitle?: string
  note?: string
  onOpenFull?: () => void
}

/**
 * The player inside the answer bubble, top to bottom: the reciter's photo, his name,
 * the rewaya, what is being played, the progress line, and five controls. In an RTL
 * bar the first child sits on the right, so it reads −٥, previous, play, next, +٥.
 */
export function PlayerCard({
  queue,
  startAt = 0,
  art,
  name,
  rewaya,
  meta,
  downloadUrl,
  downloadTitle,
  note,
  onOpenFull,
}: PlayerCardProps) {
  const player = usePlayer()
  const time = usePlayerTime()
  const reduced = useReducedMotion()
  const track = queue[startAt]
  // Same recording, whatever origin each side carries: a card holds the API path while
  // the player may hold the absolute URL it resolved.
  const isCurrent = Boolean(track && sameItem(player.current?.url ?? '', track.url))
  const playing = isCurrent && player.playing
  const position = isCurrent ? time.position : 0
  const duration = isCurrent ? time.duration : 0

  if (!track) return null

  return (
    <div className="ip">
      <motion.div
        layoutId={isCurrent ? 'now-playing-art' : undefined}
        className={`ip__art ${onOpenFull ? 'ip__art--button' : ''}`}
        style={{ borderRadius: '50%', overflow: 'hidden' }}
        whileTap={reduced ? undefined : { scale: 0.97 }}
        onClick={onOpenFull}
        role={onOpenFull ? 'button' : undefined}
        tabIndex={onOpenFull ? 0 : undefined}
        aria-label={onOpenFull ? 'فتح المشغل' : undefined}
        onKeyDown={(e) => {
          if (onOpenFull && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            onOpenFull()
          }
        }}
      >
        <Photo src={art} name={name} size={72} />
      </motion.div>

      <div className="ip__name">{name || 'قارئ'}</div>
      {rewaya ? <div className="ip__rewaya">{rewaya}</div> : null}
      {meta ? <div className="ip__meta">{meta}</div> : null}

      <div className="ip__times">
        <span className="ip__time">{isCurrent && duration <= 0 && player.preparing ? '…' : clock(position)}</span>
        <Seek
          position={position}
          duration={duration}
          onSeek={(ms) => {
            if (isCurrent) player.seekTo(ms)
          }}
        />
        <span className="ip__time">{duration > 0 ? clock(duration) : '٠:٠٠'}</span>
      </div>

      <div className="ip__controls">
        <button
          type="button"
          className="ctl"
          aria-label="رجوع ٥ ثوان"
          onClick={() => (isCurrent ? player.seekBy(-5000) : undefined)}
        >
          −٥
        </button>
        <button
          type="button"
          className="ctl ctl--ghost"
          aria-label="السابق"
          onClick={() => player.previous()}
          disabled={!player.current}
        >
          <IconPrev size={18} />
        </button>
        <motion.button
          type="button"
          className="ctl ctl--primary"
          aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'}
          whileTap={reduced ? undefined : { scale: 0.94 }}
          onClick={() => {
            if (isCurrent) player.toggle()
            else player.playQueue(queue, startAt)
          }}
        >
          {playing ? <IconPause size={22} /> : <IconPlay size={22} />}
        </motion.button>
        <button type="button" className="ctl ctl--ghost" aria-label="التالي" onClick={() => player.next()}>
          <IconNext size={18} />
        </button>
        <button
          type="button"
          className="ctl"
          aria-label="تقدّم ٥ ثوان"
          onClick={() => (isCurrent ? player.seekBy(5000) : undefined)}
        >
          +٥
        </button>
      </div>

      {note ? <div className="ip__note">{note}</div> : null}

      {downloadUrl ? (
        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'center' }}>
          <DownloadPill url={downloadUrl} title={downloadTitle || name} />
        </div>
      ) : null}
    </div>
  )
}
