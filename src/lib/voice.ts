import { useCallback, useMemo, useRef, useState } from 'react'

/**
 * Arabic speech input through the Web Speech API. Browsers that ship no recogniser
 * get a plain state instead of a dead button.
 */
type RecognitionAlternative = { transcript?: string }
type RecognitionResultList = {
  length: number
  [index: number]: { isFinal?: boolean; 0?: RecognitionAlternative }
}
type RecognitionEvent = { resultIndex?: number; results?: RecognitionResultList }
type Recognition = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  continuous: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
  start: () => void
  stop: () => void
  abort?: () => void
}
type RecognitionCtor = new () => Recognition

export const VOICE_UNSUPPORTED = 'مش مدعوم في المتصفح ده'

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function messageFor(error: string | undefined): string {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'محتاج إذن المايك للبحث بالصوت'
    case 'no-speech':
      return 'مسمعتش حاجة، جرّب تاني'
    case 'no-match':
      return 'مسمعتش حاجة، جرّب تاني'
    case 'audio-capture':
      return 'مفيش مايك متاح على الجهاز ده'
    case 'network':
      return 'تعذر التعرف على الصوت، جرّب تاني'
    default:
      return 'حصلت مشكلة في البحث الصوتي'
  }
}

export type Voice = {
  supported: boolean
  listening: boolean
  /** What the recogniser is hearing right now, before it commits to a result. */
  interim: string
  error: string
  start: () => void
  stop: () => void
  clearError: () => void
}

export function useVoiceInput(onText: (text: string) => void): Voice {
  const supported = useMemo(() => Boolean(recognitionCtor()), [])
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const recRef = useRef<Recognition | null>(null)

  const release = useCallback(() => {
    const rec = recRef.current
    recRef.current = null
    if (!rec) return
    try {
      rec.abort?.()
    } catch {
      /* already gone */
    }
    try {
      rec.stop()
    } catch {
      /* already stopped */
    }
  }, [])

  const start = useCallback(() => {
    setError('')
    setInterim('')
    const Ctor = recognitionCtor()
    if (!Ctor) {
      setError(VOICE_UNSUPPORTED)
      return
    }
    release()
    const rec = new Ctor()
    rec.lang = 'ar-SA'
    // Interim results are what makes the sheet show the words as he speaks.
    rec.interimResults = true
    rec.maxAlternatives = 1
    rec.continuous = false
    rec.onstart = () => setListening(true)
    rec.onresult = (event) => {
      const results = event.results
      if (!results) return
      let partial = ''
      for (let i = event.resultIndex ?? 0; i < results.length; i++) {
        const entry = results[i]
        const text = entry?.[0]?.transcript?.trim() ?? ''
        if (!text) continue
        if (entry.isFinal) {
          setInterim('')
          onText(text)
          return
        }
        partial = partial ? partial + ' ' + text : text
      }
      if (partial) setInterim(partial)
    }
    rec.onerror = (event) => {
      setListening(false)
      setInterim('')
      setError(messageFor(event.error))
    }
    rec.onend = () => {
      if (recRef.current === rec) recRef.current = null
      setListening(false)
    }
    recRef.current = rec
    try {
      rec.start()
    } catch {
      recRef.current = null
      setError('مش قادر أبدأ التسجيل، جرّب تاني')
    }
  }, [onText, release])

  const stop = useCallback(() => {
    release()
    setListening(false)
    setInterim('')
  }, [release])

  const clearError = useCallback(() => setError(''), [])

  return { supported, listening, interim, error, start, stop, clearError }
}
