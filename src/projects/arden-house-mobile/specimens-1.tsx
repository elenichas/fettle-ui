// @ts-nocheck: written by AI from the repo's code, whose types are not visible here (src/projects/repos.d.ts); the canvas checks it by rendering it
/** Sample content for part 1 of the arden-house-mobile specimens. */
import * as React from "react"
import { useParts } from "./parts"
import { AspraApp } from "@repo/arden-house-mobile/components/aspra/app"
import { AspraProvider, useAspra } from "@repo/arden-house-mobile/components/aspra/store"
import { defaultPrefs, sampleProfiles, type ExtraId, type Prefs } from "@repo/arden-house-mobile/components/aspra/data"
import type { Pose } from "@repo/arden-house-mobile/components/aspra/suite3d/spots"

const noop = () => {}

/** A caption that is not part of the component. */
function Label({ children }: { children: React.ReactNode }) {
  return (
    <div data-canvas-label style={{ fontSize: 12, fontFamily: "system-ui, sans-serif", opacity: 0.6, margin: "0 0 8px" }}>
      {children}
    </div>
  )
}

/** Fixed-position components stay inside this box (a transformed box is the containing block for fixed children). */
function Stage({ height = 640, width, dark, children }: { height?: number | string; width?: number | string; dark?: boolean; children: React.ReactNode }) {
  return (
    <div
      style={{
        position: "relative",
        transform: "translateZ(0)",
        overflow: "hidden",
        height,
        width: width ?? "100%",
        background: dark ? "#0a0c11" : "transparent",
      }}
    >
      {children}
    </div>
  )
}

const Section = ({ title, children, width }: { title: string; children: React.ReactNode; width?: number }) => (
  <div style={{ width: width ?? 380, flexShrink: 0 }}>
    <Label>{title}</Label>
    {children}
  </div>
)

const Row = ({ children }: { children: React.ReactNode }) => (
  <div style={{ padding: 20, display: "flex", gap: 32, alignItems: "flex-start", flexWrap: "wrap" }}>{children}</div>
)

/** Prefs held in state, so the specimen reacts the way the app does. */
function useLivePrefs(initial: Prefs) {
  const [prefs, set] = React.useState(initial)
  return [prefs, (p: Partial<Prefs>) => set((prev) => ({ ...prev, ...p }))] as const
}

const clara = sampleProfiles.booked

function TripPrefsSpecimen() {
  const P = useParts()
  const [a, onA] = useLivePrefs(defaultPrefs)
  const [b, onB] = useLivePrefs({ ...clara.prefs, diet: ["vegetarian", "no-shellfish"], occasion: "anniversary", pace: "slow" })
  return (
    <Row>
      <Section title="Defaults">
        <P.TripPrefs prefs={a} onChange={onA} />
      </Section>
      <Section title="Filled in">
        <P.TripPrefs prefs={b} onChange={onB} />
      </Section>
    </Row>
  )
}

function SuitePrefsSpecimen() {
  const P = useParts()
  const [a, onA] = useLivePrefs(defaultPrefs)
  const [b, onB] = useLivePrefs({ ...clara.prefs, temperature: 18, note: "Oat milk with coffee, please." })
  const [c, onC] = useLivePrefs({ ...defaultPrefs, temperature: 26 })
  return (
    <Row>
      <Section title="Full">
        <P.SuitePrefs prefs={a} onChange={onA} />
      </Section>
      <Section title="Compact (More choices folded)">
        <P.SuitePrefs prefs={c} onChange={onC} compact />
      </Section>
      <Section title="Coolest setting, with a note">
        <P.SuitePrefs prefs={b} onChange={onB} />
      </Section>
    </Row>
  )
}

