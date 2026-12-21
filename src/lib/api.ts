import { hashCode } from './arabic'
import { read, readJson, write, writeJson } from './storage'
import type { AudioItem, Channel, RadioStation, Reciter, Sheikh, Speaker, VideoCard } from './types'

/**
 * Talks to m5rislamic-api. One origin is picked at random per launch; every call
 * starts there and fails over to the other origins (the workers answer 503
 * "error code: 1102" when overloaded). Port of Api.kt.
 */
export const ORIGINS = [
  'https://m5rislamic-api-github-io.ma7moudkhalidrady-557.workers.dev',
  'https://m5rislamic-api-github-io.m5rislamic-api-50b.workers.dev',
  'https://m5rislamic-api-github-io.muslimencolopedia.workers.dev',
  'https://m5rislamic-api-github-io.iamnewprogrammer.workers.dev',
  'https://m5rislamic-api-github-io.m5rislamic-api.workers.dev',
]

let active = ORIGINS[0]
let lastError = ''
const updateDates = new Map<string, string>()

/** How long a cached list is trusted before it is revalidated, in ms. */
export const FRESH_MS = 15 * 60 * 1000

/** The API's own last_update_date for the list it served on that path. */
export function lastUpdateFor(path: string): string {
  return updateDates.get(path) ?? ''
}

function noteUpdate(path: string, root: unknown): void {
  const value = (root as { last_update_date?: unknown } | null)?.last_update_date
  if (typeof value === 'string' && value) updateDates.set(path, value)
}

export class ApiError extends Error {}

export function origin(): string {
  return active
}

export function lastApiError(): string {
  return lastError
}

function shuffle<T>(list: T[]): T[] {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Pick the launch origin. */
export function chooseOrigin(): void {
  active = ORIGINS[Math.floor(Math.random() * ORIGINS.length)]
}

/** Moves to another origin and returns it, for retrying a failed play. */
export function nextOrigin(): string {
  const others = ORIGINS.filter((o) => o !== active)
  if (others.length) active = others[Math.floor(Math.random() * others.length)]
  return active
}

/** Rewrites any API origin inside a URL the server returned to the active one. */
export function normalizeUrl(url: string): string {
  if (!url) return url
  for (const o of ORIGINS) if (url.startsWith(o)) return active + url.slice(o.length)
  return url
}

export function isApiUrl(url: string): boolean {
  if (url.startsWith('/')) return true
  return ORIGINS.some((o) => url.startsWith(o))
}

export function enc(value: string): string {
  return encodeURIComponent(value)
}

type FetchResult = { status: number; body: string; etag: string }

/** One GET, optionally conditional. A 304 comes back with an empty body. */
async function fetchText(url: string, etag: string | null = null, accept = 'application/json'): Promise<FetchResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  const headers: Record<string, string> = { Accept: accept }
  if (etag) headers['If-None-Match'] = etag
  try {
    const res = await fetch(url, { headers, signal: controller.signal })
    if (res.status === 304) return { status: 304, body: '', etag: etag ?? '' }
    const body = await res.text()
    if (!res.ok) throw new ApiError('HTTP ' + res.status)
    if (body.includes('error code:')) throw new ApiError('worker busy')
    return { status: res.status, body, etag: res.headers.get('ETag') ?? '' }
  } finally {
    clearTimeout(timer)
  }
}

function order(): string[] {
  return [active, ...shuffle(ORIGINS.filter((o) => o !== active))]
}

/** How long to wait between attempts when the worker answers 5xx. */
const RETRY_DELAYS = [300, 900, 1800]

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** One GET, failing over across origins until one answers. */
export async function get(path: string): Promise<string> {
  if (path.startsWith('http')) return (await fetchText(path)).body
  let last: unknown = null
  // The big list routes answer 503 «error code: 1102» in bursts while a single item
  // route answers at once, so a failed pass is retried before it is called a failure.
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    if (attempt > 0) await wait(RETRY_DELAYS[attempt - 1])
    for (const o of order()) {
      try {
        const res = await fetchText(o + path)
        active = o
        lastError = ''
        return res.body
      } catch (e) {
        last = e
      }
    }
  }
  lastError = last instanceof Error ? last.message : 'network'
  throw new ApiError(lastError)
}

/**
 * Same as get(), but cached: the last good body is kept in localStorage and its
 * The payload is kept and reused inside a freshness window, and its ETag is
 * replayed as If-None-Match when the worker exposes one, so an unchanged payload
 * costs headers only. A worker outage still shows the previous list.
 */
