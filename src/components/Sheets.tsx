import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import * as Api from '../lib/api'
import { arabic } from '../lib/arabic'
import * as C from '../lib/corpus'
import { readJson } from '../lib/storage'
import { usePlayer } from '../state/player'
import { registerVideoPauser } from '../lib/mediaFocus'
import { useTheme } from '../state/theme'
import type { ThemeMode } from '../state/theme'
import { IconClose } from './Icons'

export function VideoSheet({
  video,
  onClose,
}: {
  video: { title: string; url: string; thumb?: string }
  onClose: () => void
}) {
  const player = usePlayer()
  const videoRef = useRef<HTMLVideoElement>(null)
  const id = Api.youtubeId(video.url)

  // Audio focus is exclusive, both ways: opening a video pauses audio, and
  // starting audio again pauses this video.
  useEffect(() => {
    player.pause()
    registerVideoPauser(() => {
      const el = videoRef.current
      if (el && !el.paused) el.pause()
    })
    return () => registerVideoPauser(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.url])

  return (
    <div className="sheet">
      <motion.div
        className="sheet__scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="sheet__panel"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
      >
        <div className="sheet__grip" />
        <div className="row" style={{ marginBottom: 10 }}>
          <div className="sheet__title grow ellipsis" style={{ margin: 0 }}>
            {video.title}
          </div>
          <button type="button" className="icon-button" aria-label="إغلاق" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>
        <div className="video-frame">
          {id ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`}
              title={video.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          ) : (
            <video ref={videoRef} src={video.url} controls autoPlay playsInline poster={video.thumb} />
          )}
        </div>
        <div className="mute" style={{ fontSize: 11, marginTop: 10 }}>
          {id
            ? 'يعمل داخل التطبيق عبر مشغل يوتيوب — لا يوجد زر تنزيل لمقاطع يوتيوب.'
            : 'مقطع مباشر يعمل داخل التطبيق.'}
        </div>
      </motion.div>
    </div>
  )
}

export function DiagnosticsSheet({ onClose }: { onClose: () => void }) {
  const player = usePlayer()
  const downloads = readJson<string[]>('rattel:downloads', [])
  const rows: [string, string][] = [
    ['الخادم المتصل', Api.origin().split('//')[1]?.split('.workers.dev')[0] ?? ''],
    ['المشغل', 'HTML5 Audio — عنصر واحد بقائمة'],
    [
      'قائمة التشغيل',
      player.queue.length
        ? `${arabic(player.queue.length)} مقطع · الحالي ${arabic(player.index + 1)}`
        : 'فارغة',
    ],
    [
      'حالة التشغيل',
      player.failed ? 'خطأ: ' + player.error : player.playing ? 'يعمل' : player.preparing ? 'يحضّر' : 'متوقف',
    ],
    ['المصحف المحلي', C.corpusReady() ? 'جاهز' : 'جارٍ التحميل'],
    ['تنزيلات محفوظة', arabic(downloads.length)],
    ['عدد الخوادم الاحتياطية', arabic(Api.ORIGINS.length)],
  ]
  return (
    <div className="sheet">
      <motion.div
        className="sheet__scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="sheet__panel"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
      >
        <div className="sheet__grip" />
        <div className="row" style={{ marginBottom: 6 }}>
          <div className="sheet__title grow" style={{ margin: 0 }}>
            فحص التشغيل
          </div>
          <button type="button" className="icon-button" aria-label="إغلاق" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>
        <div className="list">
          {rows.map(([key, value]) => (
            <div key={key} className="list-row" style={{ cursor: 'default' }}>
              <span className="grow">
                <span className="list-row__title" style={{ fontSize: 13 }}>
                  {key}
                </span>
                <span className="list-row__meta" style={{ wordBreak: 'break-word' }}>
                  {value}
                </span>
              </span>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  )
}


const THEME_MODES: { key: ThemeMode; label: string }[] = [
  { key: 'system', label: 'حسب النظام' },
  { key: 'ink', label: 'حِبر (داكن)' },
  { key: 'paper', label: 'ورق (فاتح)' },
]

function shortOrigin(origin: string): string {
  const host = origin.split('//')[1]?.split('.workers.dev')[0] ?? origin
  return host.replace('m5rislamic-api-github-io.', '')
}

/** المظهر، الخادم المتصل، وذاكرة الـAPI — the screen the app's settings activity carries. */
/** The build id Vite stamps into index.html, so a stale copy is visible at a glance. */
function buildLabel(): string {
  const id = (window as unknown as { __BUILD__?: string }).__BUILD__ ?? ''
  if (!id || id.length < 12) return 'تطوير'
  return `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)} ${id.slice(8, 10)}:${id.slice(10, 12)}`
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const { mode, setMode } = useTheme()
  const [origin, setOrigin] = useState(Api.origin())
  const [cleared, setCleared] = useState<number | null>(null)
  const stats = Api.cacheStats()

  const clearCache = () => {
    setCleared(Api.clearCache())
  }

  const clearChat = () => {
    try {
      window.localStorage.removeItem('rattel:chat:v1')
    } catch {
      /* storage blocked */
    }
    window.location.reload()
  }

  return (
    <div className="sheet">
      <motion.div
        className="sheet__scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="sheet__panel"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
      >
        <div className="sheet__grip" />
        <div className="row" style={{ marginBottom: 4 }}>
          <div className="sheet__title grow" style={{ margin: 0 }}>
            الإعدادات
          </div>
          <button type="button" className="icon-button" aria-label="إغلاق" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>

        <div className="scroll" style={{ maxHeight: '70dvh' }}>
          <div className="settings-block">
            <span className="settings-label">المظهر</span>
            <div className="seg">
              {THEME_MODES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`seg__item ${mode === item.key ? 'is-active' : ''}`}
                  onClick={() => setMode(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-block">
            <span className="settings-label">الخادم المتصل</span>
            {Api.ORIGINS.map((item) => (
              <div key={item} className={`origin-row ${item === origin ? 'is-active' : ''}`}>
                <span className="origin-row__dot" />
                <span className="grow ellipsis">{shortOrigin(item)}</span>
                {item === origin ? <span style={{ color: 'var(--primary)' }}>الحالي</span> : null}
              </div>
            ))}
            <button
              type="button"
              className="chip"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => setOrigin(Api.nextOrigin())}
            >
              تبديل الخادم الآن
            </button>
          </div>

          <div className="settings-block">
            <span className="settings-label">التخزين</span>
            <button type="button" className="chip" style={{ alignSelf: 'flex-start' }} onClick={clearCache}>
              امسح ذاكرة الـAPI
            </button>
            <span className="mute" style={{ fontSize: 11.5 }}>
              {cleared === null
                ? `${arabic(stats.entries)} قائمة محفوظة (${arabic(Math.round(stats.bytes / 1024))} ك.ب) — آخر نسخة سليمة من كل قائمة تُحفظ هنا وتُستخدم لمدة ١٥ دقيقة بدون طلب جديد، وبعدها يُعاد جلبها. مسار التحقق الشرطي (ETag) جاهز ومستني الخادم يبعته.`
                : `تم مسح ${arabic(cleared)} نسخة محفوظة.`}
            </span>
            <button type="button" className="chip" style={{ alignSelf: 'flex-start' }} onClick={clearChat}>
              امسح المحادثة
            </button>
          </div>

          <div className="settings-block" style={{ paddingBottom: 8 }}>
            <span className="settings-label">عن التطبيق</span>
            <span className="mute" style={{ fontSize: 11.5 }}>
              رتّل للويب · 1.15.0 — نسخة سطح المكتب: شريط تنقل جانبي، عمود قراءة أوسع، ومشغل أفقي. نفس منتج تطبيق أندرويد بقائمة تشغيل واحدة.
            </span>
            <span className="mute" style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
              نسخة البناء: {buildLabel()}
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
