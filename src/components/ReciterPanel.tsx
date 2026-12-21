import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { arabic } from '../lib/arabic'
import * as C from '../lib/corpus'
import { phrase } from '../lib/normalizer'
import { thumbById } from '../lib/images'
import { cachedReaders } from '../lib/library'
import { resolvePlay } from '../lib/answers'
import { usePlayer } from '../state/player'
import type { Reciter } from '../lib/types'
import { IconClose, IconPlay, IconSearch } from './Icons'
import { Photo } from './Monogram'

/**
 * The reciters, at the side of the chat. Picking one only sets the default for
 * the next request — it never touches what is playing or what a card points at.
 */
export function ReciterPanel({
  open,
  onClose,
  onPick,
  picked,
}: {
  open: boolean
  onClose: () => void
  onPick: (name: string) => void
  picked: string
}) {
  const reduced = useReducedMotion()
  const player = usePlayer()
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState('')
  const readers = cachedReaders()

  /**
   * The filter compares in the match space, not raw text: the listings are closed up
   * («عبدالباسط عبدالصمد»), so «عبد الباسط» with a space, or the same name with other
   * harakat or an alef variant, has to find it. Both sides lose harakat, tatweel and
   * whitespace and fold أ إ آ ٱ → ا, ى ي ئ → ي, ة → ه before the comparison.
   */
  const list = useMemo(() => {
    const seen = new Set<string>()
    const squash = (value: string) => phrase(value).replace(/\s+/g, '')
    const q = squash(query)
    return readers.filter((r: Reciter) => {
      const key = r.id.split('/')[0]
      if (seen.has(key)) return false
      if (q) {
        const fields = [r.name, r.englishName, r.country, r.rewaya, r.tilawa]
        if (!fields.some((field) => squash(field ?? '').includes(q))) return false
      }
      seen.add(key)
      return true
    })
  }, [readers, query])

  const play = (reciter: Reciter, surah: number) => {
    const resolved = resolvePlay(surah, reciter.name, '', readers)
    if (resolved && !resolved.missing) player.playQueue(resolved.queue, resolved.start)
  }

  // Portalled to the body: inside the chat screen the panel would be trapped in
  // that screen's stacking context and the tab bar would paint over it.
  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div className="rpanel__scrim" onClick={onClose} aria-hidden />
      ) : null}
      {open ? (
        <motion.aside
          className="rpanel"
          initial={reduced ? { opacity: 0 } : { x: 24, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={reduced ? { opacity: 0 } : { x: 24, opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <div className="rpanel__head">
            <div className="grow">
              <div className="rpanel__title">القرّاء</div>
              <div className="rpanel__sub">
                {picked ? `الافتراضي دلوقتي: ${picked}` : 'اختر قارئًا لطلباتك الجاية'}
              </div>
            </div>
            <button type="button" className="rpanel__close" aria-label="إغلاق" onClick={onClose}>
              <IconClose size={16} />
            </button>
          </div>

          <div className="rpanel__search">
            <IconSearch size={16} />
            <input
              className="rpanel__input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="دوّر على قارئ…"
              aria-label="بحث عن قارئ"
            />
          </div>

          <div className="rpanel__list scroll">
            {!list.length ? <div className="empty">مفيش قارئ بالاسم ده</div> : null}
            {list.map((r) => {
              const key = r.id.split('/')[0]
              const isOpen = openId === key
              const numbers = r.surahs.length ? r.surahs : Array.from({ length: 114 }, (_, i) => i + 1)
              return (
                <div key={r.id} className={`rpanel__item ${isOpen ? 'is-open' : ''}`}>
                  <div className="rpanel__row">
                    <button type="button" className="rpanel__person" onClick={() => setOpenId(isOpen ? '' : key)}>
                      <Photo src={thumbById(r.id) ?? r.imgUrl} name={r.name} size={40} className="rpanel__art" />
                      <span className="grow rpanel__text">
                        <span className="rpanel__name ellipsis">{r.name}</span>
                        <span className="rpanel__meta ellipsis">
                          {[r.rewaya || r.tilawa, r.country].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="chip rpanel__pick"
                      onClick={() => onPick(r.name)}
                      aria-pressed={picked === r.name}
                    >
                      {picked === r.name ? 'مختار ✓' : 'اختيار'}
                    </button>
                  </div>
                  {isOpen ? (
                    <div className="rpanel__surahs">
                      {numbers.map((n) => {
                        const s = C.surah(n)
                        if (!s) return null
                        return (
                          <button key={n} type="button" className="rpanel__surah" onClick={() => play(r, n)}>
                            <span className="grow ellipsis">
                              {s.name} <span className="rpanel__ayahs">{arabic(s.ayahs)}</span>
                            </span>
                            <IconPlay size={13} />
                          </button>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
              )
            })}
            {!list.length ? <div className="empty">ما لقيتش قارئ بالاسم ده.</div> : null}
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>,
    document.body,
  )
}
