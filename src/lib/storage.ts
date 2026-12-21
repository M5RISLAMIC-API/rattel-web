/** localStorage with a memory fallback, so a blocked browser never breaks a screen. */
const memory = new Map<string, string>()

function available(): boolean {
  try {
    const probe = '__rattel__'
    window.localStorage.setItem(probe, '1')
    window.localStorage.removeItem(probe)
    return true
  } catch {
    return false
  }
}

const canStore = typeof window !== 'undefined' && available()

export function read(key: string): string | null {
  if (canStore) {
    try {
      return window.localStorage.getItem(key)
    } catch {
      /* fall through */
    }
  }
  return memory.has(key) ? memory.get(key)! : null
}

export function write(key: string, value: string): void {
  if (canStore) {
    try {
      window.localStorage.setItem(key, value)
      return
    } catch {
      /* quota or blocked */
    }
  }
  memory.set(key, value)
}

export function remove(key: string): void {
  if (canStore) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }
  memory.delete(key)
}

export function readJson<T>(key: string, fallback: T): T {
  const raw = read(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    write(key, JSON.stringify(value))
  } catch {
    /* ignore */
  }
}
