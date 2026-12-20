export type RobotState = 'idle' | 'listening' | 'thinking' | 'happy' | 'notfound'

/**
 * عبدالله, the app's assistant: the same native-drawn robot, rebuilt in SVG so it
 * scales cleanly and reacts to the search flow (idle, listening, thinking, happy,
 * nothing found).
 */
export function Robot({
  state = 'idle',
  size = 34,
  className = '',
}: {
  state?: RobotState
  size?: number
  className?: string
}) {
  const listening = state === 'listening'
  const thinking = state === 'thinking'
  const happy = state === 'happy'
  const notFound = state === 'notfound'

  return (
    <span className={`robot robot--${state} ${className}`.trim()} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" role="img" aria-label="عبدالله">
        {listening && (
          <>
            <circle className="robot__ring" cx="50" cy="54" r="33" fill="none" stroke="var(--primary)" strokeWidth="2" />
            <circle className="robot__ring robot__ring--2" cx="50" cy="54" r="33" fill="none" stroke="var(--primary)" strokeWidth="2" />
          </>
        )}

        {thinking && (
          <>
            <g className="robot__dot">
              <circle cx="50" cy="49" r="2.4" fill="var(--gold)" />
            </g>
            <g className="robot__dot robot__dot--2">
              <circle cx="50" cy="49" r="2.4" fill="var(--gold)" />
            </g>
            <g className="robot__dot robot__dot--3">
              <circle cx="50" cy="49" r="2.4" fill="var(--gold)" />
            </g>
          </>
        )}

        <g className="robot__body">
          <line x1="50" y1="26" x2="50" y2="15" stroke="var(--primary-dark)" strokeWidth="2" strokeLinecap="round" />
          <circle className="robot__bulb" cx="50" cy="14" r="3.6" fill="var(--gold)" />
          <rect x="21" y="25" width="58" height="58" rx="24" fill="var(--primary)" />
          <rect x="28.5" y="39" width="43" height="33" rx="15.5" fill="var(--bg)" />
          <circle cx="34.9" cy="62.7" r="2" fill="var(--stroke)" />
          <circle cx="65.1" cy="62.7" r="2" fill="var(--stroke)" />

          <g className="robot__eye">
            <ellipse cx="40.1" cy="50.5" rx="4.2" ry="4.2" fill="#EAF7F1" />
            <ellipse cx="59.9" cy="50.5" rx="4.2" ry="4.2" fill="#EAF7F1" />
            <circle cx="40.1" cy="50.5" r="1.76" fill="#0B1210" />
            <circle cx="59.9" cy="50.5" r="1.76" fill="#0B1210" />
          </g>

          {listening && (
            <g fill="#EAF7F1">
              <rect className="robot__bar" x="42.4" y="60.5" width="3.2" height="7" rx="1.6" />
              <rect className="robot__bar robot__bar--2" x="47" y="59" width="3.2" height="10" rx="1.6" />
              <rect className="robot__bar robot__bar--3" x="51.6" y="60.5" width="3.2" height="7" rx="1.6" />
              <rect className="robot__bar robot__bar--4" x="56.2" y="59" width="3.2" height="10" rx="1.6" />
            </g>
          )}

          {thinking && <circle cx="50" cy="63.9" r="1.6" fill="#EAF7F1" />}

          {happy && (
            <path d="M42.5 60.8a7.5 7.5 0 0 0 15 0Z" fill="var(--gold)" />
          )}

          {notFound && <rect x="44.2" y="62.7" width="11.6" height="2.4" rx="1.2" fill="#EAF7F1" />}

          {!listening && !thinking && !happy && !notFound && (
            <path d="M43.6 61.6a6.4 6.4 0 0 0 12.8 0" fill="none" stroke="#EAF7F1" strokeWidth="2.2" strokeLinecap="round" />
          )}
        </g>

        {happy && (
          <g fill="var(--gold)">
            <circle className="robot__spark" cx="82" cy="38" r="2.2" />
            <circle className="robot__spark" cx="18" cy="42" r="1.8" style={{ animationDelay: '0.4s' }} />
            <circle className="robot__spark" cx="74" cy="78" r="1.6" style={{ animationDelay: '0.8s' }} />
          </g>
        )}
      </svg>
    </span>
  )
}
