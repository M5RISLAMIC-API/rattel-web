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
  if (!src) return <Monogram name={name} size={size} className={className} />
  return (
    <img
      src={src}
      alt={name}
      width={size}
      height={size}
      className={className}
      loading="lazy"
      decoding="async"
      data-layout={layoutId}
      style={{ objectFit: 'cover' }}
      onError={(e) => {
        const el = e.currentTarget
        el.style.visibility = 'hidden'
      }}
    />
  )
}