export async function getCached(path: string, force = false): Promise<string> {
  const key = 'api:' + hashCode(path)
  const metaKey = 'api:meta:' + hashCode(path)
  const cached = read(key)
  const meta = readJson<{ etag: string; at: number } | null>(metaKey, null)

  // Fresh enough: no request at all. Otherwise revalidate, which is headers-only
  // once the payload is unchanged and the worker exposes its ETag.
  if (!force && cached && cached.length > 2 && meta && Date.now() - meta.at < FRESH_MS) {
    return cached
  }

  const etag = meta?.etag || null
  let last: unknown = null

  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    if (attempt > 0) await wait(RETRY_DELAYS[attempt - 1])
    for (const o of order()) {
      try {
        const res = await fetchText(o + path, etag)
        active = o
        lastError = ''
        if (res.status === 304 && cached && cached.length > 2) {
          writeJson(metaKey, { etag: res.etag || etag || '', at: Date.now() })
          return cached
        }
        if (res.body) {
          write(key, res.body)
          writeJson(metaKey, { etag: res.etag, at: Date.now() })
          return res.body
        }
      } catch (e) {
        last = e
      }
    }
  }

  if (cached && cached.length > 2) return cached
  lastError = last instanceof Error ? last.message : 'network'
  throw new ApiError(lastError)
}

/**
 * The last good body for a path, read straight from localStorage with no request.
 * A cold start shows the list it already had while the refresh runs, and keeps it if
 * the refresh fails: a stale list beats a blank screen.
 */
export function cachedBody(path: string): string | null {
  const body = read('api:' + hashCode(path))
  return body && body.length > 2 ? body : null
}

/** Parse a stored /reader body, for painting the cached list before any request. */
export function parseReadersBody(body: string): Reciter[] {
  try {
    return parseReaders(JSON.parse(body))
  } catch {
    return []
  }
}

/** When a cached path was last confirmed by the server, for the «آخر تحديث» line. */
export function lastFetched(path: string): number | null {
  const meta = readJson<{ etag: string; at: number } | null>('api:meta:' + hashCode(path), null)
  return meta?.at ?? null
}

export type CacheStats = { entries: number; bytes: number }
export function cacheStats(): CacheStats {
  let entries = 0
  let bytes = 0
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (!key || !key.startsWith('api:')) continue
      if (key.startsWith('api:meta:')) continue
      entries += 1
      bytes += (window.localStorage.getItem(key) ?? '').length
    }
  } catch {
    /* storage blocked */
  }
  return { entries, bytes }
}

export function clearCache(): number {
  let removed = 0
  try {
    const keys: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key && key.startsWith('api:')) keys.push(key)
    }
    for (const key of keys) {
      window.localStorage.removeItem(key)
      removed += 1
    }
  } catch {
    /* storage blocked */
  }
  return removed
}

/** Merge by id: the server's order wins, anything cached that vanished is kept. */
export function mergeById<T, K>(previous: T[], next: T[], keyOf: (item: T) => K): T[] {
  const seen = new Set(next.map(keyOf))
  const kept = previous.filter((item) => !seen.has(keyOf(item)))
  return [...next, ...kept]
}

function dataUrl(name: string): string {
  return new URL(`data/${name}`, document.baseURI).toString()
}

