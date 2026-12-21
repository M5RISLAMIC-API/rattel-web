import { useEffect, useRef } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { IconAudio, IconBook, IconChat, IconHome, IconVideo } from './Icons'

export type TabKey = 'chat' | 'home' | 'quran' | 'videos' | 'audio'

const TABS: { key: TabKey; label: string; Icon: typeof IconChat }[] = [
  { key: 'chat', label: 'المحادثة', Icon: IconChat },
  { key: 'home', label: 'الرئيسية', Icon: IconHome },
  { key: 'quran', label: 'المصحف', Icon: IconBook },
  { key: 'videos', label: 'الفيديو', Icon: IconVideo },
  { key: 'audio', label: 'الصوتيات', Icon: IconAudio },
]

export function TabBar({ tab, onChange }: { tab: TabKey; onChange: (tab: TabKey) => void }) {
  const reduced = useReducedMotion()
  const navRef = useRef<HTMLElement>(null)

  // A pushed page has to stop exactly at the bar. Its height depends on the label
  // metrics and the safe-area inset, so it is measured rather than guessed.
  useEffect(() => {
    const nav = navRef.current
    const app = nav?.closest('.app') as HTMLElement | null
    if (!nav || !app) return
    const apply = () => app.style.setProperty('--tabbar-h', `${Math.round(nav.getBoundingClientRect().height)}px`)
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(nav)
    return () => ro.disconnect()
  }, [])

  return (
    <nav className="tabbar" aria-label="الأقسام" ref={navRef}>
      {TABS.map(({ key, label, Icon }) => {
        const active = key === tab
        return (
          <button
            key={key}
            type="button"
            className={`tabbar__item ${active ? 'is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => onChange(key)}
          >
            {active && (
              <motion.span
                layoutId="tab-pill"
                className="tabbar__pill"
                transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 40 }}
              />
            )}
            <span className="tabbar__icon">
              <Icon size={22} />
            </span>
            <span className="tabbar__label">{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