function ExtrasPickerSpecimen() {
  const P = useParts()
  const [on, setOn] = React.useState<ExtraId[]>(["boat-transfer", "celebration"])
  const toggle = (id: ExtraId) => setOn((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  return (
    <Row>
      <Section title="Nothing chosen">
        <P.ExtrasPicker selected={[]} onToggle={noop} />
      </Section>
      <Section title="Two chosen (interactive)">
        <P.ExtrasPicker selected={on} onToggle={toggle} />
      </Section>
    </Row>
  )
}

function SplashSpecimen() {
  const P = useParts()
  return (
    <Row>
      <Section title="Intro" width={390}>
        <Stage height={560} dark>
          <P.Splash onDone={noop} />
        </Stage>
      </Section>
    </Row>
  )
}

function GateSpecimen() {
  const P = useParts()
  return (
    <Row>
      <Section title="Phone" width={390}>
        <Stage height={720} dark>
          <P.Gate onChoose={noop} />
        </Stage>
      </Section>
      <Section title="Tablet" width={768}>
        <Stage height={720} dark>
          <P.Gate onChoose={noop} />
        </Stage>
      </Section>
    </Row>
  )
}

function TimeOfDaySpecimen() {
  const P = useParts()
  const [v, setV] = React.useState(0.55)
  return (
    <Row>
      {[
        ["Morning", 0.05],
        ["Midday", 0.3],
        ["Golden hour (interactive)", v],
        ["Dusk", 0.75],
        ["Night", 1],
      ].map(([title, value]) => (
        <Section key={title as string} title={title as string} width={340}>
          <Stage height={90}>
            <P.TimeOfDaySlider value={value as number} onChange={title === "Golden hour (interactive)" ? setV : noop} />
          </Stage>
        </Section>
      ))}
    </Row>
  )
}

function StayCalendarSpecimen() {
  const P = useParts()
  const [stay, setStay] = React.useState({ in: "2027-06-04", out: "2027-06-10" })
  return (
    <Row>
      <Section title="Pool suite, June (interactive)">
        <P.StayCalendar checkIn={stay.in} checkOut={stay.out} suiteId="pool" onChange={(i: string, o: string) => setStay({ in: i, out: o })} />
      </Section>
      <Section title="Cave suite, August">
        <P.StayCalendar checkIn="2027-08-10" checkOut="2027-08-14" suiteId="cave" onChange={noop} />
      </Section>
      <Section title="Cliff villa, September">
        <P.StayCalendar checkIn="2027-09-02" checkOut="2027-09-05" suiteId="villa" onChange={noop} />
      </Section>
    </Row>
  )
}

/** Opens the app's own stay sheet for the booked sample guest, in the phase asked for. */
function SeedStay({ phase }: { phase: "before" | "during" | "after" }) {
  const store = useAspra()
  const done = React.useRef(false)
  React.useEffect(() => {
    if (done.current) return
    done.current = true
    store.begin("booked")
    store.setPhase(phase)
    store.setStayOpen(true)
  }, [store, phase])
  return null
}

function StaySheetSpecimen() {
  const P = useParts()
  return (
    <Row>
      {(["before", "during", "after"] as const).map((phase) => (
        <Section key={phase} title={phase === "before" ? "Before arrival" : phase === "during" ? "During the stay" : "After the stay"} width={390}>
          <Stage height={760}>
            <AspraProvider>
              <SeedStay phase={phase} />
              <P.StaySheet />
            </AspraProvider>
          </Stage>
        </Section>
      ))}
    </Row>
  )
}

function FloorPlanSpecimen() {
  const P = useParts()
  const doorPose = React.useRef<Pose>({ x: 1.85, z: 2.8, heading: 0 })
  const bedPose = React.useRef<Pose>({ x: -1.55, z: -0.2, heading: Math.PI / 2 })
  const terracePose = React.useRef<Pose>({ x: -1.5, z: -5.4, heading: -0.4 })
  return (
    <Row>
      <Section title="At the door, no pool" width={140}>
        <div style={{ background: "#0a0c11", padding: 12, display: "inline-block" }}>
          <P.FloorPlan pose={doorPose} current="door" hasPool={false} />
        </div>
      </Section>
      <Section title="At the bed, with pool" width={140}>
        <div style={{ background: "#0a0c11", padding: 12, display: "inline-block" }}>
          <P.FloorPlan pose={bedPose} current="bed" hasPool />
        </div>
      </Section>
      <Section title="On the terrace, with pool" width={140}>
        <div style={{ background: "#0a0c11", padding: 12, display: "inline-block" }}>
          <P.FloorPlan pose={terracePose} current="terrace" hasPool />
        </div>
      </Section>
      <Section title="Free walking, no viewpoint" width={140}>
        <div style={{ background: "#0a0c11", padding: 12, display: "inline-block" }}>
          <P.FloorPlan pose={terracePose} current={null} hasPool />
        </div>
      </Section>
    </Row>
  )
}

function TouchpointPanelSpecimen() {
  const P = useParts()
  return (
    <Row>
      {(
        [
          ["Bed", "bed"],
          ["Minibar", "bar"],
          ["Atmosphere", "atmosphere"],
          ["Morning", "morning"],
          ["Moments", "moments"],
          ["Bathroom", "bathroom"],
        ] as const
      ).map(([title, id]) => (
        <Section key={id} title={title} width={400}>
          <Stage height={430}>
            <P.TouchpointPanel touchpointId={id} onClose={noop} />
          </Stage>
        </Section>
      ))}
    </Row>
  )
}

function ViewerHeaderSpecimen() {
  const P = useParts()
  return (
    <Row>
      <Section title="With file name and reset" width={520}>
        <Stage height={72}>
          <P.ViewerHeader fileName="cave-suite-v3.glb" onReset={noop} />
        </Stage>
      </Section>
      <Section title="Back link only" width={520}>
        <Stage height={72}>
          <P.ViewerHeader />
        </Stage>
      </Section>
      <Section title="Long file name" width={520}>
        <Stage height={72}>
          <P.ViewerHeader fileName="plunge-pool-suite-terrace-and-pergola-final-export.glb" onReset={noop} />
        </Stage>
      </Section>
    </Row>
  )
}

/** The app's first screen: AspraApp renders the splash, then the gate (no router; the app switches screens with its own state). */
function ScreenApp() {
  return (
    <div style={{ position: "relative", transform: "translateZ(0)", height: "100%", width: "100%", overflow: "hidden" }}>
      <AspraApp initialKind={null} />
    </div>
  )
}

export const specimens: Record<string, () => React.ReactNode> = {
  tripprefs: function TripPrefsStates() {
    return <TripPrefsSpecimen />
  },
  suiteprefs: function SuitePrefsStates() {
    return <SuitePrefsSpecimen />
  },
  extraspicker: function ExtrasPickerStates() {
    return <ExtrasPickerSpecimen />
  },
  splash: function SplashStates() {
    return <SplashSpecimen />
  },
  gate: function GateStates() {
    return <GateSpecimen />
  },
  timeofdayslider: function TimeOfDaySliderStates() {
    return <TimeOfDaySpecimen />
  },
  staycalendar: function StayCalendarStates() {
    return <StayCalendarSpecimen />
  },
  staysheet: function StaySheetStates() {
    return <StaySheetSpecimen />
  },
  floorplan: function FloorPlanStates() {
    return <FloorPlanSpecimen />
  },
  touchpointpanel: function TouchpointPanelStates() {
    return <TouchpointPanelSpecimen />
  },
  viewerheader: function ViewerHeaderStates() {
    return <ViewerHeaderSpecimen />
  },
  "screen-app": function ScreenAppRoot() {
    return <ScreenApp />
  },
}
