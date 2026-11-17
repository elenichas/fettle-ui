import * as React from "react"
import { cn } from "@/lib/utils"

function Input({ className, type, variant = "default", ...props }: React.ComponentProps<"input"> & {
  /** Fettle UI: flat has no border, ring or padding of its own (a field inside a row) */
  variant?: "default" | "flat"
}) {
  return (
    <input
      type={type}
      data-slot="input"
      data-variant={variant}
      className={cn(
        "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        "data-[variant=flat]:h-auto data-[variant=flat]:border-0 data-[variant=flat]:p-0 data-[variant=flat]:shadow-none data-[variant=flat]:focus-visible:ring-0 dark:data-[variant=flat]:bg-transparent",
        className
      )}
      {...props}
    />
  )
}

export { Input }
