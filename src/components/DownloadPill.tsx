import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { arabic } from '../lib/arabic'
import { entryFor, startDownload, subscribe } from '../lib/downloader'
import type { DownloadEntry } from '../lib/downloader'
import { IconCheck, IconDownload, IconRefresh } from './Icons'

/**
 * One button that shows real bytes: «تنزيل», then «جاري التنزيل ٤٢٪» with the icon
 * gone, then «تم التنزيل», and «فشل التنزيل — جرب تاني» when it drops.
 */
export function DownloadPill({ url, title }: { url: string; title: string }) {
  const [entry, setEntry] = useState<DownloadEntry>(() => entryFor(url))
  const reduced = useReducedMotion()

  useEffect(() => {
    setEntry(entryFor(url))
    return subscribe(url, () => setEntry(entryFor(url)))
  }, [url])

  const label =
    entry.status === 'done'
      ? 'تم التنزيل'
      : entry.status === 'downloading'
        ? `جاري التنزيل ${arabic(entry.percent)}٪`
        : entry.status === 'failed'
          ? 'فشل التنزيل — جرب تاني'
          : 'تنزيل'

  const icon =
    entry.status === 'done' ? (
      <IconCheck size={14} />
    ) : entry.status === 'failed' ? (
      <IconRefresh size={14} />
    ) : entry.status === 'downloading' ? null : (
      <IconDownload size={14} />
    )

  return (
    <motion.button
      type="button"
      className={`dl dl--${entry.status}`}
      aria-label={label}
      disabled={entry.status === 'downloading' || entry.status === 'done'}
      onClick={() => {
        if (entry.status === 'idle' || entry.status === 'failed') void startDownload(url, title)
      }}
      whileTap={reduced ? undefined : { scale: 0.96 }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {icon ? (
          <motion.span
            key={entry.status}
            className="dl__icon"
            initial={reduced ? false : { opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduced ? undefined : { opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.18 }}
          >
            {icon}
          </motion.span>
        ) : null}
      </AnimatePresence>

      <AnimatePresence initial={false} mode="wait">
        <motion.span
          key={label}
          className="dl__label"
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
        >
          {label}
        </motion.span>
      </AnimatePresence>

      {entry.status === 'downloading' && (
        <motion.span
          className="dl__bar"
          initial={{ width: 0 }}
          animate={{ width: `${entry.percent}%` }}
          transition={{ duration: 0.25, ease: 'linear' }}
        />
      )}
    </motion.button>
  )
}
