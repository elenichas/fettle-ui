import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 aria-pressed:bg-primary/10 aria-pressed:text-primary aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary aria-[current=step]:bg-primary/10 aria-[current=step]:text-primary data-[state=open]:bg-accent",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-on-status hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40",
        outline:
          "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost:
          "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline",
        /* Fettle UI */
        /** a secondary action or an icon: muted until pointed at */
        quiet: "text-muted-foreground hover:bg-accent hover:text-foreground",
        /** a link that does not compete with the text around it */
        "link-quiet": "text-muted-foreground underline underline-offset-2 hover:text-foreground",
        /** undo, remove: muted, red when pointed at */
        "danger-ghost": "text-muted-foreground hover:bg-danger/10 hover:text-danger",
        /** something to look at (an export that is out of date) */
        attention: "border border-warning/40 bg-card hover:bg-warning/10",
        /** a value field in the Edit tab, like a design tool's */
        field: "rounded-xs border border-transparent bg-muted/70 font-normal hover:border-border aria-expanded:border-selection",
        /** done (approved) */
        success: "bg-success text-on-status hover:bg-success/90",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        /* Fettle UI: the floating toolbar, as tall as sm with less padding */
        toolbar: "h-8 gap-1.5 rounded-md px-2",
        /* Fettle UI's dense chrome: panels and rows */
        compact: "h-7 gap-1.5 rounded-md px-2.5 text-ui has-[>svg]:px-2",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-compact": "size-7",
        /* a button that reads as a word in a sentence or a line (variant link) */
        inline: "h-auto gap-1 p-0 has-[>svg]:px-0",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  tooltip,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** Fettle UI: a tooltip for the button (an icon button's name, a longer hint) instead of the native title. */
    tooltip?: React.ReactNode
  }) {
  const Comp = asChild ? Slot.Root : "button"
  if (tooltip)
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button className={className} variant={variant} size={size} asChild={asChild} {...props} />
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{tooltip}</TooltipContent>
      </Tooltip>
    )

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
