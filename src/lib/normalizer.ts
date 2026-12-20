/**
 * Aggressive normalization for matching, in one match space per script: Arabic
 * (diacritics, alef/ya/ta-marbuta, article and attached prepositions) and Latin
 * (case, accents, transliteration spellings). Port of the app's Normalizer.
 */
const isDiacritic = (c: number) => c >= 0x064b && c <= 0x065f
const isQuranMark = (c: number) => c >= 0x06d6 && c <= 0x06ed
const PREPOSITIONS = ['و', 'ف', 'ب', 'ل', 'ك']

export function hasArabic(input: string): boolean {
  for (const ch of input) {
    const c = ch.codePointAt(0)!
    if (c >= 0x0600 && c <= 0x06ff) return true
  }
  return false
}

/** Letter-level Arabic normalization. */
export function letters(input: string): string {
  let out = ''
  for (const ch of input) {
    const c = ch.codePointAt(0)!
    if (isDiacritic(c) || isQuranMark(c)) continue
    if (c === 0x0670 || c === 0x0640) continue
    switch (ch) {
      case 'أ': case 'إ': case 'آ': case 'ٱ': case 'ٲ': case 'ٳ':
        out += 'ا'
        break
      case 'ى': case 'ئ': case 'ي':
        out += 'ي'
        break
      case 'ؤ': case 'و':
        out += 'و'
        break
      case 'ة': case 'ه':
        out += 'ه'
        break
      case 'پ': out += 'ب'; break
      case 'ڤ': out += 'ف'; break
      case 'چ': out += 'ج'; break
      case 'گ': out += 'ك'; break
      case 'ژ': out += 'ز'; break
      case 'ء': out += ' '; break
      default: out += ch
    }
  }
  return out
}

function collapse(token: string): string {
  if (token.length < 3) return token
  let out = ''
  let run = 1
  for (let i = 0; i < token.length; i++) {
    if (i > 0 && token[i] === token[i - 1]) {
      run++
      if (run >= 3) continue
    } else {
      run = 1
    }
    out += token[i]
  }
  return out
}

/** One Arabic token, with any article and leading prepositions removed. */
export function token(raw: string): string {
  let t = raw.trim()
  let guard = 0
  while (guard++ < 3) {
    let changed = false
    if (t.startsWith('ال') && t.length - 2 >= 2) {
      t = t.slice(2)
      changed = true
    }
    for (const p of PREPOSITIONS) {
      if (t.startsWith(p) && t.length - 1 >= 3) {
        t = t.slice(1)
        changed = true
        break
      }
    }
    if (!changed) break
  }
  return collapse(t)
}

export function phrase(input: string): string {
  return letters(input)
    .split(' ')
    .map((t) => t.trim())
    .filter(Boolean)
    .join(' ')
}

export function tokens(input: string): string[] {
  return phrase(input).split(' ').filter(Boolean).map(token)
}

/** Latin match space with transliteration folded together. */
export function latin(input: string): string {
  let out = ''
  for (const raw of input.toLowerCase()) {
    if ((raw >= 'a' && raw <= 'z') || (raw >= '0' && raw <= '9')) out += raw
    else if ('éèêë'.includes(raw)) out += 'e'
    else if ('áàâä'.includes(raw)) out += 'a'
    else if ('íìîï'.includes(raw)) out += 'i'
    else if ('óòôö'.includes(raw)) out += 'o'
    else if ('úùûü'.includes(raw)) out += 'u'
    else if (raw === 'ñ') out += 'n'
    else if (raw === 'ç') out += 'c'
    else if (raw === 'ş') out += 's'
    else if (raw === 'ğ') out += 'g'
    else if (raw === 'ı') out += 'i'
    else out += ' '
  }
  out = out.split(' ').filter(Boolean).join(' ')
  const pairs: [string, string][] = [
    ['kh', 'k'], ['dh', 'd'], ['sh', 's'], ['ph', 'f'], ['th', 't'],
    ['aa', 'a'], ['ee', 'i'], ['oo', 'u'], ['ou', 'u'], ['ie', 'i'],
  ]
  for (const [from, to] of pairs) out = out.split(from).join(to)
  return out.replace(/(.)\1+/g, '$1')
}

/** The match space for a whole phrase, whichever script it is written in. */
export function matchPhrase(input: string): string {
  return hasArabic(input) ? phrase(input) : latin(input)
}

export function matchTokens(input: string): string[] {
  const space = matchPhrase(input)
  if (!space) return []
  return space.split(' ').filter(Boolean).map((t) => (hasArabic(t) ? token(t) : t))
}
