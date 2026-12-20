import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

/**
 * A horizontal scroller that starts at the right in RTL. Chrome places the initial
 * scroll position of an RTL overflow container at the wrong end, which clips the
 * first card; this pins it back to the start until the user scrolls on their own.
 */
export function HScroll({ className = '', children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const touched = useRef(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const reset = () => {
      if (!touched.current && el.scrollLeft !== 0) el.scrollLeft = 0
    }

    const onScroll = () => {
      if (Math.abs(el.scrollLeft) > 4) touched.current = true
    }

    reset()
    const frame = requestAnimationFrame(reset)
    const observer = new ResizeObserver(reset)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    el.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      el.removeEventListener('scroll', onScroll)
    }
  }, [])

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
