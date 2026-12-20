import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { arabic } from '../lib/arabic'
import * as C from '../lib/corpus'
import { playAyahWith, playSurahWith } from '../lib/play'
import {
  DEFAULT_TAFSIR,
  DEFAULT_TRANSLATION,
  fetchEdition,
  isRtl,
  labelOf,
  rememberTafsir,
  rememberTranslation,
  storedTafsir,
  storedTranslation,
  TAFSIRS,
  TRANSLATIONS,
} from '../lib/tafsir'
import type { Edition } from '../lib/tafsir'
import { usePlayer } from '../state/player'
import { IconBack, IconPlay } from '../components/Icons'

type Picker = 'tafsir' | 'translation' | null

/**
 * The editions a request named, handed in when the page is opened. A named edition is
 * what he asked for, so it is shown as-is; it is not written back as his saved choice,
 * because one request is not a preference.
 */
export type AyahEditions = { tafsir?: string | null; translation?: string | null }

function lastReciterName(): string {
  try {
    return window.localStorage.getItem('rattel:lastReciter') ?? ''
  } catch {
    return ''
  }
}

/** One ayah, read properly: the verse, its tafsir and a translation, chosen and kept. */
export function AyahPage({
  surahNumber,
  ayahNumber,
  editions,
  onClose,
}: {
  surahNumber: number
  ayahNumber: number
  editions?: AyahEditions
  onClose: () => void
}) {
  const player = usePlayer()
  const surah = C.surah(surahNumber)
  const ayah = useMemo(
    () => C.ayahs(surahNumber).find((a) => a.number === ayahNumber),
    [surahNumber, ayahNumber],
  )

  const [tafsirId, setTafsirId] = useState(
    () => editions?.tafsir || storedTafsir() || DEFAULT_TAFSIR,
  )
  const [translationId, setTranslationId] = useState(
    () => editions?.translation || storedTranslation() || DEFAULT_TRANSLATION,
  )
  const [tafsirText, setTafsirText] = useState('')
  const [translationText, setTranslationText] = useState('')
  const [tafsirState, setTafsirState] = useState<'loading' | 'done' | 'error'>('loading')
  const [translationState, setTranslationState] = useState<'loading' | 'done' | 'error'>('loading')
  const [picker, setPicker] = useState<Picker>(null)
  const [copied, setCopied] = useState(false)
  const [noAudio, setNoAudio] = useState(false)

  useEffect(() => {
    let alive = true
    setTafsirState('loading')
    fetchEdition(tafsirId, surahNumber, ayahNumber)
      .then((text) => {
        if (!alive) return
        setTafsirText(text)
        setTafsirState('done')
      })
      .catch(() => {
        if (alive) setTafsirState('error')
      })
    return () => {
      alive = false
    }
  }, [tafsirId, surahNumber, ayahNumber])

  useEffect(() => {
    let alive = true
    setTranslationState('loading')
    fetchEdition(translationId, surahNumber, ayahNumber)
      .then((text) => {
        if (!alive) return
        setTranslationText(text)
        setTranslationState('done')
      })
      .catch(() => {
        if (alive) setTranslationState('error')
      })
    return () => {
      alive = false
    }
  }, [translationId, surahNumber, ayahNumber])

  const choose = useCallback((edition: Edition, kind: Exclude<Picker, null>) => {
    if (kind === 'tafsir') {
      setTafsirId(edition.id)
      rememberTafsir(edition.id)
    } else {
      setTranslationId(edition.id)
      rememberTranslation(edition.id)
    }
    setPicker(null)
  }, [])

  const play = () => {
    if (playAyahWith(player, surahNumber, ayahNumber, lastReciterName())) return
    if (playSurahWith(player, surahNumber, lastReciterName())) return
    setNoAudio(true)
  }

  const copy = async () => {
    const text = `«${ayah?.text ?? ''}»\nسورة ${surah?.name ?? ''} · الآية ${arabic(ayahNumber)}`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const share = async () => {
    const text = `«${ayah?.text ?? ''}»\nسورة ${surah?.name ?? ''} · الآية ${arabic(ayahNumber)}`
    const nav = navigator as Navigator & { share?: (data: { text: string }) => Promise<void> }
    if (nav.share) {
      try {
        await nav.share({ text })
        return
      } catch {
        /* the user dismissed it */
      }
    }
    void copy()
  }

  const renderPicker = (kind: Exclude<Picker, null>) => {
    const list = kind === 'tafsir' ? TAFSIRS : TRANSLATIONS
    const current = kind === 'tafsir' ? tafsirId : translationId
    return (
      <motion.div
        className="edition-list"
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
      >
        {list.map((edition) => (
          <button
            key={edition.id}
            type="button"
            className={`edition-item ${edition.id === current ? 'is-active' : ''}`}
            onClick={() => choose(edition, kind)}
          >
            <span className="grow" dir={edition.rtl ? 'rtl' : 'ltr'} style={{ textAlign: 'start' }}>
              {edition.label}
            </span>
            {edition.id === current ? <span>✓</span> : null}
          </button>
        ))}
      </motion.div>
    )
  }

  return (
    <motion.div
      className="page-overlay"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <div className="page-overlay__panel">
        <div className="page-head">
          <button type="button" className="icon-button" aria-label="رجوع" onClick={onClose}>
            <IconBack size={19} />
          </button>
          <div className="grow">
            <div className="page-head__title ellipsis">
              سورة {surah?.name ?? ''} · الآية {arabic(ayahNumber)}
            </div>
            <div className="page-head__sub">{surah?.type ?? ''}</div>
          </div>
          <button type="button" className="player__close" aria-label="تشغيل الآية" onClick={play}>
            <IconPlay size={16} />
          </button>
        </div>

        <div className="screen__body scroll">
          <div className="reading">
            <div className="ayah-hero">
              <div className="ayah-hero__text">{ayah?.text ?? 'جارٍ تحضير المصحف…'}</div>
              <div className="ayah-hero__ref">
                سورة {surah?.name ?? ''} · الآية {arabic(ayahNumber)}
              </div>
            </div>

            {noAudio ? (
              <div className="reading-body" style={{ color: 'var(--text-mute)', fontSize: 13 }}>
                القارئ اللي اخترته مالوش تسجيل للسورة دي عندنا.
              </div>
            ) : null}
            <div className="reading-actions">
              <button type="button" className="chip" onClick={play}>
                تشغيل الآية
              </button>
              <button type="button" className="chip" onClick={copy}>
                {copied ? 'تم النسخ' : 'نسخ'}
              </button>
              <button type="button" className="chip" onClick={share}>
                مشاركة
              </button>
            </div>

            <div className="reading-head">
              <span className="reading-title">التفسير</span>
              <button
                type="button"
                className="chip"
                onClick={() => setPicker(picker === 'tafsir' ? null : 'tafsir')}
              >
                {labelOf(tafsirId)}
              </button>
            </div>
            {picker === 'tafsir' ? renderPicker('tafsir') : null}
            <div className="reading-body reading-body--arabic" dir="rtl">
              {tafsirState === 'loading' ? 'جارٍ تحميل التفسير…' : null}
              {tafsirState === 'error' ? 'تعذّر تحميل التفسير الآن، حاول مرة أخرى' : null}
              {tafsirState === 'done' ? tafsirText : null}
            </div>

            <div className="reading-head">
              <span className="reading-title">الترجمة</span>
              <button
                type="button"
                className="chip"
                onClick={() => setPicker(picker === 'translation' ? null : 'translation')}
              >
                {labelOf(translationId)}
              </button>
            </div>
            {picker === 'translation' ? renderPicker('translation') : null}
            <div
              className="reading-body reading-body--dim"
              dir={isRtl(translationId) ? 'rtl' : 'ltr'}
              style={{ textAlign: isRtl(translationId) ? 'right' : 'left' }}
            >
              {translationState === 'loading' ? 'جارٍ تحميل الترجمة…' : null}
              {translationState === 'error' ? 'تعذّر تحميل الترجمة الآن، حاول مرة أخرى' : null}
              {translationState === 'done' ? translationText : null}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  )
}
