/**
 * One owner for sound. Audio and video never play at the same time: whichever
 * starts takes focus, and the other releases it.
 */
type Pauser = () => void

let videoPauser: Pauser | null = null

export function registerVideoPauser(pauser: Pauser | null): void {
  videoPauser = pauser
}

export function requestAudioFocus(): void {
  if (videoPauser) videoPauser()
}
