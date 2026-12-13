import type { ReactElement } from 'react'

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round'
} as const

function Svg({ size = 20, children }: { size?: number; children: React.ReactNode }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      {children}
    </svg>
  )
}

export const Icon = {
  Sliders: (p: { size?: number }) => (
    <Svg {...p}>
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
    </Svg>
  ),
  Hand: (p: { size?: number }) => (
    <Svg {...p}>
      <path d="M18 11V6a2 2 0 0 0-4 0v5" />
      <path d="M14 10V4a2 2 0 0 0-4 0v6" />
      <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15" />
    </Svg>
  ),
  Head: (p: { size?: number }) => (
    <Svg {...p}>
      <circle cx="12" cy="9" r="5" />
      <path d="M5 21c1-4 3.8-6 7-6s6 2 7 6" />
    </Svg>
  ),
  Grid: (p: { size?: number }) => (
    <Svg {...p}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
    </Svg>
  ),
  Mic: (p: { size?: number }) => (
    <Svg {...p}>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
      <path d="M12 18v4" />
    </Svg>
  ),
  Keyboard: (p: { size?: number }) => (
    <Svg {...p}>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" />
    </Svg>
  ),
  Face: (p: { size?: number }) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9.5" />
      <circle cx="12" cy="15.5" r="2" />
      <path d="M8.5 9.5h.01M15.5 9.5h.01" />
    </Svg>
  ),
  Chat: (p: { size?: number }) => (
    <Svg {...p}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </Svg>
  ),
  Shield: (p: { size?: number }) => (
    <Svg {...p}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </Svg>
  ),
  ShieldCheck: (p: { size?: number }) => (
    <Svg {...p}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </Svg>
  ),
  Gear: (p: { size?: number }) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" />
    </Svg>
  ),
  Camera: (p: { size?: number }) => (
    <Svg {...p}>
      <path d="M15 10l5-3v10l-5-3" />
      <rect x="3" y="6" width="12" height="12" rx="2" />
    </Svg>
  ),
  Power: (p: { size?: number }) => (
    <Svg {...p}>
      <path d="M12 3v9" />
      <path d="M6.3 7.3a8 8 0 1 0 11.4 0" />
    </Svg>
  ),
  Search: (p: { size?: number }) => (
    <Svg {...p}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m20 20-4.8-4.8" />
    </Svg>
  ),
  About: (p: { size?: number }) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v5.5M12 7.6v.01" />
    </Svg>
  ),
  Help: (p: { size?: number }) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.2 9.2a2.9 2.9 0 0 1 5.6 1c0 1.9-2.8 2.5-2.8 4.3M12 17.6v.01" />
    </Svg>
  ),
  Mouse: (p: { size?: number }) => (
    <Svg {...p}>
      <rect x="6" y="3" width="12" height="18" rx="6" />
      <path d="M12 7v3.5" />
    </Svg>
  ),
  CameraView: (p: { size?: number }) => (
    <Svg {...p}>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2" />
      <rect x="12.5" y="12" width="6.5" height="5" rx="1" />
    </Svg>
  ),
  /** A check in a filled circle: a task is done or a permission is allowed. */
  Done: () => (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="9" fill="var(--success)" />
      <path d="M5.2 9.3l2.5 2.5 5-5.2" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  /** An empty circle: a task not done yet. */
  Todo: () => (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="8.25" fill="none" stroke="var(--strong-stroke)" strokeWidth="1.5" />
    </svg>
  ),
  Chevron: () => (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  ),
  Info: () => (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="8" fill="var(--accent)" />
      <path d="M8 7v4.5" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="4.6" r="0.9" fill="#fff" />
    </svg>
  ),
  Warning: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" fill="#F7B500" />
      <path d="M12 9v4.5" stroke="#1B1B1B" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="16.8" r="1.1" fill="#1B1B1B" />
    </svg>
  ),
  Error: () => (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="8" fill="var(--danger)" />
      <path d="M5.5 5.5l5 5M10.5 5.5l-5 5" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}
