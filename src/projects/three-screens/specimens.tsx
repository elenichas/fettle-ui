// @ts-nocheck: written by AI from the repo's code, whose types are not visible here (src/projects/repos.d.ts); the canvas checks it by rendering it
/**
 * Sample content for the three-screens canvas: one entry per component id (see manifest.ts), plus "screen-app" for the
 * whole app. Library components come from the canvas's parts so a draft fix can replace them.
 */
import * as React from "react"
import { Route, Routes } from "react-router"
import { Login } from "@repo/three-screens/src/screens/login"
import { Details } from "@repo/three-screens/src/screens/details"
import { Confirmation } from "@repo/three-screens/src/screens/confirmation"
import { useParts } from "./parts"

const wrap: React.CSSProperties = { padding: 20, display: "flex", flexDirection: "column", gap: 24 }
const row: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }
const cell: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 8, width: 320 }
const caption: React.CSSProperties = { fontSize: 12, opacity: 0.6 }
const dark: React.CSSProperties = { background: "#111827", padding: 20, display: "flex", flexDirection: "column", gap: 8, width: 320 }

function Cap({ children, light }: { children: React.ReactNode; light?: boolean }) {
  return (
    <span data-canvas-label style={{ ...caption, color: light ? "#e5e7eb" : undefined }}>
      {children}
    </span>
  )
}

const noop = () => {}

function PageHeaderSpecimen() {
  const P = useParts()
  return (
    <div style={wrap}>
      <div style={row}>
        <div style={cell}>
          <Cap>Title and subtitle</Cap>
          <P.PageHeader title="Sign in" subtitle="Use the email you registered with." />
        </div>
        <div style={cell}>
          <Cap>Title only</Cap>
          <P.PageHeader title="Thank you" />
        </div>
        <div style={cell}>
          <Cap>Longer text</Cap>
          <P.PageHeader title="Your details" subtitle="Tell us who the booking is for, and how we can reach them if anything changes." />
        </div>
      </div>
    </div>
  )
}

function StepIndicatorSpecimen() {
  const P = useParts()
  return (
    <div style={wrap}>
      <div style={row}>
        {([1, 2, 3] as const).map((n) => (
          <div key={n} style={cell}>
            <Cap>Step {n} of 3</Cap>
            <P.StepIndicator current={n} />
          </div>
        ))}
      </div>
    </div>
  )
}

function ButtonSpecimen() {
  const P = useParts()
  return (
    <div style={wrap}>
      <div style={row}>
        <div style={cell}>
          <Cap>Primary</Cap>
          <div><P.Button variant="primary" onClick={noop}>Confirm</P.Button></div>
        </div>
        <div style={cell}>
          <Cap>Secondary</Cap>
          <div><P.Button variant="secondary" onClick={noop}>Resend email</P.Button></div>
        </div>
        <div style={cell}>
          <Cap>Secondary, disabled</Cap>
          <div><P.Button variant="secondary" disabled>Clear</P.Button></div>
        </div>
        <div style={cell}>
          <Cap>Primary, disabled</Cap>
          <div><P.Button variant="primary" disabled>Submit</P.Button></div>
        </div>
      </div>
    </div>
  )
}

function CardSpecimen() {
  const P = useParts()
  return (
    <div style={wrap}>
      <div style={row}>
        <div style={cell}>
          <Cap>Reference card</Cap>
          <P.Card className="border border-muted-foreground">
            <p className="text-sm text-muted-foreground">Reference</p>
            <p className="mt-1 text-lg font-medium text-foreground">TS-204-881</p>
            <p className="mt-1 text-[10px] text-muted-foreground">Keep this number for your records.</p>
          </P.Card>
        </div>
        <div style={cell}>
          <Cap>With a heading and a form</Cap>
          <P.Card className="flex flex-col gap-6">
            <P.PageHeader title="Sign in" subtitle="Use the email you registered with." />
            <P.TextField label="Email" type="email" defaultValue="" onChange={noop} />
          </P.Card>
        </div>
      </div>
    </div>
  )
}

