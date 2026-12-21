import * as Api from './api'
import { invalidateReciters } from './gazetteer'
import type { RadioStation, Reciter, Sheikh } from './types'

/**
 * In-memory copies of the API lists so screens do not refetch on every visit,
 * seeded from the bundled snapshots so the first paint is never empty. Port of Cache.kt.
 */
let readers: Reciter[] = []
let sheikhs: Sheikh[] = []
let radios: RadioStation[] = []
let readersLoading: Promise<Reciter[]> | null = null
let sheikhsLoading: Promise<Sheikh[]> | null = null
let radiosLoading: Promise<RadioStation[]> | null = null

export function cachedReaders(): Reciter[] {
  return readers
}

export function cachedSheikhs(): Sheikh[] {
  return sheikhs
}

export function cachedRadios(): RadioStation[] {
  return radios
}

function dedupeById<T extends { id: string }>(list: T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of list) {
    const key = item.id.trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

/**
 * One row per reader name, for the lists that show people.
 *
 * The full reader list holds every recording a name has — عبد الباسط مرتّل and
 * عبد الباسط مجوّد are two entries, not two people. Resolution needs them all;
 * a list of names shows the one we would play by default.
 */
export function readersForDisplay(list: Reciter[] = readers): Reciter[] {
  const rank = (r: Reciter) =>
    r.tilawa.includes('مرتل') && r.rewaya.includes('حفص') ? 0 : r.tilawa.includes('مرتل') ? 1 : 2
  const best = new Map<string, Reciter>()
  for (const r of list) {
    const key = r.name.trim()
    const current = best.get(key)
    if (!current || rank(r) < rank(current)) best.set(key, r)
  }
  const seen = new Set<string>()
  const out: Reciter[] = []
  for (const r of list) {
    const key = r.name.trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    const pick = best.get(key)
    if (pick) out.push(pick)
  }
  return out
}

function dedupeByName<T extends { name: string }>(list: T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of list) {
    const key = item.name.trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

/** Readers from the last good list and the bundled snapshot immediately, then live. */
export async function ensureReaders(force = false): Promise<Reciter[]> {
  if (readers.length && !force) return readers
  if (!readersLoading) {
    // Paint what we already have before any request: the last list the API gave us,
    // then the bundled snapshot. The refresh runs behind it.
    if (!readers.length) {
      const cached = Api.cachedBody('/reader')
      if (cached) {
        const saved = Api.parseReadersBody(cached)
        if (saved.length) readers = dedupeById(saved)
      }
    }
    readersLoading = (async () => {
      const local = await Api.readersLocal().catch(() => [] as Reciter[])
      if (local.length) readers = dedupeById(Api.mergeById(readers, local, (r) => r.id))
      try {
        const live = await Api.readers(force)
        if (live.length) {
          // merge by id: a shorter or older answer never drops a reciter we know
          readers = dedupeById(Api.mergeById(readers, live, (r) => r.id))
          invalidateReciters()
        }
      } catch {
        /* the cached list and the snapshot stand in: a stale list beats a blank screen */
      }
      return readers
    })()
  }
  return readersLoading
}

export async function ensureSheikhs(force = false): Promise<Sheikh[]> {
  if (sheikhs.length && !force) return sheikhs
  if (!sheikhsLoading) {
    sheikhsLoading = (async () => {
      const local = await Api.sheikhsLocal().catch(() => [] as Sheikh[])
      if (local.length) sheikhs = dedupeByName(local)
      try {
        const live = await Api.sheikhs(force)
        if (live.length) sheikhs = dedupeByName(Api.mergeById(sheikhs, live, (s) => s.id))
      } catch {
        /* the snapshot stands in */
      }
      return sheikhs
    })()
  }
  return sheikhsLoading
}

export async function ensureRadios(force = false): Promise<RadioStation[]> {
  if (radios.length && !force) return radios
  if (!radiosLoading) {
    radiosLoading = (async () => {
      const local = await Api.radiosLocal().catch(() => [] as RadioStation[])
      if (local.length) radios = local
      try {
        const live = await Api.radios(force)
        if (live.length) radios = Api.mergeById(radios, live, (r) => r.url)
      } catch {
        /* the snapshot stands in */
      }
      return radios
    })()
  }
  return radiosLoading
}

export function defaultReciter(): Reciter | null {
  const minshawi = readers.find((r) => r.id.startsWith('Mohammedalminshawi') && r.fullSurah)
  if (minshawi) return minshawi
  return readers.find((r) => r.fullSurah) ?? readers[0] ?? null
}

/** «آخر تحديث» for the home footer: the API's own date, else when we last confirmed it. */
export function lastUpdateLabel(): string {
  const fromApi = Api.lastUpdateFor('/reader')
  if (fromApi) return fromApi
  const at = Api.lastFetched('/reader')
  if (!at) return ''
  return new Date(at).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })
}

/** Which origin answered, for the diagnostics sheet. */
export function originLabel(): string {
  const host = Api.origin().split('//')[1]?.split('.workers.dev')[0] ?? ''
  return host.replace('m5rislamic-api-github-io.', '')
}
