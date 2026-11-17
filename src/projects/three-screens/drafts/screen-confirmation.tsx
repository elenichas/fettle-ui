/**
 * Draft fix for /confirmation.
 * Copied from src/screens/confirmation.tsx:8. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import { Link, useNavigate } from "react-router"
import { Button } from "@repo/three-screens/src/components/button"
import { Card } from "@repo/three-screens/src/components/card"
import { Notice } from "@repo/three-screens/src/components/notice"
import { PageHeader } from "@repo/three-screens/src/components/page-header"
import { StepIndicator } from "@repo/three-screens/src/components/step-indicator"

export function Confirmation() {
  const navigate = useNavigate()
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-6 p-4">
      <StepIndicator current={3} />
      <Card className="flex flex-col gap-6">
        <PageHeader title="Thank you" subtitle="Your details were sent." />
        <Card className="">
          <p className="text-sm text-muted-foreground">Reference</p>
          <p className="mt-1 text-lg font-medium text-foreground">TS-204-881</p>
          <p className="mt-1 text-xs text-muted-foreground">Keep this number for your records.</p>
        </Card>
        <Notice title="What happens next">We will email you a confirmation within one working day.</Notice>
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/details"
            className="inline-flex h-11 items-center rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancel
          </Link>
          <div className="flex items-center gap-3">
            <Button variant="secondary">Resend email</Button>
            <button
              type="button"
              onClick={() => navigate("/")}
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Confirm
            </button>
          </div>
        </div>
      </Card>
    </main>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { Confirmation }
