import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import * as Api from '../lib/api'
import { requestAudioFocus } from '../lib/mediaFocus'
import type { Track } from '../lib/types'

/**
 * App-wide playback. One audio element with a queue, the way the app has one
 * Media3 player behind a session: audio focus is exclusive, so a video pauses it.
 */
export type PlayerMeta = {
  queue: Track[]
  index: number
  current: Track | null
  playing: boolean
  preparing: boolean
  failed: boolean
  error: string
}

export type PlayerTime = { position: number; duration: number }

type PlayerApi = PlayerMeta & {
  playQueue: (tracks: Track[], startAt: number) => void
  playTrack: (track: Track) => void
  toggle: () => void
  next: () => void
  previous: () => void
  seekTo: (ms: number) => void
  seekBy: (ms: number) => void
  stop: () => void
  pause: () => void
}

const MetaContext = createContext<PlayerApi | null>(null)
const TimeContext = createContext<PlayerTime>({ position: 0, duration: 0 })

const EMPTY: PlayerMeta = {
  queue: [],
  index: -1,
  current: null,
  playing: false,
  preparing: false,
  failed: false,
  error: '',
}

let shared: HTMLAudioElement | null = null
function audioEl(): HTMLAudioElement {
  if (!shared) {
    shared = new Audio()
    shared.preload = 'auto'
  }
  return shared
}

