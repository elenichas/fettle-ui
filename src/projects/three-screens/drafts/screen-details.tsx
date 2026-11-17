/**
 * Draft fix for /details.
 * Copied from src/screens/details.tsx:10. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router"
import { Button } from "@repo/three-screens/src/components/button"
import { Notice } from "@repo/three-screens/src/components/notice"
import { Panel } from "@repo/three-screens/src/components/panel"
import { PageHeader } from "@repo/three-screens/src/components/page-header"
import { StepIndicator } from "@repo/three-screens/src/components/step-indicator"
import { TextField } from "@repo/three-screens/src/components/text-field"

export function Details() {
  const navigate = useNavigate()
  const [name, setName] = useState("")
  const [company, setCompany] = useState("")
  const [phone, setPhone] = useState("")
  const empty = !name && !company && !phone

  function submit(e: FormEvent) {
    e.preventDefault()
    navigate("/confirmation")
  }

  function clear() {
    setName("")
    setCompany("")
    setPhone("")
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-6 p-4">
      <StepIndicator current={2} />
      <Panel>
        <form onSubmit={submit} className="flex flex-col gap-6">
          <PageHeader title="Your details" subtitle="Tell us who the booking is for." />
          <TextField label="Full name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
          <TextField label="Company" autoComplete="organization" value={company} onChange={(e) => setCompany(e.target.value)} />
          <TextField label="Phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Notice title="How we use this">Your details are only used to confirm this booking.</Notice>
          <div className="flex items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex h-11 items-center rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Cancel
            </Link>
            <div className="flex items-center gap-3">
              <Button variant="secondary" disabled={empty} onClick={clear}>
                Clear
              </Button>
              <button
                type="submit"
                className="inline-flex h-11 items-center justify-center rounded-md bg-muted-foreground px-6 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Submit
              </button>
            </div>
          </div>
        </form>
      </Panel>
    </main>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Details }
