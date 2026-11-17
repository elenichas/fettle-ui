import * as React from "react"
import { cn } from "@/lib/utils"

function Textarea({ className, variant = "default", ...props }: React.ComponentProps<"textarea"> & {
  /** Fettle UI: flat has no border, ring or padding of its own (a field inside a row) */
  variant?: "default" | "flat"
}) {
  return (
    <textarea
      data-slot="textarea"
      data-variant={variant}
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40",
        "data-[variant=flat]:h-auto data-[variant=flat]:border-0 data-[variant=flat]:p-0 data-[variant=flat]:shadow-none data-[variant=flat]:focus-visible:ring-0 dark:data-[variant=flat]:bg-transparent",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
