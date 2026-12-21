import { readJson } from './storage'
import type { Reciter } from './types'

/**
 * The bundled 240px photos, so a real face is on screen before (or without) the
 * network — the API's /image/reader always returns a ~2MB PNG. Port of Images.kt.
 */
let byId: Record<string, string> = {}
let byUrl: Record<string, string> = {}
let loaded = false

function asset(name: string): string {
  return new URL(`thumbs/${name}`, document.baseURI).toString()
}

function pathKey(url: string): string {
  const at = url.indexOf('.workers.dev')
  return at >= 0 ? url.slice(at + '.workers.dev'.length) : url
}

export async function loadThumbs(): Promise<void> {
  if (loaded) return
  loaded = true
  const [reciterMap, speakerMap] = await Promise.all([
    fetch(new URL('data/reciter_thumbs.json', document.baseURI)).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    fetch(new URL('data/speaker_thumbs.json', document.baseURI)).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ])
  byId = (reciterMap as Record<string, string>) ?? {}
  const urlMap: Record<string, string> = {}
  for (const [key, value] of Object.entries((speakerMap as Record<string, string>) ?? {})) {
    urlMap[pathKey(key)] = value
  }
  byUrl = urlMap
}

export function thumbById(reciterId: string): string | null {
  const name = byId[reciterId]
  return name ? asset(name) : null
}

export function thumbByUrl(url: string): string | null {
  const name = byUrl[pathKey(url)]
  return name ? asset(name) : null
}

/** The photo to show for a reciter: bundled thumb first, the API image second. */
export function reciterPhoto(reciter: Reciter | undefined | null): string {
  if (!reciter) return ''
  return thumbById(reciter.id) ?? reciter.imgUrl
}

export function readStoredReciter(): string {
  return readJson<string>('rattel:lastReciter', '')
}
