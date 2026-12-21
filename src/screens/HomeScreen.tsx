import { useEffect, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { arabic } from '../lib/arabic'
import * as C from '../lib/corpus'
import { ensureRadios, ensureReaders, ensureSheikhs, lastUpdateLabel, originLabel, readersForDisplay } from '../lib/library'
import { thumbById, thumbByUrl } from '../lib/images'
import type { RadioStation, Reciter, Sheikh } from '../lib/types'
import { VoiceSheet } from '../components/VoiceSheet'
import { usePlayer } from '../state/player'
import { IconBook, IconGear, IconMic, IconPlay, IconRefresh, IconSearch, IconStar } from '../components/Icons'
import { HScroll } from '../components/HScroll'
import { AyahBar } from '../components/AyahBar'
import { Photo } from '../components/Monogram'
import { Robot } from '../components/Robot'

type Props = {
  onSearch: () => void
  onOpenSurah: (surah: number, ayah?: number) => void
  onOpenReciter: (reciter: Reciter) => void
  onOpenSheikh: (sheikh: Sheikh) => void
  onOpenAudio: () => void
  onOpenVideos: () => void
  onDiagnostics: () => void
  onOpenSettings: () => void
  onAsk: (text: string) => void
}

export function HomeScreen({
  onSearch,
  onOpenSurah,
  onOpenReciter,
  onOpenSheikh,
  onOpenAudio,
  onOpenVideos,
  onDiagnostics,
  onOpenSettings,
  onAsk,
}: Props) {
  const player = usePlayer()
  const reduced = useReducedMotion()
  const [reciters, setReciters] = useState<Reciter[]>([])
  const [sheikhs, setSheikhs] = useState<Sheikh[]>([])
  const [radios, setRadios] = useState<RadioStation[]>([])
  const [ayah, setAyah] = useState(() => C.randomAyah())
  const [ayahReciter, setAyahReciter] = useState(
    () => window.localStorage.getItem('rattel:lastReciter') || 'محمد صديق المنشاوي',
  )
  const [voiceOpen, setVoiceOpen] = useState(false)

  const load = (force = false) => {
    void ensureReaders(force).then((list) => setReciters(readersForDisplay(list).slice(0, 12)))
    void ensureSheikhs(force).then((list) => setSheikhs(list.slice(0, 12)))
    void ensureRadios(force).then((list) => setRadios(list.slice(0, 12)))
    setAyah(C.randomAyah())
  }

  useEffect(() => {
    load()
    void C.loadCorpus().then(() => setAyah(C.randomAyah()))
  }, [])

  const ayahText = useMemo(() => {
    if (!ayah) return ''
    return ayah.text.length <= 220 ? ayah.text : ayah.text.slice(0, 220).trimEnd() + ' …'
  }, [ayah])

  const surahName = ayah ? C.surah(ayah.surah)?.name ?? '' : ''

  return (
    <div className="screen">
      <div className="screen__body scroll">
        <div className="page">
          <div className="brand">
            <span className="brand__mark">
              <IconBook size={30} />
            </span>
            <div className="grow">
              <div className="brand__name">رتّل</div>
              <div className="brand__tag">اسأل بصوتك عن آية أو تلاوة أو دعاء</div>
            </div>
            <Robot state={player.playing ? 'happy' : 'idle'} size={48} />
            <button type="button" className="icon-button" aria-label="الإعدادات" onClick={onOpenSettings}>
              <IconGear size={19} />
            </button>
            <button type="button" className="icon-button" aria-label="تحديث" onClick={() => load(true)}>
              <IconRefresh size={19} />
            </button>
          </div>

          <div className="searchbox">
            <button type="button" className="searchbox__main" onClick={onSearch}>
              <IconSearch size={19} />
              <span className="grow">قل أو اكتب طلبك…</span>
            </button>
            <button
              type="button"
              className={`searchbox__mic ${voiceOpen ? 'is-live' : ''}`}
              aria-label="بحث بالصوت"
              onClick={() => setVoiceOpen(true)}
            >
              <IconMic size={17} />
            </button>
          </div>
          <VoiceSheet
            open={voiceOpen}
            onClose={() => setVoiceOpen(false)}
            onText={(text) => onAsk(text)}
          />

          <motion.div
            className="hero"
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="hero__label">
              <IconStar size={15} />
              <span className="grow">آية اليوم</span>
              <button
                type="button"
                className="icon-button"
                style={{ width: 30, height: 30 }}
                aria-label="آية أخرى"
                onClick={() => setAyah(C.randomAyah())}
              >
                <IconRefresh size={15} />
              </button>
            </div>
            <div
              className="hero__ayah"
              onClick={() => (ayah ? onOpenSurah(ayah.surah, ayah.number) : undefined)}
            >
              {ayahText || 'جارٍ تحضير المصحف…'}
            </div>
            {ayah ? (
              <div className="hero__ref">
                سورة {surahName} · الآية {arabic(ayah.number)}
              </div>
            ) : null}
            {ayah ? (
              <AyahBar
                surah={ayah.surah}
                ayah={ayah.number}
                reciterName={ayahReciter}
                pickable
                onPick={setAyahReciter}
              />
            ) : null}
          </motion.div>

          <div className="chips">
            <button
              type="button"
              className="chip"
              onClick={() => {
                if (reciters.length) onOpenReciter(reciters[Math.floor(Math.random() * reciters.length)])
              }}
            >
              قارئ عشوائي
            </button>
            <button type="button" className="chip" onClick={() => setAyah(C.randomAyah())}>
              آية عشوائية
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => {
                if (radios.length) {
                  const station = radios[Math.floor(Math.random() * radios.length)]
                  player.playTrack({
                    title: station.title,
                    subtitle: 'بث مباشر · ' + station.country,
                    url: station.url,
                  })
                }
              }}
            >
              إذاعة مباشرة
            </button>
          </div>

          <div className="quick">
            <button type="button" className="quick__card" onClick={onOpenAudio}>
              <span className="quick__title">الأقسام</span>
              <span className="quick__sub">أذكار وأدعية وغيرها</span>
            </button>
            <button type="button" className="quick__card" onClick={onOpenVideos}>
              <span className="quick__title">مقاطع مرئية</span>
              <span className="quick__sub">فيديو داخل التطبيق</span>
            </button>
            <button type="button" className="quick__card" onClick={onDiagnostics}>
              <span className="quick__title">فحص التشغيل</span>
              <span className="quick__sub">تشخيص الصوت</span>
            </button>
          </div>

          <div className="section-head">
            <span className="section-title">قرّاء مميزون</span>
            <button type="button" className="section-link" onClick={onOpenAudio}>
              عرض الكل
            </button>
          </div>
          <HScroll className="carousel">
            {reciters.map((reciter) => (
              <button key={reciter.id} type="button" className="reciter-card" onClick={() => onOpenReciter(reciter)}>
                <Photo
                  src={thumbById(reciter.id) ?? reciter.imgUrl}
                  name={reciter.name}
                  size={64}
                  className="reciter-card__photo"
                />
                <span className="reciter-card__name">{reciter.name}</span>
                <span className="reciter-card__meta">{reciter.rewaya || reciter.country}</span>
              </button>
            ))}
            {!reciters.length ? <div className="skeleton" style={{ width: 148, height: 132 }} /> : null}
          </HScroll>

          <div className="section-head">
            <span className="section-title">خطب ودروس</span>
            <button type="button" className="section-link" onClick={onOpenVideos}>
              عرض الكل
            </button>
          </div>
          <HScroll className="carousel">
            {sheikhs.map((sheikh) => (
              <button key={sheikh.id} type="button" className="reciter-card" onClick={() => onOpenSheikh(sheikh)}>
                <Photo
                  src={thumbByUrl(sheikh.imgUrl) ?? sheikh.imgUrl}
                  name={sheikh.name}
                  size={64}
                  className="reciter-card__photo"
                />
                <span className="reciter-card__name">{sheikh.name}</span>
                <span className="reciter-card__meta">خطب ودروس</span>
              </button>
            ))}
          </HScroll>

          <div className="section-head">
            <span className="section-title">إذاعات مباشرة</span>
          </div>
          <HScroll className="carousel">
            {radios.map((station) => (
              <button
                key={station.url}
                type="button"
                className="reciter-card"
                onClick={() =>
                  player.playTrack({
                    title: station.title,
                    subtitle: 'بث مباشر · ' + station.country,
                    url: station.url,
                  })
                }
              >
                <span className="media-row__play" style={{ width: 40, height: 40 }}>
                  <IconPlay size={15} />
                </span>
                <span className="reciter-card__name">{station.title}</span>
                <span className="reciter-card__meta">{station.country}</span>
              </button>
            ))}
          </HScroll>

          <div className="mute" style={{ fontSize: 11, marginTop: 4 }}>
            آخر تحديث: {lastUpdateLabel() || '—'} · الخادم: {originLabel()}
          </div>
        </div>
      </div>
    </div>
  )
}
