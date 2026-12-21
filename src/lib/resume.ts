import { absoluteUrl } from './api'
import { itemKey, sameItem } from './itemIdentity'
import { readJson, writeJson } from './storage'
import type { Track } from './types'

/**
 * Where each card's audio stopped. Keyed by the track's own item — its URL without the
 * origin — so a card comes back with its own reciter and its own link, and a failover
 * to another API origin does not lose the position. Never someone else's position.
 */
type Resume = { track: Track; ms: number }

const LAST = 'rattel:resume:last'
const AT = (url: string) => 'rattel:resume:' + itemKey(url)

/**
 * The url stored here is absolute against the API origin, never a bare path: a stored
 * «/Qari/...» resolves against the site origin after a reload and 404s, which is the same
 * defect the player had before it was fixed to build absolute urls.
 */
export function saveResume(track: Track, ms: number): void {
  if (!track.url || !Number.isFinite(ms) || ms < 0) return
  const record = { track: { ...track, url: absoluteUrl(track.url) }, ms }
  writeJson(AT(track.url), record)
  writeJson(LAST, record)
}

export function resumeFor(url: string): Resume | null {
  if (!url) return null
  const saved = readJson<Resume | null>(AT(url), null)
  if (!saved || !saved.track || !sameItem(saved.track.url, url)) return null
  // A record written by an older build can still hold a bare path.
  return { ...saved, track: { ...saved.track, url: absoluteUrl(saved.track.url) } }
}

export function lastResume(): Resume | null {
  const saved = readJson<Resume | null>(LAST, null)
  if (!saved || !saved.track || !saved.track.url) return null
  return { ...saved, track: { ...saved.track, url: absoluteUrl(saved.track.url) } }
}

export function clearResume(url: string): void {
  writeJson(AT(url), null)
  writeJson(LAST, null)
}
