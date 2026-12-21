import { readJson, writeJson } from './storage'

/**
 * Web downloads: fetch the file, count real bytes, then hand the browser a Blob.
 * Same states as the app: idle, a live percentage, done, failed.
 */
export type DownloadStatus = 'idle' | 'downloading' | 'done' | 'failed'
export type DownloadEntry = { status: DownloadStatus; percent: number }

const KEY = 'rattel:downloads'
const doneUrls = new Set<string>(readJson<string[]>(KEY, []))
const entries = new Map<string, DownloadEntry>()
const listeners = new Map<string, Set<() => void>>()

function emit(url: string): void {
  for (const cb of listeners.get(url) ?? []) cb()
}

function set(url: string, entry: DownloadEntry): void {
  entries.set(url, entry)
  emit(url)
}

export function subscribe(url: string, cb: () => void): () => void {
  const set_ = listeners.get(url) ?? new Set<() => void>()
  set_.add(cb)
  listeners.set(url, set_)
  return () => {
    set_.delete(cb)
  }
}

export function isDone(url: string): boolean {
  return doneUrls.has(url)
}

export function entryFor(url: string): DownloadEntry {
  if (doneUrls.has(url)) return { status: 'done', percent: 100 }
  return entries.get(url) ?? { status: 'idle', percent: 0 }
}

function fileNameFor(title: string, url: string): string {
  const clean = (title || 'rattel').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'rattel'
  const isAudio =
    /\.(mp3|m4a|ogg)$/i.test(url) ||
    url.includes('/audio/') ||
    url.includes('/Qari/') ||
    url.includes('everyayah') ||
    url.includes('mp3quran')
  return clean + (isAudio ? '.mp3' : '.mp4')
}

function saveBlob(blob: Blob, name: string): void {
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}

export async function startDownload(url: string, title: string): Promise<string | null> {
  if (doneUrls.has(url)) return null
  set(url, { status: 'downloading', percent: 0 })
  const name = fileNameFor(title, url)
  try {
    const res = await fetch(url, { headers: { Accept: '*/*' } })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const total = Number(res.headers.get('content-length') ?? 0)
    if (!res.body) {
      const blob = await res.blob()
      saveBlob(blob, name)
    } else {
      const reader = res.body.getReader()
      const chunks: Uint8Array[] = []
      let written = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          chunks.push(value)
          written += value.byteLength
          if (total > 0) set(url, { status: 'downloading', percent: Math.min(99, Math.round((written * 100) / total)) })
        }
      }
      const blob = new Blob(chunks as BlobPart[], { type: name.endsWith('.mp3') ? 'audio/mpeg' : 'video/mp4' })
      saveBlob(blob, name)
    }
    doneUrls.add(url)
    writeJson(KEY, Array.from(doneUrls))
    set(url, { status: 'done', percent: 100 })
    return name
  } catch {
    set(url, { status: 'failed', percent: 0 })
    return null
  }
}
