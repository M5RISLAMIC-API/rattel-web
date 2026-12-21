import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { arabic, stamp } from '../lib/arabic'
import { COMMON_SURAHS, answerFor, answerForAyah, resolvePlay } from '../lib/answers'
import type { Answer, AnswerContext, EditionAsk } from '../lib/answers'
import { loadRequest, saveRequest } from '../lib/session'
import type { RequestState } from '../lib/session'
import * as C from '../lib/corpus'
import { ayahFile } from '../lib/audioSources'
import { fetchEdition, isRtl, labelOf } from '../lib/tafsir'
import { nextId } from '../lib/messages'
import { loadThread, saveThread } from '../lib/chatStore'
import { read } from '../lib/storage'
import type { Message } from '../lib/messages'
import { firstTilawa, hasSurah, reciterByName } from '../lib/resolver'
import { ensureReaders, ensureSheikhs, cachedReaders, cachedSheikhs } from '../lib/library'
import { thumbById, thumbByUrl } from '../lib/images'
import { sameItem } from '../lib/itemIdentity'
import { LANGUAGE_CHOICES, TAFSIR_CHOICES } from '../lib/tafsir'
import type { AyahEditions } from './AyahPage'
import type { AudioItem, Reciter, Track, VideoCard } from '../lib/types'
import { VoiceSheet } from '../components/VoiceSheet'
import { usePlayer } from '../state/player'
import { DownloadPill } from '../components/DownloadPill'
import { AyahBar } from '../components/AyahBar'
import { ReciterPanel } from '../components/ReciterPanel'
import { IconMic, IconPeople, IconPlay, IconSend } from '../components/Icons'
import { Photo } from '../components/Monogram'
import { PlayerCard } from '../components/PlayerCard'
import { Robot } from '../components/Robot'
import type { RobotState } from '../components/Robot'

/** The conversation survives a reload; the last 60 turns are kept. */
function loadChat(): Message[] {
  return loadThread(read, (key, value) => {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      /* a blocked store keeps the thread in memory */
    }
  })
}

const GREETING: Message = {
  id: 'greeting',
  role: 'bot',
  at: new Date().toISOString(),
  kind: 'greeting',
  title: 'أهلًا بك، أنا عبدالله. اسألني عن آية أو تلاوة أو خطبة وأجهّزها لك.',
  sub: 'جرّب: «سورة الكهف بصوت ياسر الدوسري» أو «آية الكرسي» أو «شغّل إذاعة»',
}

/**
 * The translation or tafsir under the verse, with its own name on it. The Arabic verse
 * stays above it and keeps the Quran font, the reader line and the play control; a long
 * tafsir scrolls inside its own box so it can never push the verse out of view.
 */