function NoticeSpecimen() {
  const P = useParts()
  return (
    <div style={wrap}>
      <div style={row}>
        <div style={cell}>
          <Cap>How we use this</Cap>
          <P.Notice title="How we use this">Your details are only used to confirm this booking.</P.Notice>
        </div>
        <div style={cell}>
          <Cap>What happens next</Cap>
          <P.Notice title="What happens next">We will email you a confirmation within one working day.</P.Notice>
        </div>
        <div style={{ ...cell, width: 220 }}>
          <Cap>Narrow</Cap>
          <P.Notice title="Heads up">Your session ends after ten minutes without activity.</P.Notice>
        </div>
      </div>
    </div>
  )
}

function TextFieldSpecimen() {
  const P = useParts()
  return (
    <div style={wrap}>
      <div style={row}>
        <div style={cell}>
          <Cap>Empty with placeholder</Cap>
          <P.TextField label="Email" type="email" placeholder="you@example.com" autoComplete="email" required value="" onChange={noop} />
        </div>
        <div style={cell}>
          <Cap>Filled</Cap>
          <P.TextField label="Full name" autoComplete="name" value="Amara Okafor" onChange={noop} />
        </div>
        <div style={cell}>
          <Cap>Phone</Cap>
          <P.TextField label="Phone" type="tel" autoComplete="tel" value="+44 20 7946 0958" onChange={noop} />
        </div>
        <div style={cell}>
          <Cap>Disabled</Cap>
          <P.TextField label="Company" value="Northwind Ltd" disabled onChange={noop} />
        </div>
        <div style={dark}>
          <Cap light>On dark</Cap>
          <P.TextField label="Company" placeholder="Optional" value="" onChange={noop} />
        </div>
      </div>
    </div>
  )
}

function PanelSpecimen() {
  const P = useParts()
  return (
    <div style={wrap}>
      <div style={row}>
        <div style={cell}>
          <Cap>Form panel</Cap>
          <P.Panel>
            <form style={{ display: "flex", flexDirection: "column", gap: 24 }} onSubmit={(e) => e.preventDefault()}>
              <P.PageHeader title="Your details" subtitle="Tell us who the booking is for." />
              <P.TextField label="Full name" value="Amara Okafor" onChange={noop} />
              <P.Notice title="How we use this">Your details are only used to confirm this booking.</P.Notice>
            </form>
          </P.Panel>
        </div>
        <div style={cell}>
          <Cap>Short content</Cap>
          <P.Panel>
            <p className="text-sm">Nothing to show yet.</p>
          </P.Panel>
        </div>
      </div>
    </div>
  )
}

function PasswordFieldSpecimen() {
  const P = useParts()
  const [typed, setTyped] = React.useState("correct horse battery")
  return (
    <div style={wrap}>
      <div style={row}>
        <div style={cell}>
          <Cap>Empty</Cap>
          <P.PasswordField label="Password" value="" onChange={noop} />
        </div>
        <div style={cell}>
          <Cap>Filled (toggle the eye to reveal)</Cap>
          <P.PasswordField label="Password" value={typed} onChange={setTyped} />
        </div>
        <div style={dark}>
          <Cap light>On dark</Cap>
          <P.PasswordField label="Password" value="hunter2hunter2" onChange={noop} />
        </div>
      </div>
    </div>
  )
}

/** The app's first screen, with the app's route table in a memory router starting at "/" (main.tsx uses BrowserRouter). */
function ScreenApp() {
  return (
    <div style={{ height: "100%" }}>
      {/* The canvas already wraps specimens in a memory router starting at "/", so no router of our own here. */}
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/details" element={<Details />} />
        <Route path="/confirmation" element={<Confirmation />} />
      </Routes>
    </div>
  )
}

export const specimens: Record<string, () => React.ReactNode> = {
  pageheader: PageHeaderSpecimen,
  stepindicator: StepIndicatorSpecimen,
  button: ButtonSpecimen,
  card: CardSpecimen,
  notice: NoticeSpecimen,
  textfield: TextFieldSpecimen,
  panel: PanelSpecimen,
  passwordfield: PasswordFieldSpecimen,
  "screen-app": ScreenApp,
}
