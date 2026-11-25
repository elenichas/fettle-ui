// @ts-nocheck: written by AI from the repo's code, whose types are not visible here (src/projects/repos.d.ts); the canvas checks it by rendering it
/**
 * Sample content for the arden-house-mobile canvas, part 1: each library component with the data its callers pass.
 * Components that use position: fixed (Splash, Gate, TimeOfDaySlider, ViewerHeader, TouchpointPanel, the Sheet in
 * StaySheet) sit in a box with a transform, which makes the box their containing block instead of the canvas viewport.
 */
import * as React from "react"
import { useParts } from "./parts"
import { AspraApp } from "@repo/arden-house-mobile/components/aspra/app"
import { AspraProvider, useAspra } from "@repo/arden-house-mobile/components/aspra/store"
import {
  defaultPrefs,
  type ExtraId,
  type Prefs,
} from "@repo/arden-house-mobile/components/aspra/data"
import type { Pose } from "@repo/arden-house-mobile/components/aspra/suite3d/spots"

const noop = () => {}

const pad: React.CSSProperties = { padding: 20 }
const row: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }
const col = (width: number): React.CSSProperties => ({ width, minWidth: 0 })
const caption: React.CSSProperties = { fontSize: 12, opacity: 0.7, marginBottom: 8 }

/** A box that fixed-position children are laid out against, instead of the whole canvas. */
function Stage({ width = 390, height, dark, children }: { width?: number | string; height: number | string; dark?: boolean; children: React.ReactNode }) {
  return (
    <div style={{ position: "relative", width, height, overflow: "hidden", transform: "translateZ(0)", background: dark ? "#0a0c11" : undefined }}>
      {children}
    </div>
  )
}

function Caption({ children }: { children: React.ReactNode }) {
  return (
    <div data-canvas-label style={caption}>
      {children}
    </div>
  )
}

/** Local state for a prefs form, so taps change what is shown. */
function usePrefs(initial: Partial<Prefs> = {}) {
  const [prefs, setPrefs] = React.useState<Prefs>({ ...defaultPrefs, ...initial })
  return [prefs, (p: Partial<Prefs>) => setPrefs((cur) => ({ ...cur, ...p }))] as const
}

function TripPrefsSpecimen() {
  const P = useParts()
  const [a, changeA] = usePrefs()
  const [b, changeB] = usePrefs({
    pace: "slow",
    rhythm: "late",
    interests: ["sea", "food"],
    diet: ["vegetarian", "no-gluten"],
    occasion: "honeymoon",
  })
  return (
    <div style={{ ...pad, ...row }}>
      <div style={col(390)}>
        <Caption>Default choices</Caption>
        <P.TripPrefs prefs={a} onChange={changeA} />
      </div>
      <div style={col(390)}>
        <Caption>Slow pace, a honeymoon, with food needs</Caption>
        <P.TripPrefs prefs={b} onChange={changeB} />
      </div>
    </div>
  )
}

function SuitePrefsSpecimen() {
  const P = useParts()
  const [a, changeA] = usePrefs()
  const [b, changeB] = usePrefs()
  const [c, changeC] = usePrefs({ temperature: 18, bed: "twin", linen: "sea", scent: "wild-thyme", flowers: "olive", note: "Oat milk with coffee, please." })
  return (
    <div style={{ ...pad, ...row }}>
      <div style={col(390)}>
        <Caption>Compact: more choices folded away</Caption>
        <P.SuitePrefs prefs={a} onChange={changeA} compact />
      </div>
      <div style={col(390)}>
        <Caption>Full list</Caption>
        <P.SuitePrefs prefs={b} onChange={changeB} />
      </div>
      <div style={col(390)}>
        <Caption>Coolest temperature, twin beds, a note</Caption>
        <P.SuitePrefs prefs={c} onChange={changeC} />
      </div>
    </div>
  )
}

