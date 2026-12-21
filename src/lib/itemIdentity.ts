import { ORIGINS } from './api'

/**
 * What a piece of audio *is*, apart from where it is fetched from.
 *
 * A card holds the API path it was built from («/audio/x/18») while the player may
 * hold the absolute URL it resolved («https://origin/audio/x/18»), and a section item
 * can arrive absolute on whichever origin answered that day. Comparing the raw strings
 * makes a card decide it is not the thing playing, and then it paints ٠:٠٠ for the
 * whole track instead of following the position. Every "is this mine" check goes
 * through here. Port of CardAudio.pathOf()/sameSource().
 */
export function itemKey(url: string): string {
  if (!url) return ''
  for (const origin of ORIGINS) {
    if (url.startsWith(origin)) return url.slice(origin.length)
  }
  if (url.startsWith('http')) {
    const rest = url.slice(url.indexOf('://') + 3)
    const slash = rest.indexOf('/')
    return slash < 0 ? '/' : rest.slice(slash)
  }
  return url
}

/** Two references to the same recording, whatever origin each one carries. */
export function sameItem(a: string, b: string): boolean {
  return Boolean(a) && Boolean(b) && itemKey(a) === itemKey(b)
}
