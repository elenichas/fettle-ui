import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/**
 * tailwind-merge, taught the theme's own scales (src/index.css). Without this it reads text-ui, text-2xs and text-md
 * as colours, and cn("text-primary", "text-ui") would drop the colour.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["2xs", "ui", "md"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
