/**
 * Draft fix for Button.
 * Copied from components/aspra/ui.tsx:45. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Check, Minus, Plus, X } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "dark" | "light" | "outline" | "ghost" | "sulphur"
  size?: "md" | "lg" | "sm"
  block?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", block, className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-[background-color,color,transform,opacity] duration-200 active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100",
        size === "lg" && "h-14 px-7 text-base",
        size === "md" && "h-12 px-5 text-base",
        size === "sm" && "h-11 px-4 text-sm",
        block && "w-full",
        variant === "primary" && "bg-ink text-white hover:bg-obsidian-3",
        variant === "dark" && "bg-obsidian text-white hover:bg-obsidian-2",
        variant === "light" && "bg-white text-ink hover:bg-chalk-2",
        variant === "sulphur" && "bg-sea text-white hover:bg-sea-deep",
        variant === "outline" && "border border-white/80 bg-white/55 text-ink backdrop-blur-md hover:bg-white/85",
        variant === "ghost" && "bg-transparent text-ink hover:bg-ink/5",
        className,
      )}
      {...props}
    />
  )
})

/** Components this draft replaces in the canvas preview. */
export const parts = { Button }