function ExtrasPickerSpecimen() {
  const P = useParts()
  const [none, setNone] = React.useState<ExtraId[]>([])
  const [some, setSome] = React.useState<ExtraId[]>(["boat-transfer", "late-out", "stocked-fridge"])
  const toggle = (set: React.Dispatch<React.SetStateAction<ExtraId[]>>) => (id: ExtraId) =>
    set((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  return (
    <div style={{ ...pad, ...row }}>
      <div style={col(390)}>
        <Caption>Nothing chosen</Caption>
        <P.ExtrasPicker selected={none} onToggle={toggle(setNone)} />
      </div>
      <div style={col(390)}>
        <Caption>Three chosen, one of them free</Caption>
        <P.ExtrasPicker selected={some} onToggle={toggle(setSome)} />
      </div>
    </div>
  )
}

function SplashSpecimen() {
  const P = useParts()
  return (
    <div style={pad}>
      <Stage height={640}>
        <P.Splash onDone={noop} />
      </Stage>
    </div>
  )
}

function GateSpecimen() {
  const P = useParts()
  return (
    <div style={pad}>
      <Stage height={760}>
        <P.Gate onChoose={noop} />
      </Stage>
    </div>
  )
}

function TimeOfDaySliderSpecimen() {
  const P = useParts()
  const [values, setValues] = React.useState([0.05, 0.3, 0.55, 0.75, 1])
  const names = ["Morning", "Midday", "Golden hour", "Dusk", "Night"]
  return (
    <div style={{ ...pad, ...row }}>
      {values.map((v, i) => (
        <div key={names[i]} style={col(300)}>
          <Caption>{names[i]}</Caption>
          <Stage width={300} height={90}>
            <P.TimeOfDaySlider value={v} onChange={(n) => setValues((cur) => cur.map((x, j) => (j === i ? n : x)))} />
          </Stage>
        </div>
      ))}
    </div>
  )
}

function StayCalendarSpecimen() {
  const P = useParts()
  const [a, setA] = React.useState({ checkIn: "2027-06-12", checkOut: "2027-06-16" })
  const [b, setB] = React.useState({ checkIn: "2027-08-20", checkOut: "2027-08-27" })
  return (
    <div style={{ ...pad, ...row }}>
      <div style={col(390)}>
        <Caption>Cave suite, four nights in June</Caption>
        <P.StayCalendar checkIn={a.checkIn} checkOut={a.checkOut} suiteId="cave" onChange={(checkIn, checkOut) => setA({ checkIn, checkOut })} />
      </div>
      <div style={col(390)}>
        <Caption>Pool suite, a week in August</Caption>
        <P.StayCalendar checkIn={b.checkIn} checkOut={b.checkOut} suiteId="pool" onChange={(checkIn, checkOut) => setB({ checkIn, checkOut })} />
      </div>
    </div>
  )
}

/** Starts the store as a guest with a booking and opens the stay sheet, as Today and the profile sheet do. */
function OpenStay({ kind, phase }: { kind: "booked" | "returning"; phase: "before" | "during" | "after" }) {
  const store = useAspra()
  const { begin, setPhase, setStayOpen } = store
  React.useEffect(() => {
    begin(kind)
    setPhase(phase)
    setStayOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

function StaySheetSpecimen() {
  const P = useParts()
  const states = [
    { caption: "Before arrival: extras can change", phase: "before" as const },
    { caption: "During the stay: extras are fixed", phase: "during" as const },
  ]
  return (
    <div style={{ ...pad, ...row }}>
      {states.map((s) => (
        <div key={s.phase} style={col(390)}>
          <Caption>{s.caption}</Caption>
          <Stage height={760}>
            <AspraProvider>
              <OpenStay kind="booked" phase={s.phase} />
              <P.StaySheet />
            </AspraProvider>
          </Stage>
        </div>
      ))}
    </div>
  )
}

function FloorPlanSpecimen() {
  const P = useParts()
  const pose = React.useRef<Pose>({ x: -1, z: 1.2, heading: 0.6 })
  const poseTerrace = React.useRef<Pose>({ x: 1.5, z: -6.5, heading: 0 })
  const darkBlock: React.CSSProperties = { background: "#0a0c11", padding: 20, display: "inline-block" }
  return (
    <div style={{ ...pad, ...row }}>
      <div>
        <Caption>In the room, no pool</Caption>
        <div style={darkBlock}>
          <P.FloorPlan pose={pose} current="bed" hasPool={false} />
        </div>
      </div>
      <div>
        <Caption>On the terrace, with a pool</Caption>
        <div style={darkBlock}>
          <P.FloorPlan pose={poseTerrace} current="terrace" hasPool />
        </div>
      </div>
      <div>
        <Caption>Free look, no viewpoint</Caption>
        <div style={darkBlock}>
          <P.FloorPlan pose={pose} current={null} hasPool />
        </div>
      </div>
    </div>
  )
}

function TouchpointPanelSpecimen() {
  const P = useParts()
  const ids = ["bed", "bar", "atmosphere", "morning"] as const
  return (
    <div style={{ ...pad, ...row }}>
      {ids.map((id) => (
        <div key={id} style={col(390)}>
          <Caption>{id}</Caption>
          <Stage height={520}>
            <P.TouchpointPanel touchpointId={id} onClose={noop} />
          </Stage>
        </div>
      ))}
    </div>
  )
}

function ViewerHeaderSpecimen() {
  const P = useParts()
  return (
    <div style={{ ...pad, display: "grid", gap: 24 }}>
      <div>
        <Caption>Back link only</Caption>
        <Stage width={520} height={72}>
          <P.ViewerHeader />
        </Stage>
      </div>
      <div>
        <Caption>With a file name and the reset button</Caption>
        <Stage width={520} height={72}>
          <P.ViewerHeader fileName="cave-suite-3.glb" onReset={noop} />
        </Stage>
      </div>
    </div>
  )
}

function ScreenApp() {
  return (
    <div style={{ height: "100%", position: "relative", transform: "translateZ(0)", overflow: "hidden" }}>
      <AspraApp initialKind={null} />
    </div>
  )
}

export const specimens: Record<string, () => React.ReactNode> = {
  tripprefs: function TripPrefsSample() {
    return <TripPrefsSpecimen />
  },
  suiteprefs: function SuitePrefsSample() {
    return <SuitePrefsSpecimen />
  },
  extraspicker: function ExtrasPickerSample() {
    return <ExtrasPickerSpecimen />
  },
  splash: function SplashSample() {
    return <SplashSpecimen />
  },
  gate: function GateSample() {
    return <GateSpecimen />
  },
  timeofdayslider: function TimeOfDaySliderSample() {
    return <TimeOfDaySliderSpecimen />
  },
  staycalendar: function StayCalendarSample() {
    return <StayCalendarSpecimen />
  },
  staysheet: function StaySheetSample() {
    return <StaySheetSpecimen />
  },
  floorplan: function FloorPlanSample() {
    return <FloorPlanSpecimen />
  },
  touchpointpanel: function TouchpointPanelSample() {
    return <TouchpointPanelSpecimen />
  },
  viewerheader: function ViewerHeaderSample() {
    return <ViewerHeaderSpecimen />
  },
  "screen-app": function ScreenAppSample() {
    return <ScreenApp />
  },
}
