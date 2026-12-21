import { useEffect, useMemo, useState } from 'react'
import { arabic } from '../lib/arabic'
import * as C from '../lib/corpus'
import * as Api from '../lib/api'
import { ensureReaders, lastUpdateLabel, originLabel, readersForDisplay } from '../lib/library'
import { thumbById } from '../lib/images'
import { playAyahWith } from '../lib/play'
import type { Reciter } from '../lib/types'
import { usePlayer } from '../state/player'
import { IconAudio, IconBook, IconChat, IconGear, IconMic, IconPlay } from '../components/Icons'
import { Photo } from '../components/Monogram'

/**
 * A second home direction: a reading page, not a feed.
 *
 * The ayah is the page. It sits in a framed leaf at the top with its own measure and
 * a cartouche for the surah, and everything below it is a short list of doors — ask,
 * read, listen — followed by the reciters as plain rows. No hero carousel, no rows of
 * thumbnails, nothing that borrows a video site's shape.
 *
 * Shown only when the page is opened with `?home=alt`, so it can be looked at and
 * judged before anything site-wide changes.
 */
export function HomeAlt({
  onOpenChat,
  onOpenSurah,
  onOpenAudio,
  onOpenSettings,
  onOpenReciter,
}: {
  onOpenChat: () => void
  onOpenSurah: (surah: number, ayah?: number) => void
  onOpenAudio: () => void
  onOpenSettings: () => void
  onOpenReciter: (reciter: Reciter) => void
}) {
  const player = usePlayer()
  const [ayah, setAyah] = useState(() => C.randomAyah())
  const [reciters, setReciters] = useState<Reciter[]>([])
  const [reciterName, setReciterName] = useState(
    () => window.localStorage.getItem('rattel:lastReciter') || 'محمد صديق المنشاوي',
  )

  useEffect(() => {
    void C.loadCorpus().then(() => setAyah(C.randomAyah()))
    void ensureReaders().then((list) => setReciters(readersForDisplay(list).slice(0, 6)))
  }, [])

  const surahName = ayah ? C.surah(ayah.surah)?.name ?? '' : ''
  const text = useMemo(() => {
    if (!ayah) return ''
    return ayah.text.length <= 240 ? ayah.text : ayah.text.slice(0, 240).trimEnd() + ' …'
  }, [ayah])

  const listen = () => {
    if (!ayah) return
    if (playAyahWith(player, ayah.surah, ayah.number, reciterName)) return
    // No per-ayah set: his own surah recording, built from the full reader id.
    const pick = reciters.find((r) => r.name === reciterName) ?? reciters[0]
    if (!pick) return
    player.playTrack({
      title: 'سورة ' + surahName + ' · الآية ' + arabic(ayah.number),
      subtitle: pick.name,
      url: Api.audioPath(pick.id, ayah.surah),
      image: pick.imgUrl,
    })
  }

  return (
    <div className="screen">
      <div className="screen__body scroll">
        <div className="page">
          <div className="brand">
            <div className="grow">
              <div className="brand__name">رتّل</div>
              <div className="brand__tag">آية اليوم</div>
            </div>
            <button type="button" className="icon-button" aria-label="الإعدادات" onClick={onOpenSettings}>
              <IconGear size={19} />
            </button>
          </div>

          <div className="leaf">
            <div className="leaf__frame">
              <div className="leaf__ayah" onClick={() => (ayah ? onOpenSurah(ayah.surah, ayah.number) : undefined)}>
                {text || 'جارٍ تحضير المصحف…'}
              </div>
              {ayah ? (
                <div className="leaf__ref">
                  سورة {surahName} · الآية {arabic(ayah.number)}
                </div>
              ) : null}
            </div>
            <div className="leaf__actions">
              <button type="button" className="chip" onClick={listen}>
                <IconPlay size={14} />
                <span>اسمع الآية</span>
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => (ayah ? onOpenSurah(ayah.surah, ayah.number) : undefined)}
              >
                اقرأ في المصحف
              </button>
            </div>
          </div>

          <div className="doors">
            <button type="button" className="door" onClick={onOpenChat}>
              <span className="door__icon">
                <IconMic size={18} />
              </span>
              <span className="grow">
                <span className="door__title">اسأل بصوتك</span>
                <span className="door__sub">قل اسم سورة أو آية وأجهّزها لك</span>
              </span>
              <span className="list-row__chevron">
                <IconChat size={16} />
              </span>
            </button>
            <button
              type="button"
              className="door"
              onClick={() => (ayah ? onOpenSurah(ayah.surah) : undefined)}
            >
              <span className="door__icon">
                <IconBook size={18} />
              </span>
              <span className="grow">
                <span className="door__title">المصحف</span>
                <span className="door__sub">{arabic(114)} سورة · قراءة وتلاوة</span>
              </span>
              <span className="list-row__chevron">
                <IconBook size={16} />
              </span>
            </button>
            <button type="button" className="door" onClick={onOpenAudio}>
              <span className="door__icon">
                <IconAudio size={18} />
              </span>
              <span className="grow">
                <span className="door__title">الصوتيات</span>
                <span className="door__sub">أدعية وابتهالات وأذكار وإذاعات</span>
              </span>
              <span className="list-row__chevron">
                <IconAudio size={16} />
              </span>
            </button>
          </div>

          <div className="section-head">
            <span className="section-title">اقرأ بصوت</span>
          </div>
          <div className="list">
            {reciters.map((reciter) => (
              <button key={reciter.id} type="button" className="crow" onClick={() => onOpenReciter(reciter)}>
                <Photo
                  src={thumbById(reciter.id) ?? reciter.imgUrl}
                  name={reciter.name}
                  size={40}
                  className="crow__avatar"
                />
                <span className="grow">
                  <span className="crow__name">{reciter.name}</span>
                  <span className="crow__meta">{reciter.rewaya || reciter.country}</span>
                </span>
                <span
                  className="media-row__play"
                  onClick={(e) => {
                    e.stopPropagation()
                    setReciterName(reciter.name)
                    window.localStorage.setItem('rattel:lastReciter', reciter.name)
                  }}
                >
                  <IconPlay size={12} />
                </span>
              </button>
            ))}
            {!reciters.length ? <div className="skeleton" style={{ height: 60 }} /> : null}
          </div>

          <div className="mute" style={{ fontSize: 11 }}>
            آخر تحديث: {lastUpdateLabel() || '—'} · الخادم: {originLabel()}
          </div>
        </div>
      </div>
    </div>
  )
}
