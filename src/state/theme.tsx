import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { read, write } from '../lib/storage'

export type ThemeMode = 'system' | 'ink' | 'paper'
type ThemeState = { mode: ThemeMode; resolved: 'ink' | 'paper'; setMode: (mode: ThemeMode) => void }

const ThemeContext = createContext<ThemeState | null>(null)

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

function resolve(mode: ThemeMode): 'ink' | 'paper' {
  if (mode === 'ink') return 'ink'
  if (mode === 'paper') return 'paper'
  return systemPrefersDark() ? 'ink' : 'paper'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => (read('rattel:theme') as ThemeMode) || 'ink')
  const [resolved, setResolved] = useState<'ink' | 'paper'>(() => resolve(mode))

  useEffect(() => {
    const next = resolve(mode)
    setResolved(next)
    document.documentElement.dataset.theme = next
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', next === 'ink' ? '#0B0B0F' : '#F6F2EA')
  }, [mode])

  useEffect(() => {
    if (mode !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      const next = resolve('system')
      setResolved(next)
      document.documentElement.dataset.theme = next
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [mode])

  const setMode = useCallback((next: ThemeMode) => {
    write('rattel:theme', next)
    setModeState(next)
  }, [])

  const value = useMemo(() => ({ mode, resolved, setMode }), [mode, resolved, setMode])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme outside provider')
  return ctx
}
