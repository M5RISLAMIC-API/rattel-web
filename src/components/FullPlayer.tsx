import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { arabic, clock } from '../lib/arabic'
import { isDownloadable } from '../lib/audioSources'
import { usePlayer, usePlayerTime } from '../state/player'
import { DownloadPill } from './DownloadPill'
import { IconClose, IconNext, IconPause, IconPlay, IconPrev, IconStop } from './Icons'
import { Photo } from './Monogram'
import { Seek } from './Seek'

/** The full player: the card's photo grows into it and shrinks back when it closes. */
export function FullPlayer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const player = usePlayer()
  const time = usePlayerTime()
  const reduced = useReducedMotion()
  const track = player.current

  const downloadable = Boolean(track && isDownloadable(track.url))

  return (
    <AnimatePresence>
      {open && track && (
        <div className="player">
          <motion.div
            className="player__scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.22 }}
            onClick={onClose}
          />
          <motion.div
            className="player__sheet"
            initial={reduced ? { opacity: 0 } : { y: 26, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { y: 26, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 38, mass: 0.8 }}
          >
            <div className="player__grip" />
            <div className="player__top">
              <span className="player__eyebrow">قيد التشغيل</span>
              <button type="button" className="player__close" aria-label="إغلاق" onClick={onClose}>
                <IconClose size={18} />
              </button>
            </div>

            <div className="player__art-wrap">
              <motion.div
                className="player__ring"
                animate={reduced ? undefined : { rotate: 360 }}
                transition={{ duration: 26, ease: 'linear', repeat: Infinity }}
              />
              <motion.div layoutId="now-playing-art" className="player__art">
                <Photo src={track.image} name={track.subtitle} size={260} />
              </motion.div>
            </div>

            <div className="player__title">{track.title}</div>
            <div className="player__sub">{track.subtitle}</div>
            {player.queue.length > 1 && (
              <div className="player__context">
                {`${arabic(player.index + 1)} من ${arabic(player.queue.length)}`}
              </div>
            )}

            <div className="player__seek">
              <Seek position={time.position} duration={time.duration} onSeek={player.seekTo} large />
              <div className="player__times">
                <span>{clock(time.position)}</span>
                <span>{clock(time.duration)}</span>
              </div>
            </div>

            {player.error ? <div className="player__error">{player.error}</div> : null}

            <div className="player__controls">
              <button type="button" className="ctl" aria-label="رجوع ١٠ ثوان" onClick={() => player.seekBy(-10000)}>
                −١٠
              </button>
              <button type="button" className="ctl ctl--ghost" aria-label="السابق" onClick={() => player.previous()}>
                <IconPrev size={20} />
              </button>
              <motion.button
                type="button"
                className="ctl ctl--primary"
                aria-label={player.playing ? 'إيقاف مؤقت' : 'تشغيل'}
                whileTap={reduced ? undefined : { scale: 0.94 }}
                onClick={() => player.toggle()}
              >
                {player.playing ? <IconPause size={26} /> : <IconPlay size={26} />}
              </motion.button>
              <button type="button" className="ctl ctl--ghost" aria-label="التالي" onClick={() => player.next()}>
                <IconNext size={20} />
              </button>
              <button type="button" className="ctl" aria-label="تقدّم ١٠ ثوان" onClick={() => player.seekBy(10000)}>
                +١٠
              </button>
            </div>

            <div className="player__footer">
              {downloadable ? (
                <DownloadPill url={track.url} title={track.title} />
              ) : (
                <span className="mute" style={{ fontSize: 12 }}>
                  {track.url.includes('/radios/') ? 'البث المباشر لا يُنزَّل' : 'لا يوجد ملف للتنزيل'}
                </span>
              )}
              <button
                type="button"
                className="chip"
                onClick={() => {
                  player.stop()
                  onClose()
                }}
              >
                <IconStop size={14} />
                <span style={{ marginInlineStart: 6 }}>إيقاف</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
