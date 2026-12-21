import { useCallback, useRef, useState } from 'react'

/**
 * A progress bar that fills from the right, the way Arabic reads, and can be
 * dragged. The app draws its own RtlProgress for exactly this reason.
 */
export function Seek({
  position,
  duration,
  onSeek,
  className = '',
  large = false,
}: {
  position: number
  duration: number
  onSeek: (ms: number) => void
  className?: string
  large?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const [draft, setDraft] = useState(0)

  const fraction = duration > 0 ? Math.min(1, Math.max(0, (dragging ? draft : position) / duration)) : 0
  const percent = fraction * 100

  const seekFromEvent = useCallback(
    (clientX: number) => {
      const el = ref.current
      if (!el || duration <= 0) return
      const rect = el.getBoundingClientRect()
      const fromRight = rect.right - clientX
      const ratio = Math.min(1, Math.max(0, fromRight / rect.width))
      setDraft(ratio * duration)
      return ratio * duration
    },
    [duration],
  )

  return (
    <div
      ref={ref}
      className={`seek ${dragging ? 'is-active' : ''} ${className}`.trim()}
      style={large ? { height: 6 } : undefined}
      role="slider"
      tabIndex={0}
      aria-label="موضع التشغيل"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration / 1000)}
      aria-valuenow={Math.round(position / 1000)}
      onPointerDown={(e) => {
        if (duration <= 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragging(true)
        seekFromEvent(e.clientX)
      }}
      onPointerMove={(e) => {
        if (dragging) seekFromEvent(e.clientX)
      }}
      onPointerUp={(e) => {
        if (!dragging) return
        const value = seekFromEvent(e.clientX)
        setDragging(false)
        if (typeof value === 'number') onSeek(value)
      }}
      onPointerCancel={() => setDragging(false)}
      onKeyDown={(e) => {
        if (duration <= 0) return
        if (e.key === 'ArrowLeft') onSeek(Math.min(duration, position + 5000))
        if (e.key === 'ArrowRight') onSeek(Math.max(0, position - 5000))
      }}
    >
      <span className="seek__fill" style={{ width: `${percent}%` }} />
      {duration > 0 && <span className="seek__knob" style={{ insetInlineStart: `${percent}%` }} />}
    </div>
  )
}
