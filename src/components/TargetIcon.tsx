import type { ThemeId } from '../theme'

interface TargetIconProps {
  theme: ThemeId
  className?: string
  muted?: boolean
}

export function TargetIcon({ theme, className = 'h-10 w-10', muted = false }: TargetIconProps) {
  if (theme === 'arcade') {
    // Retro Neo-Arcade Hexagon + Crown Emblem (Opción 3: Retro tipo Balatro)
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 48 48"
        fill="none"
        className={className}
      >
        {/* Outer neon hexagon frame */}
        <path
          d="M24 4L41 14V34L24 44L7 34V14L24 4Z"
          fill="currentColor"
          fillOpacity={muted ? '0.18' : '0.16'}
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        {/* Inner crown / arcade crest */}
        <path
          d="M14 31L12 19L19.5 24L24 15L28.5 24L36 19L34 31H14Z"
          fill="currentColor"
          fillOpacity={muted ? '0.55' : '0.95'}
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Retro pixel jewels */}
        <rect
          x="22.5"
          y="25.5"
          width="3"
          height="3"
          fill={muted ? 'currentColor' : '#ffffff'}
        />
        <path
          d="M15 34H33"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="square"
        />
      </svg>
    )
  }

  if (theme === 'botanical') {
    // Geometric Compass / Sunburst emblem (Opción 2: Colección)
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 48 48"
        fill="none"
        className={className}
      >
        <circle
          cx="24"
          cy="24"
          r="19"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeOpacity={muted ? '0.45' : '0.35'}
          strokeDasharray="3 3"
        />
        <path
          d="M24 4L28.8 19.2L44 24L28.8 28.8L24 44L19.2 28.8L4 24L19.2 19.2L24 4Z"
          fill="currentColor"
          fillOpacity={muted ? '0.55' : '0.92'}
        />
        <path
          d="M12.5 12.5L21 18.5L18.5 21L12.5 12.5ZM35.5 12.5L29.5 21L27 18.5L35.5 12.5ZM35.5 35.5L27 29.5L29.5 27L35.5 35.5ZM12.5 35.5L18.5 27L21 29.5L12.5 35.5Z"
          fill="currentColor"
          fillOpacity={muted ? '0.35' : '0.55'}
        />
        <circle
          cx="24"
          cy="24"
          r="4.2"
          fill={muted ? 'currentColor' : '#faf6ee'}
          fillOpacity={muted ? '0.4' : '1'}
        />
      </svg>
    )
  }

  // Faceted Geometric Gem / Diamond emblem (Opción 1: Pizarra)
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      fill="none"
      className={className}
    >
      <path
        d="M14 9H34L42 19L24 41L6 19L14 9Z"
        fill="currentColor"
        fillOpacity={muted ? '0.4' : '0.18'}
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M6 19H42"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M14 9L18 19L24 41L30 19L34 9"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M18 19L24 9L30 19H18Z"
        fill="currentColor"
        fillOpacity={muted ? '0.35' : '0.72'}
      />
    </svg>
  )
}
