import { useCallback, useMemo, useRef, useState } from 'react'

/**
 * Arabic speech input through the Web Speech API. Browsers that ship no recogniser
 * get a plain state instead of a dead button.
 */
type RecognitionResult = { results?: { 0?: { 0?: { transcript?: string } } } }
type Recognition = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  continuous: boolean
  onresult: ((event: RecognitionResult) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
  start: () => void
  stop: () => void
}
type RecognitionCtor = new () => Recognition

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
    case 'audio-capture':
      return 'مفيش مايك متاح على الجهاز ده'
    case 'network':
      return 'تعذر التعرف على الصوت، جرّب تاني'
    default:
      return 'حصلت مشكلة في البحث الصوتي'
  }
}

export function useVoiceInput(onText: (text: string) => void) {
  const supported = useMemo(() => Boolean(recognitionCtor()), [])
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const recRef = useRef<Recognition | null>(null)

  const start = useCallback(() => {
    setError('')
    const Ctor = recognitionCtor()
    if (!Ctor) {
      setError('مش مدعوم في المتصفح ده')
      return
    }
    if (recRef.current) {
      try {
        recRef.current.stop()
      } catch {
        /* already stopped */
      }
      return
    }
    const rec = new Ctor()
    rec.lang = 'ar-SA'
    rec.interimResults = false
    rec.maxAlternatives = 1
    rec.continuous = false
    rec.onstart = () => setListening(true)
    rec.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript?.trim()
      if (text) onText(text)
    }
    rec.onerror = (event) => setError(messageFor(event.error))
    rec.onend = () => {
      recRef.current = null
      setListening(false)
    }
    recRef.current = rec
    try {
      rec.start()
    } catch {
      recRef.current = null
      setError('مش قادر أبدأ التسجيل، جرّب تاني')
    }
  }, [onText])

  const clearError = useCallback(() => setError(''), [])

  return { supported, listening, error, start, clearError }
}
