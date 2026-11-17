/**
 * Draft fix for PasswordField.
 * Copied from src/components/password-field.tsx:5. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import { useId, useState } from "react"

type Props = { label: string; value: string; onChange: (value: string) => void }

export function PasswordField({ label, value, onChange }: Props) {
  const id = useId()
  const [shown, setShown] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="current-password"
          className="h-11 w-full rounded-md bg-muted px-3 pr-10 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button aria-label="Show password"
          type="button"
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
          className="absolute right-3 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded-sm bg-card text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8Z" />
            <circle cx="8" cy="8" r="2" />
          </svg>
        </button>
      </div>
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { PasswordField }