function absolute(url: string): string {
  return url.startsWith('http') ? url : Api.origin() + url
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<PlayerMeta>(EMPTY)
  const [time, setTime] = useState<PlayerTime>({ position: 0, duration: 0 })
  const metaRef = useRef(meta)
  metaRef.current = meta
  const attempts = useRef(0)

  const load = useCallback((track: Track, autoplay: boolean) => {
    const el = audioEl()
    // Sound has one owner: anything else playing releases it here.
    requestAudioFocus()
    attempts.current = 0
    el.src = absolute(track.url)
    setTime({ position: 0, duration: 0 })
    setMeta((m) => ({ ...m, preparing: true, failed: false, error: '', playing: false }))
    if (autoplay) {
      const started = el.play()
      if (started && typeof started.catch === 'function') {
        started.catch((err: unknown) => {
          const name = err instanceof Error ? err.name : ''
          setMeta((m) => ({
            ...m,
            playing: false,
            preparing: false,
            failed: name === 'NotAllowedError' ? false : m.failed,
            error: name === 'NotAllowedError' ? '' : m.error,
          }))
        })
      }
    }
  }, [])

  const playQueue = useCallback(
    (tracks: Track[], startAt: number) => {
      if (!tracks.length) return
      const index = Math.min(Math.max(startAt, 0), tracks.length - 1)
      setMeta((m) => ({ ...m, queue: tracks, index, current: tracks[index], failed: false, error: '' }))
      load(tracks[index], true)
    },
    [load],
  )

  const playTrack = useCallback((track: Track) => playQueue([track], 0), [playQueue])

  const toggle = useCallback(() => {
    const el = audioEl()
    const { current } = metaRef.current
    if (!current) return
    if (el.paused) {
      if (!el.src) load(current, true)
      else void el.play().catch(() => undefined)
    } else {
      el.pause()
    }
  }, [load])

  const goTo = useCallback(
    (index: number) => {
      const { queue } = metaRef.current
      if (index < 0 || index >= queue.length) return
      setMeta((m) => ({ ...m, index, current: queue[index] }))
      load(queue[index], true)
    },
    [load],
  )

  const next = useCallback(() => goTo(metaRef.current.index + 1), [goTo])
  const previous = useCallback(() => goTo(metaRef.current.index - 1), [goTo])

  const seekTo = useCallback((ms: number) => {
    const el = audioEl()
    if (!Number.isFinite(ms)) return
    el.currentTime = Math.max(0, ms / 1000)
    setTime((t) => ({ ...t, position: Math.max(0, ms) }))
  }, [])

  const seekBy = useCallback(
    (delta: number) => {
      const el = audioEl()
      if (!Number.isFinite(el.duration) || el.duration <= 0) return
      seekTo((el.currentTime * 1000 + delta) as number)
    },
    [seekTo],
  )

  const pause = useCallback(() => {
    audioEl().pause()
  }, [])

  const stop = useCallback(() => {
    const el = audioEl()
    el.pause()
    el.removeAttribute('src')
    el.load()
    setMeta(EMPTY)
    setTime({ position: 0, duration: 0 })
  }, [])

  // One set of listeners for the life of the app.
  useEffect(() => {
    const el = audioEl()
    const onPlaying = () => setMeta((m) => ({ ...m, playing: true, preparing: false, failed: false, error: '' }))
    const onPause = () => setMeta((m) => ({ ...m, playing: false }))
    const onWaiting = () => setMeta((m) => ({ ...m, preparing: true }))
    const onCanPlay = () => setMeta((m) => ({ ...m, preparing: false }))
    const onTime = () => setTime({ position: el.currentTime * 1000, duration: (el.duration || 0) * 1000 })
    const onMeta = () => setTime({ position: el.currentTime * 1000, duration: (el.duration || 0) * 1000 })
    const onEnded = () => {
      const { index, queue } = metaRef.current
      if (index + 1 < queue.length) goTo(index + 1)
      else setMeta((m) => ({ ...m, playing: false }))
    }
    const onError = () => {
      const current = metaRef.current.current
      if (!current) return
      // The API route is a 302 to the real file; a refused origin gets another one.
      if (Api.isApiUrl(current.url) && attempts.current < Api.ORIGINS.length) {
        attempts.current += 1
        const nextOrigin = Api.nextOrigin()
        el.src = nextOrigin + current.url
        setMeta((m) => ({ ...m, preparing: true, failed: false, error: 'الملف رفض التشغيل — أحاول سيرفرًا آخر' }))
        void el.play().catch(() => undefined)
        return
      }
      setMeta((m) => ({
        ...m,
        failed: true,
        preparing: false,
        playing: false,
        error: 'تعذّر تشغيل الملف، جرّب مرة أخرى',
      }))
    }

    el.addEventListener('playing', onPlaying)
    el.addEventListener('pause', onPause)
    el.addEventListener('waiting', onWaiting)
    el.addEventListener('canplay', onCanPlay)
    el.addEventListener('timeupdate', onTime)
    el.addEventListener('loadedmetadata', onMeta)
    el.addEventListener('durationchange', onMeta)
    el.addEventListener('ended', onEnded)
    el.addEventListener('error', onError)
    return () => {
      el.removeEventListener('playing', onPlaying)
      el.removeEventListener('pause', onPause)
      el.removeEventListener('waiting', onWaiting)
      el.removeEventListener('canplay', onCanPlay)
      el.removeEventListener('timeupdate', onTime)
      el.removeEventListener('loadedmetadata', onMeta)
      el.removeEventListener('durationchange', onMeta)
      el.removeEventListener('ended', onEnded)
      el.removeEventListener('error', onError)
    }
  }, [goTo])

  // Lock-screen and headset keys come from the same session, like the app's media notification.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const session = navigator.mediaSession
    const current = meta.current
    if (!current) {
      session.metadata = null
      return
    }
    session.metadata = new MediaMetadata({
      title: current.title,
      artist: current.subtitle,
      album: 'رتّل',
      artwork: current.image ? [{ src: current.image, sizes: '512x512' }] : [],
    })
    session.playbackState = meta.playing ? 'playing' : 'paused'
  }, [meta.current, meta.playing])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const session = navigator.mediaSession
    try {
      session.setActionHandler('play', () => toggle())
      session.setActionHandler('pause', () => pause())
      session.setActionHandler('nexttrack', () => next())
      session.setActionHandler('previoustrack', () => previous())
    } catch {
      /* older browsers refuse some handlers */
    }
  }, [toggle, pause, next, previous])

  const api = useMemo<PlayerApi>(
    () => ({ ...meta, playQueue, playTrack, toggle, next, previous, seekTo, seekBy, stop, pause }),
    [meta, playQueue, playTrack, toggle, next, previous, seekTo, seekBy, stop, pause],
  )

  return (
    <MetaContext.Provider value={api}>
      <TimeContext.Provider value={time}>{children}</TimeContext.Provider>
    </MetaContext.Provider>
  )
}

export function usePlayer(): PlayerApi {
  const ctx = useContext(MetaContext)
  if (!ctx) throw new Error('usePlayer outside provider')
  return ctx
}

export function usePlayerTime(): PlayerTime {
  return useContext(TimeContext)
}
