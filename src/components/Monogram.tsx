import { useState } from 'react'
import { avatarColor, initial } from '../lib/arabic'

/** The letter avatar the app draws when a photo is missing: same colour, same circle. */
export function Monogram({ name, size = 72, className = '' }: { name: string; size?: number; className?: string }) {
  const label = initial(name || 'رتّل')
  return (
    <span
      className={className}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: size,
        height: size,
        borderRadius: '50%',
        background: avatarColor(name || 'رتّل'),
        color: '#fff',
        fontSize: Math.round(size / 3),
        fontWeight: 500,
        flex: 'none',
      }}
    >
      {label}
    </span>
  )
}

export function Photo({
  src,
  name,
  size = 72,
  className = '',
  layoutId,
}: {
  src?: string
  name: string
  size?: number
  className?: string
  layoutId?: string
}) {
  // The monogram is drawn underneath until the photo is actually decoded, and stays if
  // it fails: an empty or broken frame while a 2 MB API image loads is what he saw.
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!src || failed) return <Monogram name={name} size={size} className={className} />
  return (
    <span
      className={className}
      style={{
        position: 'relative',
        display: 'inline-grid',
        placeItems: 'center',
        width: size,
        height: size,
        borderRadius: '50%',
        overflow: 'hidden',
        flex: 'none',
      }}
    >
      {!loaded ? <Monogram name={name} size={size} /> : null}
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        data-layout={layoutId}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          opacity: loaded ? 1 : 0,
          transition: 'opacity 120ms ease',
        }}
      />
    </span>
  )
}
