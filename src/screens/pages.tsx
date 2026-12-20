import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { arabic } from '../lib/arabic'
import * as Api from '../lib/api'
import * as C from '../lib/corpus'
import { ayahFile } from '../lib/audioSources'
import { resolvePlay } from '../lib/answers'
import { cachedReaders, ensureReaders, ensureRadios } from '../lib/library'
import { firstTilawa, hasSurah, reciterByName } from '../lib/resolver'
import { thumbById, thumbByUrl } from '../lib/images'
import { DEFAULT_TAFSIR, TAFSIRS, fetchEdition, labelOf, rememberTafsir, storedTafsir } from '../lib/tafsir'
import type { AudioItem, RadioStation, Reciter, Sheikh, Speaker } from '../lib/types'
import { usePlayer } from '../state/player'
import type { AudioEntry } from './AudioScreen'
import { IconBack, IconChevronLeft, IconPlay } from '../components/Icons'
import { Photo } from '../components/Monogram'

function PageHead({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) {
  return (
    <div className="page-head">
      <button type="button" className="icon-button" aria-label="رجوع" onClick={onClose}>
        <IconBack size={19} />
      </button>
      <div className="grow">
        <div className="page-head__title ellipsis">{title}</div>
        {sub ? <div className="page-head__sub ellipsis">{sub}</div> : null}
      </div>
    </div>
  )
}

function Overlay({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <motion.div
      className="page-overlay"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <div className={`page-overlay__panel ${wide ? 'page-overlay__panel--wide' : ''}`.trim()}>{children}</div>
    </motion.div>
  )
}

/** True from the width where a surah and its tafsir can sit side by side. */
function useWideReading(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1100px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1100px)')
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

function lastReciterName(): string {
  return window.localStorage.getItem('rattel:lastReciter') ?? ''
}

export function SurahPage({
  surahNumber,
  focusAyah,
  onClose,
}: {
  surahNumber: number
  focusAyah?: number
  onClose: () => void
}) {
  const player = usePlayer()
  const [ready, setReady] = useState(C.corpusReady())
  const [playing, setPlaying] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const wide = useWideReading()
  const [selected, setSelected] = useState(focusAyah ?? 1)
  const [tafsirId, setTafsirId] = useState(() => storedTafsir() || DEFAULT_TAFSIR)
  const [tafsirText, setTafsirText] = useState('')
  const [tafsirState, setTafsirState] = useState<'loading' | 'done' | 'error'>('loading')
  const [picker, setPicker] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const focusRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (ready) return
    void C.loadCorpus().then(() => setReady(true))
  }, [ready])

  useEffect(() => {
    if (focusRef.current) {
      focusRef.current.scrollIntoView({ block: 'center' })
    }
  }, [ready, focusAyah])

  const surah = C.surah(surahNumber)
  const ayahs = ready ? C.ayahs(surahNumber) : []

  // Reading mode: the tafsir of the ayah beside the ayat, on a wide screen.
  useEffect(() => {
    if (!wide) return
    let alive = true
    setTafsirState('loading')
    void fetchEdition(tafsirId, surahNumber, selected)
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
  }, [wide, tafsirId, surahNumber, selected])

  const playSurah = () => {
    const resolved = resolvePlay(surahNumber, lastReciterName(), '', cachedReaders())
    if (!resolved) return
    if (resolved.missing) {
      setNotice(`${resolved.reciter.name} مالوش تسجيل لسورة ${surah?.name ?? ''} عندنا.`)
      return
    }
    setNotice('')
    player.playQueue(resolved.queue, resolved.start)
  }

  const playAyah = (ayahNumber: number) => {
    const readers = cachedReaders()
    const pick = reciterByName(lastReciterName(), readers, surahNumber) ?? readers[0]
    if (!pick) return
    const chosen = firstTilawa(pick, readers)
    const url = ayahFile(chosen.id, surahNumber, ayahNumber)
    const name = C.surah(surahNumber)?.name ?? ''
    if (url) {
      setPlaying(ayahNumber)
      player.playTrack({
        title: 'سورة ' + name + ' · الآية ' + arabic(ayahNumber),
        subtitle: chosen.name + ' · آية ' + arabic(ayahNumber),
        url,
        image: chosen.imgUrl,
      })
    } else if (hasSurah(chosen, surahNumber)) {
      playSurah()
    } else {
      setNotice(`${chosen.name} مالوش تسجيل آية-بآية ولا تسجيل لسورة ${name} عندنا.`)
    }
  }

  return (
    <Overlay wide={wide}>
      <PageHead
        title={'سورة ' + (surah?.name ?? '')}
        sub={surah ? `${arabic(surah.ayahs)} آية · ${surah.type}` : undefined}
        onClose={onClose}
      />
      <div className="screen__body scroll" ref={listRef}>
        {notice ? (
          <div className="empty" style={{ paddingTop: 10 }}>
            {notice}
          </div>
        ) : null}
        <div className={`reader-layout ${wide ? 'is-wide' : ''}`}>
        <div className="reader">
          {ayahs.map((ayah) => (
            <div
              key={ayah.number}
              ref={ayah.number === focusAyah ? focusRef : undefined}
              className={`ayah ${playing === ayah.number ? 'is-playing' : ''} ${wide && selected === ayah.number ? 'is-selected' : ''}`}
              onClick={() => (wide ? setSelected(ayah.number) : playAyah(ayah.number))}
            >
              <div className="ayah__text">{ayah.text}</div>
              <div className="ayah__meta">
                <span>{arabic(ayah.number)}</span>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation()
                    playAyah(ayah.number)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      playAyah(ayah.number)
                    }
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--primary)' }}
                >
                  <IconPlay size={12} />
                  تشغيل
                </span>
              </div>
            </div>
          ))}
          {!ready ? <div className="empty">جارٍ تحضير المصحف…</div> : null}
        </div>
        {wide ? (
          <aside className="reader-tafsir">
            <div className="reader-tafsir__head">
              <span className="reading-title">
                تفسير الآية {arabic(selected)}
              </span>
              <button type="button" className="chip" onClick={() => setPicker((v) => !v)}>
                {labelOf(tafsirId)}
              </button>
            </div>
            {picker ? (
              <div className="edition-list" style={{ marginBottom: 10 }}>
                {TAFSIRS.map((edition) => (
                  <button
                    key={edition.id}
                    type="button"
                    className={`edition-item ${edition.id === tafsirId ? 'is-active' : ''}`}
                    onClick={() => {
                      setTafsirId(edition.id)
                      rememberTafsir(edition.id)
                      setPicker(false)
                    }}
                  >
                    <span className="grow" style={{ textAlign: 'start' }}>
                      {edition.label}
                    </span>
                    {edition.id === tafsirId ? <span>✓</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="reader-tafsir__body">
              {tafsirState === 'loading' ? 'جارٍ تحميل التفسير…' : null}
              {tafsirState === 'error' ? 'تعذّر تحميل التفسير الآن، حاول مرة أخرى' : null}
              {tafsirState === 'done' ? tafsirText : null}
            </div>
          </aside>
        ) : null}
        </div>
      </div>
    </Overlay>
  )
}

export function ReciterPage({ reciter, onClose }: { reciter: Reciter; onClose: () => void }) {
  const player = usePlayer()
  const [query, setQuery] = useState('')
  const surahs = useMemo(() => {
    const numbers = reciter.surahs.length ? reciter.surahs : Array.from({ length: 114 }, (_, i) => i + 1)
    return numbers
      .map((n) => C.surah(n))
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .filter((s) => (query ? s.name.includes(query) : true))
  }, [reciter, query])

  const play = (surahNumber: number) => {
    const resolved = resolvePlay(surahNumber, reciter.name, '', cachedReaders())
    if (resolved) player.playQueue(resolved.queue, resolved.start)
  }

  return (
    <Overlay>
      <PageHead title={reciter.name} sub={[reciter.rewaya, reciter.tilawa, reciter.country].filter(Boolean).join(' · ')} onClose={onClose} />
      <div className="screen__body scroll">
        <div className="page" style={{ paddingTop: 8 }}>
          <div className="row" style={{ gap: 12 }}>
            <Photo
              src={thumbById(reciter.id) ?? reciter.imgUrl}
              name={reciter.name}
              size={64}
              className="reciter-card__photo"
            />
            <div className="grow">
              <div className="list-row__title">{reciter.name}</div>
              <div className="list-row__meta">{reciter.englishName}</div>
              <button type="button" className="chip" style={{ marginTop: 8 }} onClick={() => play(surahs[0]?.number ?? 1)}>
                تشغيل التلاوة
              </button>
            </div>
          </div>

          <label className="field">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث في سور القارئ…" aria-label="ابحث في السور" />
          </label>

          <div className="list">
            {surahs.map((surah) => (
              <button key={surah.number} type="button" className="list-row" onClick={() => play(surah.number)}>
                <span className="list-row__num">{arabic(surah.number)}</span>
                <span className="grow">
                  <span className="list-row__title">{surah.name}</span>
                  <span className="list-row__meta">
                    {arabic(surah.ayahs)} آية · {surah.type}
                  </span>
                </span>
                <span className="list-row__chevron">
                  <IconPlay size={15} />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Overlay>
  )
}

export function SheikhPage({
  sheikh,
  onOpenVideo,
  onClose,
}: {
  sheikh: Sheikh
  onOpenVideo: (video: { title: string; url: string; thumb?: string }) => void
  onClose: () => void
}) {
  const [cards, setCards] = useState<{ title: string; url: string; thumb: string }[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    void Api.cards(sheikh.id)
      .catch(() => [])
      .then((list) => {
        if (!alive) return
        setCards(list.map((c) => ({ title: c.title, url: c.url, thumb: c.thumb })))
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [sheikh.id])

  return (
    <Overlay>
      <PageHead title={sheikh.name} sub="خطب ودروس" onClose={onClose} />
      <div className="screen__body scroll">
        <div className="page" style={{ paddingTop: 8 }}>
          <div className="row" style={{ gap: 12 }}>
            <Photo
              src={thumbByUrl(sheikh.imgUrl) ?? sheikh.imgUrl}
              name={sheikh.name}
              size={64}
              className="reciter-card__photo"
            />
            <div className="grow">
              <div className="list-row__title">{sheikh.name}</div>
              <div className="list-row__meta">{loading ? 'جارٍ التحميل…' : `${arabic(cards.length)} مقطع`}</div>
            </div>
          </div>
          <div className="video-grid">
            {cards.map((card, i) => (
              <button
                key={card.url + i}
                type="button"
                className="video-card"
                onClick={() => onOpenVideo(card)}
              >
                <span className="video-card__thumb">
                  {card.thumb ? (
                    <img src={card.thumb} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : null}
                  <span className="video-card__badge">
                    <IconPlay size={11} />
                  </span>
                </span>
                <span className="video-card__title">{card.title}</span>
              </button>
            ))}
          </div>
          {!loading && !cards.length ? <div className="empty">لا توجد مقاطع في هذه القناة</div> : null}
        </div>
      </div>
    </Overlay>
  )
}

export function SectionPage({ entry, onClose }: { entry: AudioEntry; onClose: () => void }) {
  const player = usePlayer()
  const [speakers, setSpeakers] = useState<Speaker[] | null>(null)
  const [items, setItems] = useState<AudioItem[]>([])
  const [radios, setRadios] = useState<RadioStation[]>([])
  const [openSpeaker, setOpenSpeaker] = useState<Speaker | null>(null)

  const isRadio = entry.path === '/radio'

  useEffect(() => {
    let alive = true
    if (isRadio) {
      void ensureRadios().then((list) => {
        if (alive) setRadios(list)
      })
      return () => {
        alive = false
      }
    }
    void Promise.all([Api.speakers(entry.path).catch(() => []), Api.section(entry.path, entry.label).catch(() => [])]).then(
      ([sp, it]) => {
        if (!alive) return
        setSpeakers(sp)
        setItems(it)
      },
    )
    return () => {
      alive = false
    }
  }, [entry.path, entry.label, isRadio])

  useEffect(() => {
    void ensureReaders()
  }, [])

  const playItem = (item: AudioItem, speaker?: Speaker) => {
    player.playTrack({
      title: item.title,
      subtitle: item.subtitle || entry.label + (speaker ? ' · ' + speaker.name : ''),
      url: item.url,
      image: speaker?.imgUrl ?? '',
    })
  }

  const tracks = openSpeaker ? openSpeaker.tracks : speakers && speakers.length === 0 ? items : []

  return (
    <Overlay>
      <PageHead
        title={openSpeaker ? openSpeaker.name : entry.title}
        sub={openSpeaker ? `${arabic(openSpeaker.tracks.length)} مقطع` : entry.note}
        onClose={openSpeaker ? () => setOpenSpeaker(null) : onClose}
      />
      <div className="screen__body scroll">
        <div className="page" style={{ paddingTop: 8 }}>
          {isRadio ? (
            <div className="list">
              {radios.map((station) => (
                <button
                  key={station.url}
                  type="button"
                  className="list-row"
                  onClick={() =>
                    player.playTrack({
                      title: station.title,
                      subtitle: 'بث مباشر · ' + station.country,
                      url: station.url,
                    })
                  }
                >
                  <span className="grow">
                    <span className="list-row__title">{station.title}</span>
                    <span className="list-row__meta">{station.country}</span>
                  </span>
                  <span className="list-row__chevron">
                    <IconPlay size={15} />
                  </span>
                </button>
              ))}
              {!radios.length ? <div className="empty">جارٍ تحميل الإذاعات…</div> : null}
            </div>
          ) : tracks.length ? (
            <div className="list">
              {tracks.map((item, i) => (
                <button
                  key={item.url + i}
                  type="button"
                  className="list-row"
                  onClick={() => playItem(item, openSpeaker ?? undefined)}
                >
                  {openSpeaker ? (
                    <Photo src={openSpeaker.imgUrl} name={openSpeaker.name} size={36} className="media-row__photo" />
                  ) : null}
                  <span className="grow">
                    <span className="list-row__title">{item.title}</span>
                    <span className="list-row__meta">{item.subtitle || openSpeaker?.name}</span>
                  </span>
                  <span className="list-row__chevron">
                    <IconPlay size={15} />
                  </span>
                </button>
              ))}
            </div>
          ) : speakers && speakers.length ? (
            <div className="list">
              {speakers.map((speaker) => (
                <button key={speaker.name} type="button" className="list-row" onClick={() => setOpenSpeaker(speaker)}>
                  <Photo src={speaker.imgUrl} name={speaker.name} size={44} className="media-row__photo" />
                  <span className="grow">
                    <span className="list-row__title">{speaker.name}</span>
                    <span className="list-row__meta">{arabic(speaker.tracks.length)} مقطع</span>
                  </span>
                  <span className="list-row__chevron">
                    <IconChevronLeft size={18} />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty">{speakers ? 'لا توجد عناصر' : 'جارٍ التحميل…'}</div>
          )}
        </div>
      </div>
    </Overlay>
  )
}
