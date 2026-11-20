/**
 * Draft fix for NavBar.
 * Copied from src/components/nav-bar.tsx:3. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import { Link } from "react-router"

export function NavBar() {
  return (
    <nav className="flex items-center justify-between">
      <Link to="/" className="text-base font-semibold text-foreground">Staylo</Link>
      <div className="flex gap-4 text-sm">
        <Link to="/" className="text-muted-foreground hover:text-foreground inline-flex min-h-11 min-w-11 items-center">Explore</Link>
        <Link to="/booking" className="text-muted-foreground hover:text-foreground inline-flex min-h-11 min-w-11 items-center">Book</Link>
        <Link to="/profile" className="text-muted-foreground hover:text-foreground inline-flex min-h-11 min-w-11 items-center">Profile</Link>
      </div>
    </nav>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { NavBar }
