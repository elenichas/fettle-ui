/**
 * Draft fix for TextField.
 * Copied from src/components/text-field.tsx:5. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import { useId, type InputHTMLAttributes } from "react"

type Props = InputHTMLAttributes<HTMLInputElement> & { label: string }

export function TextField({ label, className = "", ...props }: Props) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <input
        id={id}
        className={`h-11 rounded-md px-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring bg-muted ${className}`}
        {...props}
      />
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { TextField }
