import { useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { useVoiceInput } from '../lib/voice'
import { IconMic } from './Icons'

/**
 * The app's listening sheet, on the web: a large mic that breathes while it hears him,
 * the words appearing under it as he speaks, our own Arabic for every error, and the
 * two actions always laid out so neither can be clipped. Port of VoiceSheet.kt.
 *
 * A browser with no recogniser opens the same sheet and says so in the status line,
 * with retry hidden — never a dead button and no explanation.
 */
export function VoiceSheet({
  open,
  hint = 'اتكلم دلوقتي…',
  onClose,
  onText,
}: {
  open: boolean
  hint?: string
  onClose: () => void
  onText: (text: string) => void
}) {
  const reduced = useReducedMotion()
  if (!open) return null
  // Straight onto the body: a sheet nested inside the screen column would be clipped
  // by it, and the tab bar would draw over the card's own actions.
  return createPortal(
    <VoiceSheetBody hint={hint} reduced={Boolean(reduced)} onClose={onClose} onText={onText} />,
    document.body,
  )
}

function VoiceSheetBody({
  hint,
  reduced,
  onClose,
  onText,
}: {
  hint: string
  reduced: boolean
  onClose: () => void
  onText: (text: string) => void
}) {
  const finish = useCallback(
    (text: string) => {
      onText(text)
      onClose()
    },
    [onClose, onText],
  )
  const mic = useVoiceInput(finish)

  useEffect(() => {
    // The sheet listens as soon as it opens, like the app's dialog.
    mic.start()
    return () => mic.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const listening = mic.listening
  const live = mic.error ? hint : mic.interim || hint
  const canRetry = Boolean(mic.error) && mic.supported

  return (
    <div className="voicesheet" role="dialog" aria-modal="true" aria-label="البحث بالصوت">
      <motion.div
        className="voicesheet__scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduced ? 0 : 0.18 }}
        onClick={() => {
          mic.stop()
          onClose()
        }}
      />
      <motion.div
        className="voicesheet__card"
        initial={reduced ? { opacity: 0 } : { y: 26, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 38, mass: 0.8 }}
      >
        <div className="voicesheet__micbox">
          <span className={`voicesheet__ring ${listening && !mic.error ? 'is-live' : ''}`} />
          <button
            type="button"
            className="voicesheet__mic"
            aria-label={listening ? 'بيسمع' : 'ابدأ التسجيل'}
            onClick={() => mic.start()}
          >
            <IconMic size={28} />
          </button>
        </div>

        <div className={`voicesheet__live ${mic.error ? 'is-dim' : ''}`.trim()}>{live}</div>
        <div className="voicesheet__status" role="status">
          {mic.error}
        </div>

        <div className="voicesheet__actions">
          {canRetry ? (
            <button type="button" className="voicesheet__btn voicesheet__btn--primary" onClick={() => mic.start()}>
              جرّب تاني
            </button>
          ) : null}
          <button
            type="button"
            className="voicesheet__btn voicesheet__btn--dim"
            onClick={() => {
              mic.stop()
              onClose()
            }}
          >
            إلغاء
          </button>
        </div>
      </motion.div>
    </div>
  )
}
