/** Fettle UI's mark: an F cut from a tile, in the brand magenta. The same drawing as public/favicon.svg. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <rect x="9" y="7.5" width="4.5" height="17" rx="2.25" className="fill-primary-foreground" />
      <rect x="9" y="7.5" width="14" height="4.5" rx="2.25" className="fill-primary-foreground" />
      <rect x="9" y="14.25" width="10" height="4" rx="2" className="fill-primary-foreground" />
    </svg>
  )
}

export const APP_NAME = "Fettle UI"
