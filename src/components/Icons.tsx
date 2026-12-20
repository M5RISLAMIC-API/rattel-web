import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function Svg({ size = 20, children, ...rest }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  )
}

export const IconChat = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 11.5a7.5 7.5 0 0 1-10.9 6.7L4 20l1.8-4.6A7.5 7.5 0 1 1 20 11.5Z" />
    <path d="M9 11.5h.01M12 11.5h.01M15 11.5h.01" />
  </Svg>
)

export const IconHome = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1v-8.5Z" />
  </Svg>
)

export const IconBook = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" />
    <path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H19v5H6.5" />
    <path d="M9 8h6" />
  </Svg>
)

export const IconVideo = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="6" width="13" height="12" rx="3" />
    <path d="m16 11 5-3v8l-5-3z" />
  </Svg>
)

export const IconAudio = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 14v-4M8 17V7M12 20V4M16 17V7M20 14v-4" />
  </Svg>
)

export const IconPlay = ({ size = 20, ...rest }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...rest}>
    <path d="M8 5.2c0-.9 1-1.5 1.8-1l9 6.3c.7.5.7 1.5 0 2l-9 6.3c-.8.5-1.8-.1-1.8-1V5.2Z" />
  </svg>
)

export const IconPause = ({ size = 20, ...rest }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...rest}>
    <rect x="6.5" y="4.5" width="4" height="15" rx="1.6" />
    <rect x="13.5" y="4.5" width="4" height="15" rx="1.6" />
  </svg>
)

/* In an RTL bar "next" moves left and "previous" moves right. */
export const IconNext = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 6v12" />
    <path d="M15 6.8v10.4a.8.8 0 0 1-1.3.6L6.6 12.6a.8.8 0 0 1 0-1.2l7.1-5.2a.8.8 0 0 1 1.3.6Z" fill="currentColor" stroke="none" />
  </Svg>
)

export const IconPrev = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6v12" />
    <path d="M9 6.8v10.4a.8.8 0 0 0 1.3.6l7.1-5.2a.8.8 0 0 0 0-1.2L10.3 6.2A.8.8 0 0 0 9 6.8Z" fill="currentColor" stroke="none" />
  </Svg>
)

export const IconClose = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Svg>
)

export const IconSearch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </Svg>
)

export const IconMic = (p: IconProps) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
  </Svg>
)

export const IconSend = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 12 20 4.5 12.5 20l-1.9-6.1L4.5 12Z" fill="currentColor" stroke="none" />
  </Svg>
)

export const IconGear = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v2.2M12 18.8V21M4.2 7.5l1.9 1.1M17.9 15.4l1.9 1.1M4.2 16.5l1.9-1.1M17.9 8.6l1.9-1.1" />
  </Svg>
)

export const IconRefresh = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 12a8 8 0 1 1-2.6-5.9" />
    <path d="M20 4v4.5h-4.5" />
  </Svg>
)

export const IconStar = (p: IconProps) => (
  <Svg {...p}>
    <path d="m12 4 2.2 4.8 5.3.6-4 3.6 1.1 5.2L12 15.7 7.4 18.2l1.1-5.2-4-3.6 5.3-.6L12 4Z" />
  </Svg>
)

export const IconDownload = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 4v11" />
    <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
    <path d="M5 19.5h14" />
  </Svg>
)

export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </Svg>
)

/* Forward (into a page) points left in RTL; back points right. */
export const IconChevronLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14.5 6 8.5 12l6 6" />
  </Svg>
)

export const IconBack = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.5 6l6 6-6 6" />
  </Svg>
)

export const IconSkipBack = ({ size = 20, ...rest }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true" {...rest}>
    <path d="M4.6 9.2A8 8 0 1 1 4 12" />
    <path d="M4 4.5v5h5" />
    <text x="12" y="15.6" textAnchor="middle" fontSize="7.4" fill="currentColor" stroke="none" fontFamily="Tajawal, sans-serif">١٠</text>
  </svg>
)

export const IconSkipForward = ({ size = 20, ...rest }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true" {...rest}>
    <path d="M19.4 9.2A8 8 0 1 0 20 12" />
    <path d="M20 4.5v5h-5" />
    <text x="12" y="15.6" textAnchor="middle" fontSize="7.4" fill="currentColor" stroke="none" fontFamily="Tajawal, sans-serif">١٠</text>
  </svg>
)

export const IconStop = (p: IconProps) => (
  <Svg {...p}>
    <rect x="6.5" y="6.5" width="11" height="11" rx="2" />
  </Svg>
)

export const IconRadio = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 16.5a6.4 6.4 0 0 0 0-9M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 19.4a10.5 10.5 0 0 0 0-14.8" />
  </Svg>
)

export const IconPeople = ({ size = 20, ...rest }: IconProps) => (
  <Svg size={size} {...rest}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.6 19.2c.5-2.9 2.7-4.6 5.4-4.6s4.9 1.7 5.4 4.6" />
    <path d="M16 5.6a3 3 0 0 1 0 5.6" />
    <path d="M17.2 14.8c2 .5 3.3 2 3.7 4.4" />
  </Svg>
)
