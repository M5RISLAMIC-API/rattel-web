const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩']

/** Latin digits to Arabic-Indic, the way every number in the app is written. */
export function arabic(n: number | string): string {
  return String(n).replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)])
}

function pad(v: number): string {
  return v < 10 ? '٠' + arabic(v) : arabic(v)
}

/** mm:ss, or h:mm:ss past an hour — Arabic digits. */
export function clock(ms: number): string {
  if (!ms || ms <= 0) return '٠:٠٠'
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0 ? arabic(h) + ':' + pad(m) + ':' + pad(s) : arabic(m) + ':' + pad(s)
}

/** The small timestamp under a bubble: ١٢:٠٥ on a 12-hour clock. */
export function stamp(date = new Date()): string {
  const hour = date.getHours()
  const minute = date.getMinutes()
  const twelve = hour % 12 === 0 ? 12 : hour % 12
  return arabic(twelve) + ':' + (minute < 10 ? '٠' : '') + arabic(minute)
}

const PALETTE = ['#1F6B4F', '#2A5A73', '#5A4A7A', '#6B5335', '#1F5A5A', '#6B3F4A']

export function hashCode(value: string): number {
  let h = 0
  for (let i = 0; i < value.length; i++) h = (Math.imul(31, h) + value.charCodeAt(i)) | 0
  return h
}

/** Deterministic soft colour for letter avatars. */
export function avatarColor(seed: string): string {
  return PALETTE[Math.abs(hashCode(seed)) % PALETTE.length]
}

export function initial(name: string): string {
  const trimmed = (name || '').trim()
  return trimmed.length ? trimmed.slice(0, 1) : '؟'
}
