/**
 * The conversation's current request, as one explicit record.
 *
 * His rule: «ولو رجعت طلبت بعدها طلب الطلب السابق يكون في الحساب الا لو الطلب الجديد
 * منفصل» — a new message starts from this state and only overwrites the slots it names,
 * unless it is a separate request that carries its own values. Keeping the slots in one
 * object (rather than a handful of refs) is what makes «الآية ٣» after «الحجر ٢٦ بصوت
 * ياسر الدوسري» land on الحجر ٣ with ياسر, and what lets a slot be cleared on purpose
 * when carrying it would make the answer wrong.
 */
export type RequestState = {
  /** Full reader id (key/rewaya/tilawa), never the bare name. */
  reciterId: string
  reciterName: string
  surah: number
  ayah: number
  rewaya: string
  tilawa: string
  /** Translation edition id, e.g. `fr.hamidullah`. */
  translation: string | null
  /** Tafsir edition id. */
  tafsir: string | null
  /**
   * The reader was named together with one verse («الحجر ٢٦ بصوت ياسر»). That is a
   * one-off: it does not follow him to a different surah.
   */
  oneOffReader: boolean
}

export const emptyRequest = (): RequestState => ({
  reciterId: '',
  reciterName: '',
  surah: 0,
  ayah: 0,
  rewaya: '',
  tilawa: '',
  translation: null,
  tafsir: null,
  oneOffReader: false,
})

const KEY = 'rattel:state:v2'

/** The state survives a reload, so «كمّل» still knows what he was listening to. */
export function loadRequest(): RequestState {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return emptyRequest()
    const saved = JSON.parse(raw) as Partial<RequestState>
    // Older builds could mark a reader as a one-off; he carries, so it never does.
    return { ...emptyRequest(), ...saved, oneOffReader: false }
  } catch {
    return emptyRequest()
  }
}

export function saveRequest(state: RequestState): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* storage blocked */
  }
}

/** One line for the report and for the test harness: what the next turn starts from. */
export function describeRequest(state: RequestState): string {
  const parts: string[] = []
  if (state.reciterName) parts.push(state.reciterName)
  if (state.surah) parts.push(`سورة ${state.surah}`)
  if (state.ayah) parts.push(`آية ${state.ayah}`)
  if (state.translation) parts.push(`ترجمة ${state.translation}`)
  if (state.tafsir) parts.push(`تفسير ${state.tafsir}`)
  return parts.join(' · ')
}
