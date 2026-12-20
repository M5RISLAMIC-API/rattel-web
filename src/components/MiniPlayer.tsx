import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { usePlayer } from '../state/player'
import { IconClose, IconNext, IconPause, IconPlay } from './Icons'
import { Photo } from './Monogram'

/** The pinned bar for the library tabs; the conversation carries its own. */
export function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  const player = usePlayer()
  const reduced = useReducedMotion()
  const track = player.current

  return (
    <AnimatePresence>
      {track && (
        <motion.div
          className="mini"
          initial={reduced ? { opacity: 0 } : { y: 18, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reduced ? { opacity: 0 } : { y: 18, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 460, damping: 40 }}
          onClick={onOpen}
        >
          <Photo src={track.image} name={track.subtitle} size={40} className="mini__art" />
          <div className="mini__text">
            <div className="mini__title">{track.title}</div>
            <div className="mini__sub">{track.subtitle}</div>
          </div>
          <button
            type="button"
            className="mini__toggle"
            aria-label={player.playing ? 'إيقاف مؤقت' : 'تشغيل'}
            onClick={(e) => {
              e.stopPropagation()
              player.toggle()
            }}
          >
            {player.playing ? <IconPause size={16} /> : <IconPlay size={16} />}
          </button>
          <button
            type="button"
            className="mini__icon"
            aria-label="التالي"
            onClick={(e) => {
              e.stopPropagation()
              player.next()
            }}
          >
            <IconNext size={16} />
          </button>
          <button
            type="button"
            className="mini__icon"
            aria-label="إغلاق"
            onClick={(e) => {
              e.stopPropagation()
              player.stop()
            }}
          >
            <IconClose size={16} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
