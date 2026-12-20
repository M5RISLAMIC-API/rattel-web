import { useCallback, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { Reciter, Sheikh } from './lib/types'
import { usePlayer } from './state/player'
import { ChatScreen } from './screens/ChatScreen'
import { HomeAlt } from './screens/HomeAlt'
import { HomeScreen } from './screens/HomeScreen'
import { QuranScreen } from './screens/QuranScreen'
import { VideosScreen } from './screens/VideosScreen'
import { AudioScreen } from './screens/AudioScreen'
import type { AudioEntry } from './screens/AudioScreen'
import { ReciterPage, SectionPage, SheikhPage, SurahPage } from './screens/pages'
import { AyahPage } from './screens/AyahPage'
import type { AyahEditions } from './screens/AyahPage'
import { FullPlayer } from './components/FullPlayer'
import { MiniPlayer } from './components/MiniPlayer'
import { DiagnosticsSheet, SettingsSheet, VideoSheet } from './components/Sheets'
import { TabBar } from './components/TabBar'
import type { TabKey } from './components/TabBar'

type Overlay =
  | { type: 'surah'; surah: number; ayah?: number }
  | { type: 'reciter'; reciter: Reciter }
  | { type: 'sheikh'; sheikh: Sheikh }
  | { type: 'section'; entry: AudioEntry }
  | { type: 'video'; video: { title: string; url: string; thumb?: string } }
  | { type: 'diagnostics' }
  | { type: 'settings' }
  | { type: 'ayah'; surah: number; ayah: number; editions?: AyahEditions }

/**
 * The alternative home direction is opt-in: `?home=alt` shows it so it can be judged
 * on a real screen before anything site-wide changes.
 */
const ALT_HOME = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('home') === 'alt'

export function App() {
  const player = usePlayer()
  const reduced = useReducedMotion()
  const [tab, setTab] = useState<TabKey>('chat')
  const [stack, setStack] = useState<Overlay[]>([])
  const [playerOpen, setPlayerOpen] = useState(false)
  const [pendingQuery, setPendingQuery] = useState('')

  const push = useCallback((overlay: Overlay) => setStack((s) => [...s, overlay]), [])
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), [])

  const openVideo = useCallback(
    (video: { title: string; url: string; thumb?: string }) => push({ type: 'video', video }),
    [push],
  )

  return (
    <div className="app" data-mini={tab !== 'chat' && Boolean(player.current) ? 'true' : 'false'}>
      {/* Everything that scrolls or sits above the nav lives in one column; on a
          wide window the nav moves beside it and this column takes the width. */}
      <div className="app__body">
      <div style={{ display: tab === 'chat' ? 'flex' : 'none', flex: 1, minHeight: 0, flexDirection: 'column' }}>
        <ChatScreen
          onOpenVideo={openVideo}
          onOpenFullPlayer={() => setPlayerOpen(true)}
          onOpenAyah={(surah, ayah, editions) => push({ type: 'ayah', surah, ayah, editions })}
          pendingQuery={pendingQuery}
          onPendingHandled={() => setPendingQuery('')}
        />
      </div>

      {tab !== 'chat' && (
        <motion.div
          key={tab}
          style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
        >
          {tab === 'home' && ALT_HOME && (
            <HomeAlt
              onOpenChat={() => setTab('chat')}
              onOpenSurah={(surah, ayah) => push({ type: 'surah', surah, ayah })}
              onOpenReciter={(reciter) => push({ type: 'reciter', reciter })}
              onOpenAudio={() => setTab('audio')}
              onOpenSettings={() => push({ type: 'settings' })}
            />
          )}
          {tab === 'home' && !ALT_HOME && (
            <HomeScreen
              onSearch={() => setTab('chat')}
              onOpenSurah={(surah, ayah) => push({ type: 'surah', surah, ayah })}
              onOpenReciter={(reciter) => push({ type: 'reciter', reciter })}
              onOpenSheikh={(sheikh) => push({ type: 'sheikh', sheikh })}
              onOpenAudio={() => setTab('audio')}
              onOpenVideos={() => setTab('videos')}
              onDiagnostics={() => push({ type: 'diagnostics' })}
              onOpenSettings={() => push({ type: 'settings' })}
              onAsk={(text) => {
                setPendingQuery(text)
                setTab('chat')
              }}
            />
          )}
          {tab === 'quran' && <QuranScreen onOpenSurah={(surah) => push({ type: 'surah', surah })} />}
          {tab === 'videos' && (
            <VideosScreen
              onOpenVideo={openVideo}
              onOpenChannel={(channel) =>
                push({ type: 'sheikh', sheikh: { id: channel.id, shikhId: '', name: channel.name, imgUrl: channel.cover } })
              }
            />
          )}
          {tab === 'audio' && (
            <AudioScreen
              onOpenEntry={(entry) => push({ type: 'section', entry })}
              onOpenVideos={() => setTab('videos')}
            />
          )}
        </motion.div>
      )}

      {tab !== 'chat' && <MiniPlayer onOpen={() => setPlayerOpen(true)} />}
      </div>

      <TabBar tab={tab} onChange={setTab} />

      <FullPlayer open={playerOpen && Boolean(player.current)} onClose={() => setPlayerOpen(false)} />

      <AnimatePresence>
        {stack.map((overlay, index) => {
          const key = `${overlay.type}-${index}`
          if (overlay.type === 'surah') {
            return <SurahPage key={key} surahNumber={overlay.surah} focusAyah={overlay.ayah} onClose={pop} />
          }
          if (overlay.type === 'reciter') {
            return <ReciterPage key={key} reciter={overlay.reciter} onClose={pop} />
          }
          if (overlay.type === 'sheikh') {
            return <SheikhPage key={key} sheikh={overlay.sheikh} onOpenVideo={openVideo} onClose={pop} />
          }
          if (overlay.type === 'section') {
            return <SectionPage key={key} entry={overlay.entry} onClose={pop} />
          }
          if (overlay.type === 'video') {
            return <VideoSheet key={key} video={overlay.video} onClose={pop} />
          }
          if (overlay.type === 'settings') {
            return <SettingsSheet key={key} onClose={pop} />
          }
          if (overlay.type === 'ayah') {
            return (
              <AyahPage
                key={key}
                surahNumber={overlay.surah}
                ayahNumber={overlay.ayah}
                editions={overlay.editions}
                onClose={pop}
              />
            )
          }
          return <DiagnosticsSheet key={key} onClose={pop} />
        })}
      </AnimatePresence>
    </div>
  )
}
