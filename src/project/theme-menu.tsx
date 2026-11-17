/** Light, dark, or as the system is: the chrome's appearance (src/lib/theme.ts). Previews keep the project's theme. */
import { Monitor, Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useTheme, type ThemeChoice } from "@/lib/theme"

const CHOICES: Array<{ id: ThemeChoice; label: string; icon: typeof Sun }> = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "As the system", icon: Monitor },
]

export function ThemeMenu() {
  const { choice, dark, setChoice } = useTheme()
  const Icon = choice === "system" ? Monitor : dark ? Moon : Sun
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-compact" tooltip="Appearance" aria-label="Appearance" className="text-muted-foreground data-[state=open]:bg-accent">
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">Appearance of the canvas</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={choice} onValueChange={(v) => setChoice(v as ThemeChoice)}>
          {CHOICES.map((c) => (
            <DropdownMenuRadioItem key={c.id} value={c.id}>
              <c.icon /> {c.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
