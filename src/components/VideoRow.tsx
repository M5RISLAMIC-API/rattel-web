import { IconPlay } from './Icons'

/**
 * One clip as a row: a small thumbnail, the title, and where it came from. The video
 * tab and a channel page both use it, so a clip looks the same wherever it is listed
 * and the section reads as an ordered list rather than a wall of pictures.
 */
export function VideoRow({
  title,
  thumb,
  meta,
  onOpen,
}: {
  title: string
  thumb?: string
  meta?: string
  onOpen: () => void
}) {
  return (
    <button type="button" className="vrow" onClick={onOpen}>
      <span className="vrow__thumb">
        {thumb ? <img src={thumb} alt="" loading="lazy" /> : null}
        <span className="vrow__badge">
          <IconPlay size={10} />
        </span>
      </span>
      <span className="vrow__text grow">
        <span className="vrow__title">{title}</span>
        {meta ? <span className="vrow__meta">{meta}</span> : null}
      </span>
    </button>
  )
}
