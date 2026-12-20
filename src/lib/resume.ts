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

export function saveResume(track: Track, ms: number): void {
  if (!track.url || !Number.isFinite(ms) || ms < 0) return
  writeJson(AT(track.url), { track, ms })
  writeJson(LAST, { track, ms })
}

export function resumeFor(url: string): Resume | null {
  if (!url) return null
  const saved = readJson<Resume | null>(AT(url), null)
  return saved && saved.track && sameItem(saved.track.url, url) ? saved : null
}

export function lastResume(): Resume | null {
  const saved = readJson<Resume | null>(LAST, null)
  return saved && saved.track && saved.track.url ? saved : null
}

export function clearResume(url: string): void {
  writeJson(AT(url), null)
  writeJson(LAST, null)
}