function EditionBlock({
  id,
  kind,
  surah,
  ayah,
}: {
  id: string
  kind: 'translation' | 'tafsir'
  surah: number
  ayah: number
}) {
  const [text, setText] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    setText('')
    setFailed(false)
    void fetchEdition(id, surah, ayah)
      .then((value) => {
        if (alive) setText(value)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [id, surah, ayah])
  const rtl = isRtl(id)
  return (
    <div className="card__edition">
      <div className="card__edition-head">
        {kind === 'translation' ? 'الترجمة' : 'التفسير'} · {labelOf(id)}
      </div>
      <div className="card__edition-body" dir={rtl ? 'rtl' : 'ltr'} style={{ textAlign: rtl ? 'start' : 'start' }}>
        {failed ? 'مش قادر أجيب النص ده دلوقتي.' : text || '…'}
      </div>
    </div>
  )
}

export function ChatScreen({
  onOpenVideo,
  onOpenFullPlayer,
  onOpenAyah,
  pendingQuery,
  onPendingHandled,
}: {
  onOpenVideo: (video: { title: string; url: string; thumb?: string }) => void
  onOpenFullPlayer: () => void
  onOpenAyah: (surah: number, ayah: number, editions?: AyahEditions) => void
  pendingQuery: string
  onPendingHandled: () => void
}) {
  const player = usePlayer()
  const reduced = useReducedMotion()

  const threadLoaded = useRef(false)
  const [messages, setMessages] = useState<Message[]>(() => {
    const saved = loadChat()
    return saved.length ? saved : [GREETING]
  })
  const [thinking, setThinking] = useState(false)
  const [input, setInput] = useState('')
  const [robot, setRobot] = useState<RobotState>('idle')
  const [readers, setReaders] = useState<Reciter[]>(cachedReaders())
  // The language he last asked a translation in, so «فرنسي» can follow «انجليزي».
  const lastTranslation = useRef<string | null>(null)
  // A modifier that arrived before there was a verse to apply it to, kept with the
  // thread so a reload does not lose it, and how many times we have asked for a verse.
  const pendingModifier = useRef<AnswerContext['pendingModifier']>(
    (() => {
      try {
        const raw = window.localStorage.getItem('rattel:pending:v1')
        return raw ? (JSON.parse(raw) as AnswerContext['pendingModifier']) : null
      } catch {
        return null
      }
    })(),
  )
  const pendingAsks = useRef(0)

  const lastSurah = useRef(0)
  const lastAyah = useRef(0)
  const lastReciter = useRef('')
  // One explicit record of the current request (reader, surah, ayah, rewaya, tilawa,
  // editions). A new message starts from it and overwrites only what it names.
  const request = useRef<RequestState>(loadRequest())
  const [panel, setPanel] = useState(false)
  const [pickedReciter, setPickedReciter] = useState(
    () => window.localStorage.getItem('rattel:lastReciter') ?? '',
  )

  const scrollRef = useRef<HTMLDivElement>(null)
  const cardEls = useRef(new Map<string, HTMLDivElement>())
  const [activeId, setActiveId] = useState<string | null>(null)
  const [cardVisible, setCardVisible] = useState(true)

  useEffect(() => {
    let alive = true
    void ensureReaders().then((list) => {
      if (alive) setReaders(list)
    })
    void ensureSheikhs()
    return () => {
      alive = false
    }
  }, [])

  const context = useCallback((): AnswerContext => {
    return {
      readers: cachedReaders(),
      sheikhs: cachedSheikhs(),
      lastSurah: lastSurah.current,
      lastAyah: lastAyah.current,
      lastReciter: lastReciter.current,
      lastTranslation: lastTranslation.current,
      pendingModifier: pendingModifier.current,
      pendingAsks: pendingAsks.current,
      state: request.current,
    }
  }, [])

  /**
   * Every answer — typed, or a chip on a card — lands through here, so the thread, the
   * remembered verse, the player and the page a named edition opens all stay in step.
   */
  const applyAnswer = useCallback(
    (answer: Answer) => {
      setMessages((prev) => [...prev, ...answer.messages])
      setRobot((answer.robot as RobotState) ?? 'idle')
      if (answer.remember?.surah) lastSurah.current = answer.remember.surah
      // A surah card clears it: after a whole surah there is no verse in context.
      if (answer.remember && 'ayah' in answer.remember) lastAyah.current = answer.remember.ayah ?? 0
      if (answer.remember?.reciter) lastReciter.current = answer.remember.reciter
      if (answer.remember?.translation) lastTranslation.current = answer.remember.translation
      if (answer.state) {
        request.current = answer.state
        saveRequest(answer.state)
      }
      // A question holds the modifier; any other answer spends it. Nothing carries over
      // into a later, unrelated request.
      if (answer.pendingModifier) {
        pendingModifier.current = answer.pendingModifier
        pendingAsks.current += 1
      } else {
        pendingModifier.current = null
        pendingAsks.current = 0
      }
      try {
        if (pendingModifier.current) {
          window.localStorage.setItem('rattel:pending:v1', JSON.stringify(pendingModifier.current))
        } else {
          window.localStorage.removeItem('rattel:pending:v1')
        }
      } catch {
        /* storage blocked */
      }
      if (answer.play && answer.play.queue.length) player.playQueue(answer.play.queue, answer.play.start)
      if (answer.open) {
        onOpenAyah(answer.open.surah, answer.open.ayah, {
          tafsir: answer.open.tafsir,
          translation: answer.open.translation,
        })
      }
      if (answer.robot === 'notfound' || answer.robot === 'happy') {
        window.setTimeout(() => setRobot('idle'), 2200)
      }
    },
    [onOpenAyah, player],
  )

  /** A chip on an asking card: the ayah is already settled, so it is answered here. */
  const finishAyah = useCallback(
    (surah: number, ayah: number, ask: EditionAsk) => {
      // A chip names the verse and the edition outright, so it is the new current request.
      request.current = {
        ...request.current,
        surah,
        ayah,
        ...(ask.translationId ? { translation: ask.translationId, tafsir: null } : {}),
        ...(ask.tafsirId ? { tafsir: ask.tafsirId, translation: null } : {}),
      }
      saveRequest(request.current)
      applyAnswer(answerForAyah(ask, surah, ayah))
    },
    [applyAnswer],
  )

  const scrollToEnd = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' })
  }, [reduced])

  useEffect(() => {
    scrollToEnd()
  }, [messages, thinking, scrollToEnd])

  // A restored thread lays out in stages — fonts, photos, cards — so the first
  // scroll lands short of the end and the thread reopens mid-history. Stay pinned
  // to the newest message while the column grows, until he scrolls away himself.
  useEffect(() => {
    const el = scrollRef.current
    const thread = el?.firstElementChild as HTMLElement | null
    if (!el || !thread) return
    let pinned = true
    const onScroll = () => {
      pinned = el.scrollHeight - el.scrollTop - el.clientHeight < 96
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    const pin = () => {
      if (pinned) el.scrollTop = el.scrollHeight
    }
    const ro = new ResizeObserver(pin)
    ro.observe(thread)
    ro.observe(el)
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', onScroll)
    }
  }, [])

  // The thread is only written back once it has been read: a save before the load
  // would overwrite his conversation with the greeting.
  useEffect(() => {
    if (!threadLoaded.current) {
      threadLoaded.current = true
      return
    }
    const timer = window.setTimeout(() => {
      try {
        saveThread(messages, (key, value) => window.localStorage.setItem(key, value))
      } catch {
        /* a full or blocked store keeps the thread in memory for this visit */
      }
    }, 400)
    return () => window.clearTimeout(timer)
  }, [messages])

  const notice = useCallback((text: string, variant: 'body' | 'mute' = 'mute') => {
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: 'bot', at: new Date().toISOString(), kind: 'text', lines: [{ text, variant }] },
    ])
  }, [])

  const play = useCallback(
    (surahNumber: number, reciterQuery: string) => {
      const resolved = resolvePlay(surahNumber, reciterQuery, '', cachedReaders())
      if (!resolved) return
      lastReciter.current = resolved.reciter.name
      if (resolved.missing) {
        // Never start his first available surah in place of the one he asked for.
        notice(
          `${resolved.reciter.name} مالوش تسجيل لسورة ${C.surah(surahNumber)?.name ?? ''} عندنا، فمش هشغّل سورة تانية مكانها.`,
          'body',
        )
        return
      }
      player.playQueue(resolved.queue, resolved.start)
    },
    [notice, player],
  )

  const playAyah = useCallback(
    (surahNumber: number, ayahNumber: number, reciterQuery: string) => {
      const list = cachedReaders()
      const pick =
        (reciterQuery ? reciterByName(reciterQuery, list, surahNumber) : null) ??
        list.find((r) => hasSurah(r, surahNumber)) ??
        list[0]
      if (!pick) {
        play(surahNumber, reciterQuery)
        return
      }
      const chosen = firstTilawa(pick, list)
      lastReciter.current = chosen.name
      const url = ayahFile(chosen.id, surahNumber, ayahNumber)
      const surahName = C.surah(surahNumber)?.name ?? ''
      if (url) {
        const track: Track = {
          title: 'سورة ' + surahName + ' · الآية ' + arabic(ayahNumber),
          subtitle: chosen.name + ' · آية ' + arabic(ayahNumber),
          url,
          image: chosen.imgUrl,
        }
        player.playTrack(track)
        return
      }
      const surahLabel = C.surah(surahNumber)?.name ?? ''
      if (!hasSurah(chosen, surahNumber)) {
        notice(`${chosen.name} مالوش تسجيل آية-بآية ولا تسجيل لسورة ${surahLabel}، فمش هشغّل حاجة.`, 'body')
        return
      }
      notice(`${chosen.name} مالوش تسجيل آية-بآية، فشغّلت سورة ${surahLabel} كاملة.`)
      play(surahNumber, chosen.name)
    },
    [play, player],
  )

  /** A range card plays ayah after ayah from the queue the answer already built. */
  const playRange = useCallback(
    (spans: { surah: number; from: number; to: number }[], reciterQuery: string) => {
      const list = cachedReaders()
      const first = spans[0]
      if (!first) return
      const pick =
        (reciterQuery ? reciterByName(reciterQuery, list, first.surah) : null) ??
        list.find((r) => hasSurah(r, first.surah)) ??
        list[0]
      if (!pick) return
      const chosen = firstTilawa(pick, list)
      const tracks: Track[] = []
      for (const span of spans) {
        for (let n = span.from; n <= span.to; n++) {
          const url = ayahFile(chosen.id, span.surah, n)
          if (!url) break
          tracks.push({
            title: 'سورة ' + (C.surah(span.surah)?.name ?? '') + ' · الآية ' + arabic(n),
            subtitle: chosen.name + (chosen.rewaya ? ' · ' + chosen.rewaya : ''),
            url,
            image: chosen.imgUrl,
          })
        }
      }
      if (tracks.length) player.playQueue(tracks, 0)
    },
    [player],
  )

  const appendAyah = useCallback((surahNumber: number, ayahNumber: number) => {
    lastSurah.current = surahNumber
    lastAyah.current = ayahNumber
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: 'bot', at: new Date().toISOString(), kind: 'ayah', surah: surahNumber, ayah: ayahNumber },
    ])
  }, [])

  const appendTafsir = useCallback((surahNumber: number, ayahNumber: number) => {
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: 'bot', at: new Date().toISOString(), kind: 'tafsir', surah: surahNumber, ayah: ayahNumber },
    ])
  }, [])

  const submit = useCallback(
    async (forced?: string) => {
      const text = (forced ?? input).trim()
      if (!text || thinking) return
      setInput('')
      setMessages((prev) => [...prev, { id: nextId(), role: 'user', text, at: new Date().toISOString() }])
      setThinking(true)
      setRobot('thinking')

      // The parser needs the readers; the app fetches them before the first answer.
      if (!cachedReaders().length) await ensureReaders().catch(() => [])
      setReaders(cachedReaders())

      // An ayah number with no surah leaves the last card asking which one; his next
      // short reply completes that request instead of starting a new one.
      const last = messages[messages.length - 1]
      const pending =
        last && last.role === 'bot' && last.kind === 'ask-surah'
          ? {
              ayah: last.ayah,
              tafsir: last.tafsir,
              translation: last.translation,
              wantsTafsir: last.wantsTafsir,
              wantsTranslation: last.wantsTranslation,
            }
          : null

      await new Promise((resolve) => window.setTimeout(resolve, 120))
      let answer: Answer
      try {
        answer = await answerFor(text, { ...context(), pending })
      } catch {
        answer = {
          messages: [
            {
              id: nextId(),
              role: 'bot' as const,
              at: new Date().toISOString(),
              kind: 'text' as const,
              lines: [{ text: 'حصلت مشكلة في فهم الطلب، جرّب صيغة أخرى.', variant: 'body' as const }],
            },
          ],
        }
      }
      setThinking(false)
      applyAnswer(answer)
    },
    [applyAnswer, context, input, messages, thinking],
  )

  const [voiceOpen, setVoiceOpen] = useState(false)

  const startVoice = useCallback(() => {
    setRobot('listening')
    setVoiceOpen(true)
  }, [])

  useEffect(() => {
    if (!pendingQuery) return
    void submit(pendingQuery)
    onPendingHandled()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuery])

  // Which card owns what is playing, so the pinned bar can mirror it.
  useEffect(() => {
    if (!player.current) {
      setActiveId(null)
      return
    }
    const list = cachedReaders()
    const match = messages.find((m) => {
      if (m.role !== 'bot') return false
      if (m.kind === 'play') {
        const resolved = resolvePlay(m.surah, m.reciter, m.rewaya, list)
        return sameItem(resolved?.queue[resolved.start]?.url ?? '', player.current?.url ?? '')
      }
      if (m.kind === 'item') return sameItem(m.url, player.current?.url ?? '')
      return false
    })
    setActiveId(match ? match.id : null)
  }, [messages, player.current])

  useEffect(() => {
    const el = activeId ? cardEls.current.get(activeId) : null
    const root = scrollRef.current
    if (!el || !root) {
      setCardVisible(true)
      return
    }
    // The bar is hidden only when the card has zero visible pixels. threshold 0 fires as
    // soon as any part of the card crosses the edge, and a ratio above 0 counts as
    // visible — 0.18 kept the bar up while a sliver of the card was still on screen.
    const observer = new IntersectionObserver(
      ([entry]) => setCardVisible(entry.intersectionRatio > 0),
      { root, threshold: 0, rootMargin: '0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [activeId, messages])

  // A track with no card in the thread (the one restored after a reload) still
  // needs a bar, so the rule is: show it unless its own card is on screen.
  const showPinned = Boolean(player.current && (!activeId || !cardVisible))

  // A card that is on screen right now must never leave the bar stuck on, whatever the
  // observer last reported after a sub-pixel scroll.
  useEffect(() => {
    if (!showPinned || !activeId) return
    const el = cardEls.current.get(activeId)
    if (!el) return
    const id = window.requestAnimationFrame(() => {
      const box = el.getBoundingClientRect()
      const root = scrollRef.current?.getBoundingClientRect()
      const visible =
        box.width > 0 &&
        box.height > 0 &&
        (!root || (box.bottom > root.top && box.top < root.bottom))
      if (visible) setCardVisible(true)
    })
    return () => window.cancelAnimationFrame(id)
  }, [showPinned, activeId, messages])

  const pinnedSub = useMemo(() => {
    const track = player.current
    if (!track) return ''
    const name = track.title.replace(/^سورة /, '').trim()
    const surah = track.title.startsWith('سورة ') ? C.surahByName(name) : undefined
    if (surah) {
      const parts = [arabic(surah.ayahs) + ' آيات']
      if (surah.type) parts.push(surah.type)
      parts.push(track.subtitle)
      return parts.join(' · ')
    }
    return track.subtitle
  }, [player.current])

  const registerCard = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) cardEls.current.set(id, el)
    else cardEls.current.delete(id)
  }, [])

  const botView = (m: Message) => {
    if (m.role !== 'bot') return null
    switch (m.kind) {
      case 'greeting':
        return (
          <>
            <div className="card__line">{m.title}</div>
            <div className="card__line card__line--dim">{m.sub}</div>
          </>
        )
      case 'text':
        return (
          <>
            {m.lines.map((line, i) => (
              <div
                key={i}
                className={
                  line.variant === 'quran'
                    ? 'card__quran'
                    : line.variant === 'small' || line.variant === 'mute'
                      ? 'card__line card__line--dim'
                      : line.variant === 'danger'
                        ? 'card__line'
                        : 'card__line'
                }
                style={line.variant === 'danger' ? { color: 'var(--danger)' } : undefined}
              >
                {line.text}
              </div>
            ))}
          </>
        )
      case 'ayah': {
        const surah = C.surah(m.surah)
        const entry = C.ayahs(m.surah).find((a) => a.number === m.ayah)
        if (!surah || !entry) {
          return <div className="card__line">ما لقيتش الآية دي.</div>
        }
        const reader = m.reciter || lastReciter.current
        return (
          <>
            {m.confirm ? <div className="card__line card__line--dim">لقيت أقرب آية لطلبك:</div> : null}
            <div className="card__quran">{entry.text}</div>
            <div className="card__ref">
              {m.label
                ? `${m.label} · سورة ${surah.name}`
                : m.to
                  ? `سورة ${surah.name} · الآيات ${arabic(m.ayah)}–${arabic(m.to)}`
                  : `سورة ${surah.name} · الآية ${arabic(m.ayah)}`}
              {reader ? ` · ${reader}` : ''}
            </div>
            {m.to || m.segments ? null : (
              <AyahBar surah={m.surah} ayah={m.ayah} reciterName={reader} reciterId={m.reciterId} />
            )}
            {m.edition ? (
              <EditionBlock id={m.edition.id} kind={m.edition.kind} surah={m.surah} ayah={m.ayah} />
            ) : null}
            <div className="card__actions">
              {m.to || m.segments ? (
                <button
                  type="button"
                  className="chip chip--gold"
                  onClick={() =>
                    playRange(m.segments ?? [{ surah: m.surah, from: m.ayah, to: m.to ?? m.ayah }], reader)
                  }
                >
                  شغّل المدى
                </button>
              ) : null}
              <button type="button" className="chip" onClick={() => appendTafsir(m.surah, m.ayah)}>
                تفسير
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => {
                  appendAyah(m.surah, m.ayah + 1)
                  playAyah(m.surah, m.ayah + 1, reader)
                }}
              >
                الآية التالية
              </button>
            </div>
            {m.note ? <div className="card__line card__line--dim">{m.note}</div> : null}
          </>
        )
      }
      case 'tafsir': {
        const surah = C.surah(m.surah)
        return (
          <>
            <div className="card__line">
              تفسير الآية {arabic(m.ayah)} من سورة {surah?.name ?? ''}
            </div>
            <div className="card__line card__line--dim">الميسّر — يفتح في صفحة الآية</div>
            <div className="card__actions">
              <button
                type="button"
                className="chip"
                onClick={() => onOpenAyah(m.surah, m.ayah, { tafsir: 'ar.muyassar', translation: null })}
              >
                افتح التفسير
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => onOpenAyah(m.surah, m.ayah, { tafsir: null, translation: 'en.sahih' })}
              >
                ترجمة
              </button>
            </div>
          </>
        )
      }
      case 'ask-translation': {
        const surah = C.surah(m.surah)
        return (
          <>
            <div className="card__line">
              ترجمة الآية {arabic(m.ayah)} من سورة {surah?.name ?? ''} بأي لغة؟
            </div>
            <div className="card__actions">
              {LANGUAGE_CHOICES.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  className="chip"
                  onClick={() => onOpenAyah(m.surah, m.ayah, { translation: choice.id })}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <div className="card__actions">
              <button
                type="button"
                className="chip chip--gold"
                onClick={() => onOpenAyah(m.surah, m.ayah, { tafsir: 'ar.muyassar' })}
              >
                عربي — التفسير الميسر
              </button>
            </div>
          </>
        )
      }
      case 'ask-tafsir': {
        const surah = C.surah(m.surah)
        return (
          <>
            <div className="card__line">
              تفسير الآية {arabic(m.ayah)} من سورة {surah?.name ?? ''} بأي تفسير؟
            </div>
            <div className="card__actions">
              {TAFSIR_CHOICES.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  className="chip"
                  onClick={() => onOpenAyah(m.surah, m.ayah, { tafsir: choice.id })}
                >
                  {choice.label}
                </button>
              ))}
            </div>
          </>
        )
      }
      case 'ask-surah': {
        // The number and the request are on the card, so the answer survives a reload.
        const ask: EditionAsk = {
          tafsirId: m.tafsir,
          translationId: m.translation,
          wantsTafsir: m.wantsTafsir,
          wantsTranslation: m.wantsTranslation,
        }
        return (
          <>
            <div className="card__line">الآية {arabic(m.ayah)} من أي سورة؟</div>
            <div className="card__actions">
              {COMMON_SURAHS.map((number) => {
                const s = C.surah(number)
                if (!s) return null
                return (
                  <button
                    key={number}
                    type="button"
                    className="chip"
                    onClick={() => finishAyah(number, m.ayah, ask)}
                  >
                    {s.name}
                  </button>
                )
              })}
            </div>
            <div className="card__line card__line--dim">أو اكتب اسم السورة.</div>
          </>
        )
      }
      case 'play': {
        const resolved = resolvePlay(m.surah, m.reciter, m.rewaya, readers)
        if (!resolved) return <div className="card__line">جارٍ تحميل القرّاء…</div>
        if (resolved.missing) {
          return (
            <div className="card__line card__line--dim">
              {resolved.reciter.name} مالوش تسجيل لسورة {C.surah(m.surah)?.name ?? ''} عندنا.
            </div>
          )
        }
        const surah = C.surah(m.surah)
        const meta = surah
          ? ['سورة ' + surah.name, arabic(surah.ayahs) + ' آيات', surah.type].filter(Boolean).join(' · ')
          : ''
        return (
          <div ref={(el) => registerCard(m.id, el)}>
            <PlayerCard
              queue={resolved.queue}
              startAt={resolved.start}
              art={thumbById(resolved.reciter.id) ?? resolved.reciter.imgUrl}
              name={resolved.reciter.name}
              rewaya={[resolved.reciter.rewaya, resolved.reciter.tilawa].filter(Boolean).join(' · ')}
              meta={meta}
              note={m.note}
              onOpenFull={onOpenFullPlayer}
            />
          </div>
        )
      }
      case 'item': {
        const track: Track = { title: m.title, subtitle: m.subtitle, url: m.url, image: m.image }
        return (
          <div ref={(el) => registerCard(m.id, el)}>
            <div className="card__line">{m.title}</div>
            <PlayerCard
              queue={[track]}
              startAt={0}
              art={m.image}
              name={m.speaker || m.title}
              rewaya={m.subtitle}
              downloadUrl={m.url}
              downloadTitle={m.title}
              onOpenFull={onOpenFullPlayer}
            />
          </div>
        )
      }
      case 'radio':
        return (
          <>
            <div className="card__line">إذاعات مباشرة</div>
            {m.stations.map((station) => (
              <button
                key={station.url}
                type="button"
                className="media-row"
                onClick={() =>
                  player.playTrack({
                    title: station.title,
                    subtitle: 'بث مباشر · ' + station.country,
                    url: station.url,
                  })
                }
              >
                <span className="media-row__play" aria-hidden>
                  <IconPlay size={13} />
                </span>
                <span className="grow">
                  <span className="media-row__title">{station.title}</span>
                  <span className="media-row__meta">{station.country}</span>
                </span>
              </button>
            ))}
          </>
        )
      case 'audio-list':
        return (
          <>
            {m.items.map((item: AudioItem, i) => {
              const speaker = m.speakers.find((s) => item.subtitle.includes(s.name))
              return (
                <button
                  key={item.url + i}
                  type="button"
                  className="media-row"
                  onClick={() => {
                    const track: Track = {
                      title: item.title,
                      subtitle: item.subtitle,
                      url: item.url,
                      image: speaker?.imgUrl ?? '',
                    }
                    player.playTrack(track)
                    setMessages((prev) => [
                      ...prev,
                      {
                        id: nextId(),
                        role: 'bot',
                        at: new Date().toISOString(),
                        kind: 'item',
                        title: item.title,
                        subtitle: item.subtitle,
                        speaker: speaker?.name ?? '',
                        image: speaker?.imgUrl ?? '',
                        url: item.url,
                      },
                    ])
                  }}
                >
                  <Photo
                    src={speaker ? thumbByUrl(speaker.imgUrl) ?? speaker.imgUrl : ''}
                    name={speaker?.name ?? item.title}
                    size={36}
                    className="media-row__photo"
                  />
                  <span className="grow">
                    <span className="media-row__title">{item.title}</span>
                    <span className="media-row__meta">{item.subtitle}</span>
                  </span>
                  <span className="media-row__play" aria-hidden>
                    <IconPlay size={13} />
                  </span>
                </button>
              )
            })}
          </>
        )
      case 'section-ask':
        return (
          <>
            <div className="card__line">{m.title} — أي واحد تحب أسمعه لك؟</div>
            <div className="card__line card__line--dim">قل اسم العنصر، أو «هات القائمة» لو عايز تشوف الكل.</div>
          </>
        )
      case 'video': {
        const pick = m.pick as VideoCard | undefined
        return (
          <>
            <div className="card__line">{m.speaker ? 'فيديوهات ' + m.speaker : 'الخطب المرئية'}</div>
            {pick ? (
              <>
                <div className="card__line card__line--dim">{pick.title}</div>
                <button
                  type="button"
                  className="card__button"
                  onClick={() => onOpenVideo({ title: pick.title, url: pick.url, thumb: pick.thumb })}
                >
                  شاهد داخل التطبيق
                </button>
              </>
            ) : (
              <div className="card__line card__line--dim">مفيش فيديو متاح الآن.</div>
            )}
            <a className="card__button card__button--ghost" href={m.url} target="_blank" rel="noreferrer">
              افتح على يوتيوب
            </a>
          </>
        )
      }
      case 'reels':
        return (
          <>
            <div className="card__line">مقاطع مرئية</div>
            {m.clips.map((clip) => (
              <div key={clip.url} className="media-row">
                <button
                  type="button"
                  className="grow"
                  style={{ textAlign: 'start' }}
                  onClick={() => onOpenVideo({ title: clip.title, url: clip.url })}
                >
                  <span className="media-row__title">{clip.title}</span>
                </button>
                <button
                  type="button"
                  className="media-row__play"
                  aria-label="تشغيل"
                  onClick={() => onOpenVideo({ title: clip.title, url: clip.url })}
                >
                  <IconPlay size={13} />
                </button>
                <DownloadPill url={clip.url} title={clip.title} />
              </div>
            ))}
          </>
        )
      case 'chips': {
        // One-shot: a tapped question spends itself, and a second tap does nothing.
        const spent = m.used === true
        return (
          <>
            <div className="card__line">{m.line}</div>
            <div className="card__actions">
              {m.items.map((item) => (
                <button
                  key={item.query}
                  type="button"
                  className="chip"
                  disabled={spent || thinking}
                  onClick={() => {
                    if (spent) return
                    setMessages((prev) => prev.map((msg) => (msg.id === m.id ? { ...msg, used: true } : msg)))
                    void submit(item.query)
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {m.hint ? <div className="card__line card__line--dim">{m.hint}</div> : null}
          </>
        )
      }
      case 'notfound':
        return (
          <>
            <div className="card__line">ما لقيتش نتيجة لـ «{m.query}».</div>
            {m.suggestions?.length ? (
              <div className="card__actions">
                {m.suggestions.map((s) => (
                  <button key={s.query} type="button" className="chip" onClick={() => void submit(s.query)}>
                    {s.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="card__line card__line--dim">
                جرّب: «سورة الكهف»، «آية الكرسي»، «تلاوة المنشاوي»، «ابتهالات»، «خطبة».
              </div>
            )}
          </>
        )
      case 'verse-choice':
        return (
          <>
            <div className="card__line">مفيش آية مطابقة بالحرف لطلبك.</div>
            <div className="card__line card__line--dim">دي أقرب الآيات — افتح اللي تقصده واسمعه من هناك:</div>
            <div className="verse-picks">
              {m.items.map((item) => {
                const surah = C.surah(item.surah)
                const entry = C.ayahs(item.surah).find((a) => a.number === item.ayah)
                if (!surah || !entry) return null
                return (
                  <button
                    key={`${item.surah}:${item.ayah}`}
                    type="button"
                    className="verse-pick"
                    onClick={() => onOpenAyah(item.surah, item.ayah)}
                  >
                    <span className="verse-pick__text">{entry.text}</span>
                    <span className="verse-pick__ref">
                      سورة {surah.name} · الآية {arabic(item.ayah)}
                    </span>
                  </button>
                )
              })}
            </div>
          </>
        )
      case 'reciter-miss':
        return (
          <>
            <div className="card__line">مفيش قارئ بالاسم «{m.phrase}» عندنا.</div>
            <div className="card__line card__line--dim">تحب أسمعك لمين؟</div>
            <div className="card__actions">
              {m.suggestions.map((s) => (
                <button key={s.query} type="button" className="chip" onClick={() => void submit(s.query)}>
                  {s.label}
                </button>
              ))}
            </div>
          </>
        )
      default:
        return null
    }
  }

  return (
    <div className="screen">
      <header className="chat__head">
        <Robot state={robot} size={44} />
        <div className="grow">
          <div className="chat__title">المحادثة</div>
          <div className="chat__sub">عبدالله — اسأل عن آية أو تلاوة أو خطبة</div>
        </div>
        <button type="button" className="chat__head-action" aria-label="القرّاء" onClick={() => setPanel(true)}>
          <IconPeople size={17} />
        </button>
      </header>

      <ReciterPanel
        open={panel}
        picked={pickedReciter}
        onClose={() => setPanel(false)}
        onPick={(name) => {
          // Only the next request changes: nothing playing is touched.
          lastReciter.current = name
          window.localStorage.setItem('rattel:lastReciter', name)
          setPickedReciter(name)
        }}
      />

      <div className="screen__body scroll" ref={scrollRef}>
        <div className="thread">
          <div className="day">اليوم</div>
          {messages.map((m) => {
            if (m.role === 'user') {
              return (
                <motion.div
                  key={m.id}
                  className="msg msg--user"
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
                >
                  <div className="msg__column">
                    <div className="bubble">{m.text}</div>
                    <div className="stamp">{stamp(new Date(m.at))}</div>
                  </div>
                </motion.div>
              )
            }
            return (
              <motion.div
                key={m.id}
                className="msg"
                initial={reduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <Robot state="idle" size={34} className="msg__avatar" />
                <div className="card">
                  {botView(m)}
                  <div className="stamp">{stamp(new Date(m.at))}</div>
                </div>
              </motion.div>
            )
          })}

          <AnimatePresence>
            {thinking && (
              <motion.div
                className="msg"
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
              >
                <Robot state="thinking" size={34} className="msg__avatar" />
                <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="card__line card__line--dim" style={{ margin: 0 }}>
                    أفكر…
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <VoiceSheet
        open={voiceOpen}
        onClose={() => {
          setVoiceOpen(false)
          setRobot('idle')
        }}
        onText={(text) => {
          setInput(text)
          void submit(text)
        }}
      />

      <AnimatePresence initial={false}>
        {showPinned && player.current && (
          <motion.div
            className="pinned"
            initial={reduced ? { opacity: 0 } : { y: 14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { y: 14, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            onClick={() => {
              // Back to the card that owns the track, landed where it was — computed
              // against the chat's own scroller. scrollIntoView here walked the outer
              // document and reset the thread to its start.
              const sc = scrollRef.current
              const stored = activeId ? cardEls.current.get(activeId) : null
              const el =
                stored && stored.isConnected
                  ? stored
                  : (Array.from(cardEls.current.values()).find((node) => node.isConnected) ?? null)
              if (!sc || !el) return
              const offset =
                el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 12
              sc.scrollTo({ top: Math.max(0, offset), behavior: reduced ? 'auto' : 'smooth' })
            }}
          >
            <Photo src={player.current.image} name={player.current.subtitle} size={36} className="pinned__art" />
            <div className="grow">
              <div className="pinned__title ellipsis">{player.current.title}</div>
              <div className="pinned__sub ellipsis">{pinnedSub}</div>
            </div>
            <button
              type="button"
              className="pinned__toggle"
              aria-label={player.playing ? 'إيقاف مؤقت' : 'تشغيل'}
              onClick={(e) => {
                e.stopPropagation()
                player.toggle()
              }}
            >
              {player.playing ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <rect x="6.5" y="4.5" width="4" height="15" rx="1.6" />
                  <rect x="13.5" y="4.5" width="4" height="15" rx="1.6" />
                </svg>
              ) : (
                <IconPlay size={14} />
              )}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="composer">
        <div className="composer__field">
          <input
            className="composer__input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit()
            }}
            placeholder="اكتب سؤالك…"
            aria-label="اكتب سؤالك"
            enterKeyHint="send"
          />
          <button
            type="button"
            className={`composer__mic ${voiceOpen ? 'is-live' : ''}`}
            aria-label="بحث بالصوت"
            onClick={startVoice}
          >
            <IconMic size={19} />
          </button>
        </div>
        <button
          type="button"
          className="composer__send"
          aria-label="إرسال"
          disabled={!input.trim() || thinking}
          onClick={() => void submit()}
        >
          <IconSend size={20} />
        </button>
      </div>


    </div>
  )
}