async function assetJson(name: string): Promise<unknown | null> {
  try {
    const res = await fetch(dataUrl(name))
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' ? v : fallback)

function reciterOf(o: Json): Reciter {
  return {
    id: str(o.id),
    name: str(o.name),
    englishName: str(o.englishName),
    country: str(o.country),
    rewaya: str(o.rewaya),
    tilawa: str(o.tilawa),
    imgUrl: normalizeUrl(str(o.imgUrl)),
    surahs: arr(o.available_suarhs).map((n) => num(n)).filter((n) => n > 0),
    fullSurah: Boolean(o.fullSurah),
  }
}

function parseReaders(root: unknown): Reciter[] {
  const readers = arr(obj(root).readers)
  return readers.map((r) => reciterOf(obj(r))).filter((r) => r.id && r.name)
}

export async function readers(force = false): Promise<Reciter[]> {
  const root = JSON.parse(await getCached('/reader', force))
  noteUpdate('/reader', root)
  return parseReaders(root)
}

/** Bundled snapshot so the carousels paint before (or without) the network. */
export async function readersLocal(): Promise<Reciter[]> {
  return parseReaders(await assetJson('readers_snapshot.json'))
}

export async function searchReaders(query: string): Promise<Reciter[]> {
  const root = JSON.parse(await get('/reader/search/' + enc(query)))
  return arr(root).map((r) => reciterOf(obj(r)))
}

function parseSheikhs(root: unknown): Sheikh[] {
  return arr(obj(root).names)
    .map((s) => {
      const o = obj(s)
      return {
        id: num(o.id),
        shikhId: str(o.shikhId),
        name: str(o.name),
        imgUrl: normalizeUrl(str(o.imgUrl)),
      }
    })
    .filter((s) => s.name)
}

export async function sheikhs(force = false): Promise<Sheikh[]> {
  const root = JSON.parse(await getCached('/khtab/names', force))
  noteUpdate('/khtab/names', root)
  return parseSheikhs(root)
}

export async function sheikhsLocal(): Promise<Sheikh[]> {
  return parseSheikhs(await assetJson('sheikhs_snapshot.json'))
}

function parseRadios(root: unknown): RadioStation[] {
  const out: RadioStation[] = []
  for (const r of arr(obj(root).radios)) {
    const o = obj(r)
    const url = normalizeUrl(str(o.url))
    if (!url) continue
    out.push({ title: str(o.title), country: str(o.country), url })
  }
  return out
}

export async function radios(force = false): Promise<RadioStation[]> {
  const root = JSON.parse(await getCached('/radio', force))
  noteUpdate('/radio', root)
  return parseRadios(root)
}

export async function radiosLocal(): Promise<RadioStation[]> {
  return parseRadios(await assetJson('radios_snapshot.json'))
}

const SECTION_META = new Set([
  'id', 'MunshidsId', 'imgUrl', 'last_update_date', 'update_number',
  'group_last_update_date', 'group_update_number', 'title', 'url', 'name',
])

/**
 * The speaker→tracks sections (azkar, azan, anasheed, stories, doaa, ebtihalet)
 * share one shape, so one parser reaches all of them.
 */
export async function section(path: string, label: string): Promise<AudioItem[]> {
  let root: unknown
  try {
    root = JSON.parse(await getCached(path))
  } catch {
    return []
  }
  const o = obj(root)
  const groups = arr(o.speakers).length ? arr(o.speakers) : arr(o.ebtihalet).length ? arr(o.ebtihalet) : arr(o.tracks)
  const out: AudioItem[] = []
  for (const g of groups) {
    const group = obj(g)
    const name = str(group.title) || str(group.name)
    const tracks = arr(group.tracks)
    if (tracks.length) {
      for (const t of tracks) {
        const track = obj(t)
        const url = normalizeUrl(str(track.url))
        if (!url) continue
        out.push({ title: str(track.title), subtitle: label + ' · ' + name, url })
      }
      continue
    }
    for (const key of Object.keys(group)) {
      if (SECTION_META.has(key)) continue
      const list = arr(group[key])
      for (const t of list) {
        const track = obj(t)
        const url = normalizeUrl(str(track.url))
        if (!url) continue
        out.push({ title: str(track.title), subtitle: label + ' · ' + key.replace(/_/g, ' '), url })
      }
    }
  }
  return out
}

/** The speaker-first view of an audio section: photo, name and that speaker's tracks. */
export async function speakers(path: string): Promise<Speaker[]> {
  let root: unknown
  try {
    root = JSON.parse(await getCached(path))
  } catch {
    return []
  }
  const o = obj(root)
  const groups = arr(o.speakers).length
    ? arr(o.speakers)
    : arr(o.ebtihalet).length
      ? arr(o.ebtihalet)
      : arr(o.anasheed)
  const out: Speaker[] = []
  for (const g of groups) {
    const group = obj(g)
    const tracks: AudioItem[] = []
    let name = str(group.title) || str(group.name)
    for (const t of arr(group.tracks)) {
      const track = obj(t)
      const url = normalizeUrl(str(track.url))
      if (url) tracks.push({ title: str(track.title), subtitle: '', url })
    }
    for (const key of Object.keys(group)) {
      if (SECTION_META.has(key)) continue
      const list = arr(group[key])
      if (!name) name = key.replace(/_/g, ' ')
      for (const t of list) {
        const track = obj(t)
        const url = normalizeUrl(str(track.url))
        if (url) tracks.push({ title: str(track.title), subtitle: '', url })
      }
    }
    if (!name || !tracks.length) continue
    out.push({ name, imgUrl: normalizeUrl(str(group.imgUrl)), tracks })
  }
  return out
}

/** The short key of a reader id: the part before the rewaya and the tilawa. */
export function audioKey(reciterId: string): string {
  return reciterId.split('/')[0]
}

/**
 * The path of one reader's surah recording.
 *
 * A reader id carries three segments — `Abdulbasitabdulsamad/hafs-an-asim/murattal`,
 * `Mahmoudalhosary/warsh-an-nafi/murattal` — the key, the rewaya and the tilawa. The
 * /Qari route takes the whole id and resolves it to that exact recording. Sending the
 * short key alone makes the server fall back to that reader's default recording, which
 * is a different rewaya or tilawa: a مرتّل request played مجوّد, a ورش request played
 * حفص. Every surah URL is built here, so this is the one place that has to be right.
 */
export function audioPath(reciterId: string, surahNumber: number): string {
  const id = reciterId.trim().replace(/^\/+|\/+$/g, '')
  return `/Qari/${id}/${surahNumber}`
}

/** The old short-key route: the same reader's default recording, used only as a fallback. */
export function legacyAudioPath(reciterId: string, surahNumber: number): string {
  return `/audio/${audioKey(reciterId)}/${surahNumber}`
}

/** An absolute URL for a track: the API path becomes an absolute URL on the active origin. */
export function absoluteUrl(url: string): string {
  return url.startsWith('http') ? url : origin() + url
}

export function youtubeId(watchUrl: string): string {
  const trimmed = watchUrl.trim()
  if (trimmed.includes('youtu.be/')) return trimmed.split('youtu.be/')[1].split('?')[0].split('&')[0]
  if (trimmed.includes('watch?v=')) return trimmed.split('watch?v=')[1].split('&')[0]
  return ''
}

export function thumbFor(watchUrl: string): string {
  const id = youtubeId(watchUrl)
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ''
}

function parseChannels(text: unknown): Channel[] {
  const root = obj(text)
  const list = arr(root.channels).length ? arr(root.channels) : arr(root.sheikhs)
  const out: Channel[] = []
  for (const c of list) {
    const o = obj(c)
    const id = num(o.id, -1)
    if (id <= 0) continue
    out.push({ id, name: str(o.name) || str(o.shikhId), cover: normalizeUrl(str(o.imgUrl)) })
  }
  return out
}

function parseCards(text: unknown): VideoCard[] {
  const root = obj(text)
  const sheikh = Object.keys(obj(root.sheikh)).length ? obj(root.sheikh) : root
  const out: VideoCard[] = []
  for (const key of Object.keys(sheikh)) {
    const channelName = key.replace(/_/g, ' ')
    const series = arr(sheikh[key])
    for (const s of series) {
      const so = obj(s)
      const tag = str(so.tag)
      for (const k of Object.keys(so)) {
        if (k === 'id' || k === 'tag' || k === 'url' || k === 'last_update_date' || k === 'update_number') continue
        for (const v of arr(so[k])) {
          const vo = obj(v)
          const url = str(vo.url)
          if (!url) continue
          out.push({ title: str(vo.title), url, thumb: thumbFor(url), channel: channelName, tag })
        }
      }
    }
  }
  return out
}

const channelCache = new Map<string, Channel[]>()
const cardCache = new Map<number, VideoCard[]>()

export async function channels(): Promise<Channel[]> {
  const cached = channelCache.get('all')
  if (cached) return cached
  let text: unknown = null
  try {
    text = JSON.parse(await get('/reels'))
  } catch {
    text = await assetJson('channels.json')
  }
  const out = parseChannels(text)
  if (!out.length) return []
  channelCache.set('all', out)
  return out
}

export async function channelsLocal(): Promise<Channel[]> {
  return parseChannels(await assetJson('channels.json'))
}

export async function cards(channelId: number): Promise<VideoCard[]> {
  const cached = cardCache.get(channelId)
  if (cached) return cached
  let text: unknown = null
  try {
    text = JSON.parse(await get('/videos/' + channelId))
  } catch {
    text = await assetJson('videos_1.json')
  }
  const out = parseCards(text)
  cardCache.set(channelId, out)
  return out
}

export async function cardsLocal(): Promise<VideoCard[]> {
  return parseCards(await assetJson('videos_1.json'))
}

/** The API's clips that ship as direct MP4 files, so they play inside the app. */
export async function reels(): Promise<{ title: string; url: string }[]> {
  const root = await assetJson('reels.json')
  const out: { title: string; url: string }[] = []
  for (const g of arr(root)) {
    const group = obj(g)
    for (const key of Object.keys(group)) {
      for (const v of arr(group[key])) {
        const o = obj(v)
        const url = str(o.url)
        if (url.startsWith('http')) out.push({ title: str(o.title), url })
      }
    }
  }
  return out
}
