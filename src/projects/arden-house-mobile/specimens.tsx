// @ts-nocheck: written by AI from the repo's code, whose types are not visible here (src/projects/repos.d.ts); the canvas checks it by rendering it
/**
 * Sample content for the arden-house-mobile canvas: one entry per component id (see manifest.ts), plus "screen-app" for the
 * whole app. Every library component comes through useParts() so a draft fix can be swapped in.
 */
import * as React from "react"
import { motion } from "framer-motion"
import { ArrowLeft, Minus, Plus, X } from "lucide-react"
import { useParts } from "./parts"
import { AspraApp } from "@repo/arden-house-mobile/components/aspra/app"
import { AspraProvider, useAspra } from "@repo/arden-house-mobile/components/aspra/store"
import {
  IMG,
  extras as extraList,
  paceOptions,
  sampleProfiles,
  type ExtraId,
  type Phase,
  type SuiteId,
} from "@repo/arden-house-mobile/components/aspra/data"
import type { Pose } from "@repo/arden-house-mobile/components/aspra/suite3d/spots"

const noop = () => {}
const STORAGE_KEY = "aspra-state-v1"
const DARK = "#0a0c11"
const LIGHT = "#f4f5f7"

function clearSaved() {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage can be refused; nothing to clear then.
  }
}

/** Padded page for a specimen: stacked groups of states. */
function Page({ children }: { children: React.ReactNode }) {
  return <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 28 }}>{children}</div>
}

/** A captioned group of states side by side. */
function Group({ title, children, width, dark }: { title: string; children: React.ReactNode; width?: number; dark?: boolean }) {
  return (
    <section>
      <div data-canvas-label style={{ font: "500 11px/1 system-ui, sans-serif", letterSpacing: "0.06em", textTransform: "uppercase", opacity: 0.55, marginBottom: 10 }}>
        {title}
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 16,
          alignItems: "flex-start",
          ...(dark ? { background: DARK, color: "#fff", padding: 16, borderRadius: 20 } : {}),
          ...(width ? { width } : {}),
        }}
      >
        {children}
      </div>
    </section>
  )
}

/**
 * A box that stands in for the phone screen. The transform makes it the containing block for
 * `position: fixed` children (sheets, overlays), so they fill this box and not the whole canvas.
 */
function Frame({
  width = 390,
  height,
  dark,
  children,
}: {
  width?: number
  height: number
  dark?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        overflow: "hidden",
        transform: "translateZ(0)",
        borderRadius: 20,
        background: dark ? DARK : LIGHT,
        color: dark ? "#fff" : undefined,
        flexShrink: 0,
      }}
    >
      {children}
    </div>
  )
}

/** Keeps links and form submits inside a specimen from navigating the page that hosts the canvas. */
function NoNavigate({ children }: { children: React.ReactNode }) {
  return (
    <div
      onSubmitCapture={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest?.("a[href]")) e.preventDefault()
      }}
    >
      {children}
    </div>
  )
}

/** Opens the stay sheet on a sample booked guest, inside the store provider the app wraps it in. */
function StayHarness({ phase }: { phase: Phase }) {
  const P = useParts()
  const store = useAspra()
  const seeded = React.useRef(false)
  React.useEffect(() => {
    if (seeded.current) return
    seeded.current = true
    store.begin("booked")
    store.setPhase(phase)
    store.setStayOpen(true)
    return clearSaved
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return <P.StaySheet />
}

const pace = paceOptions
const booked = sampleProfiles.booked
const returning = sampleProfiles.returning

export const specimens: Record<string, () => React.ReactNode> = {
  archmark: function ArchMarkSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Default (size-7) and larger">
          <P.ArchMark />
          <P.ArchMark className="size-12" />
          <P.ArchMark className="size-20" />
        </Group>
        <Group title="On dark" dark>
          <P.ArchMark className="size-12 text-white" />
        </Group>
      </Page>
    )
  },

  wordmark: function WordmarkSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Tone dark (default)">
          <P.Wordmark />
        </Group>
        <Group title="Tone light" dark>
          <P.Wordmark tone="light" />
        </Group>
      </Page>
    )
  },

  iconbutton: function IconButtonSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="As used in headers and counters">
          <P.IconButton label="Back" className="hover:bg-ink/5">
            <ArrowLeft className="size-5" />
          </P.IconButton>
          <P.IconButton label="Close" className="hover:bg-ink/5">
            <X className="size-5" />
          </P.IconButton>
          <P.IconButton label="More adults" className="size-10 border border-ink/15">
            <Plus className="size-4" />
          </P.IconButton>
          <P.IconButton label="Fewer adults" disabled className="size-10 border border-ink/15 disabled:opacity-35">
            <Minus className="size-4" />
          </P.IconButton>
        </Group>
        <Group title="On dark" dark>
          <P.IconButton label="Back" className="text-white hover:bg-white/10" onClick={noop}>
            <ArrowLeft className="size-5" />
          </P.IconButton>
          <P.IconButton label="Close" className="text-white hover:bg-white/10" onClick={noop}>
            <X className="size-5" />
          </P.IconButton>
        </Group>
      </Page>
    )
  },

  photo: function PhotoSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Suite photo, wide">
          <P.Photo src={IMG.cave} alt="The Cave suite, plaster bed under an arched window" className="h-40 w-[340px] rounded-2xl" priority />
        </Group>
        <Group title="Square thumbnail and tall card">
          <P.Photo src={IMG.breakfast} alt="Breakfast on the terrace" className="size-24 rounded-xl" />
          <P.Photo src={IMG.boat} alt="The caique sailing to Kleftiko" className="h-48 w-32 rounded-2xl" />
        </Group>
      </Page>
    )
  },

  chip: function ChipSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Light: unselected, selected">
          <P.Chip selected={false} onClick={noop}>Vegetarian</P.Chip>
          <P.Chip selected onClick={noop}>Vegan</P.Chip>
          <P.Chip selected={false} onClick={noop}>No shellfish</P.Chip>
        </Group>
        <Group title="With a swatch (bed linen)">
          <P.Chip selected onClick={noop}>
            <span className="size-3.5 rounded-full border border-ink/20" style={{ background: "#f4f1ea" }} aria-hidden />
            Chalk white
          </P.Chip>
          <P.Chip selected={false} onClick={noop}>
            <span className="size-3.5 rounded-full border border-ink/20" style={{ background: "#6f97b3" }} aria-hidden />
            Sea blue
          </P.Chip>
        </Group>
        <Group title="Dark tone" dark>
          <P.Chip tone="dark" selected={false} onClick={noop}>Sea</P.Chip>
          <P.Chip tone="dark" selected onClick={noop}>Food</P.Chip>
        </Group>
      </Page>
    )
  },

  optionrow: function OptionRowSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Radio rows (pace)" width={360}>
          <div className="w-full space-y-2" role="radiogroup" aria-label="Your pace">
            {pace.map((o, i) => (
              <P.OptionRow key={o.id} selected={i === 1} onClick={noop} title={o.label} detail={o.detail} />
            ))}
          </div>
        </Group>
        <Group title="Checkbox rows with a price aside" width={360}>
          <div className="w-full space-y-2">
            <P.OptionRow role="checkbox" selected onClick={noop} title="Arrive by our boat" detail="From Adamas port to the hotel jetty. 35 minutes along the coast." aside="€180" />
            <P.OptionRow role="checkbox" selected={false} onClick={noop} title="Baby cot and bath" detail="Set up before you arrive." aside={<span className="text-olive">Free</span>} />
            <P.OptionRow role="checkbox" selected={false} onClick={noop} title="Title only" />
          </div>
        </Group>
      </Page>
    )
  },

  counter: function CounterSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Guests" width={340}>
          <div className="w-full divide-y divide-border">
            <P.Counter label="Adults" hint="Aged 13 and over" value={2} min={1} max={6} onChange={noop} />
            <P.Counter label="Children" hint="Aged 2 to 12" value={0} onChange={noop} />
          </div>
        </Group>
        <Group title="At the maximum" width={340}>
          <div className="w-full">
            <P.Counter label="Adults" value={6} min={1} max={6} onChange={noop} />
          </div>
        </Group>
      </Page>
    )
  },

  segmented: function SegmentedSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Two options, light" width={340}>
          <div className="w-full">
            <P.Segmented
              label="Preference section"
              value="trip"
              onChange={noop}
              options={[
                { id: "trip", label: "Your days" },
                { id: "suite", label: "Your suite" },
              ]}
            />
          </div>
        </Group>
        <Group title="Second option active" width={340}>
          <div className="w-full">
            <P.Segmented
              label="Mornings"
              value="late"
              onChange={noop}
              options={[
                { id: "early", label: "Up with the sun" },
                { id: "late", label: "Slow mornings" },
              ]}
            />
          </div>
        </Group>
        <Group title="Dark, three options" dark width={340}>
          <div className="w-full">
            <P.Segmented
              tone="dark"
              label="Pace"
              value="balanced"
              onChange={noop}
              options={[
                { id: "slow", label: "Slow" },
                { id: "balanced", label: "Balanced" },
                { id: "full", label: "Full" },
              ]}
            />
          </div>
        </Group>
      </Page>
    )
  },

  flowheader: function FlowHeaderSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Light: back, title, close, step 2 of 4">
          <Frame width={390} height={90}>
            <P.FlowHeader onBack={noop} onClose={noop} title="Choose your suite" step={1} steps={4} />
          </Frame>
        </Group>
        <Group title="Light: close only, no steps">
          <Frame width={390} height={72}>
            <P.FlowHeader onClose={noop} title="Your booking" />
          </Frame>
        </Group>
        <Group title="Dark: last step">
          <Frame width={390} height={90} dark>
            <P.FlowHeader tone="dark" onBack={noop} onClose={noop} title="Dates and guests" step={3} steps={4} />
          </Frame>
        </Group>
      </Page>
    )
  },

  sheet: function SheetSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Open with footer (profile sheet)">
          <Frame height={620}>
            <P.Sheet
              open
              onClose={noop}
              title="Clara Weiss"
              footer={
                <div className="flex gap-3">
                  <P.Button variant="outline" className="flex-1">Switch sample guest</P.Button>
                  <P.Button className="flex-1">Save</P.Button>
                </div>
              }
            >
              <p className="mb-5 text-[14.5px] leading-relaxed text-ink-2">
                Your preferences travel with you to every stay. Nefeli uses them to plan your days, and housekeeping uses them to set up your suite.
              </p>
              <P.Segmented
                label="Preference section"
                value="trip"
                onChange={noop}
                options={[
                  { id: "trip", label: "Your days" },
                  { id: "suite", label: "Your suite" },
                ]}
              />
            </P.Sheet>
          </Frame>
        </Group>
        <Group title="Open, no footer">
          <Frame height={360}>
            <P.Sheet open onClose={noop} title="Your stay">
              <p className="text-[15px] leading-relaxed text-ink-2">
                Plunge pool suite, Fri 4 June to Thu 10 June 2027. Reference ASP-2614.
              </p>
            </P.Sheet>
          </Frame>
        </Group>
      </Page>
    )
  },

  sectiontitle: function SectionTitleSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="With a text link action" width={360}>
          <div className="w-full">
            <P.SectionTitle action={<P.TextLink onClick={noop}>See all</P.TextLink>}>Things to do</P.SectionTitle>
          </div>
        </Group>
        <Group title="Title only" width={360}>
          <div className="w-full">
            <P.SectionTitle>Your days</P.SectionTitle>
          </div>
        </Group>
      </Page>
    )
  },

  textlink: function TextLinkSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Inline text links">
          <P.TextLink onClick={noop}>See all</P.TextLink>
          <P.TextLink onClick={noop}>Change dates</P.TextLink>
          <P.TextLink onClick={noop}>Skip for now</P.TextLink>
        </Group>
      </Page>
    )
  },

  fullscreen: function FullScreenSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Light flow (the booking flow's shell)">
          <Frame height={520}>
            <P.FullScreen>
              <P.FlowHeader onBack={noop} onClose={noop} title="Choose your suite" step={0} steps={4} />
              <div className="px-5 pb-6">
                <P.SectionTitle>Three ways to stay</P.SectionTitle>
                <P.Photo src={IMG.pool} alt="The Plunge pool suite terrace" className="h-40 w-full rounded-2xl" />
                <p className="mt-3 text-[15px] text-ink-2">A rock terrace with a heated plunge pool, 14 metres above the water.</p>
              </div>
            </P.FullScreen>
          </Frame>
        </Group>
        <Group title="Dark flow (bg-obsidian)">
          <Frame height={360} dark>
            <P.FullScreen className="bg-obsidian text-white">
              <P.FlowHeader tone="dark" onClose={noop} title="Your suite in 3D" />
              <p className="px-5 text-[15px] text-white/80">Walk through the Cave suite and set it up for arrival.</p>
            </P.FullScreen>
          </Frame>
        </Group>
      </Page>
    )
  },

  step: function StepSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Step content, forward and back" width={360}>
          <div className="w-full space-y-4">
            <P.Step id="dates" dir={1}>
              <P.SectionTitle>When are you coming?</P.SectionTitle>
              <p className="text-[15px] text-ink-2">Pick an arrival and a departure day.</p>
            </P.Step>
            <P.Step id="guests" dir={-1}>
              <P.SectionTitle>Who is coming?</P.SectionTitle>
              <p className="text-[15px] text-ink-2">Adults and children.</p>
            </P.Step>
          </div>
        </Group>
      </Page>
    )
  },

  ease: function EaseSpecimen() {
    const P = useParts()
    // EASE is the cubic-bezier curve every motion in the app uses, not a component: show the curve moving something.
    const ease = P.EASE as unknown as [number, number, number, number]
    return (
      <Page>
        <Group title={`EASE = [${Array.isArray(ease) ? ease.join(", ") : String(ease)}]`} width={360}>
          <div style={{ width: "100%", height: 40, borderRadius: 999, background: "rgba(0,0,0,0.06)", position: "relative" }}>
            <motion.div
              initial={{ x: 0 }}
              animate={{ x: 310 }}
              transition={{ duration: 1.4, ease, repeat: Infinity, repeatType: "reverse", repeatDelay: 0.4 }}
              style={{ position: "absolute", top: 4, left: 4, width: 32, height: 32, borderRadius: 999, background: "var(--sea, #3a6ea5)" }}
            />
          </div>
        </Group>
      </Page>
    )
  },

  button: function ButtonSpecimen() {
    const P = useParts()
    const variants = ["primary", "dark", "light", "sulphur", "outline", "ghost"] as const
    return (
      <Page>
        <Group title="Variants">
          {variants.map((v) => (
            <P.Button key={v} variant={v}>{v === "sulphur" ? "Book this suite" : v[0].toUpperCase() + v.slice(1)}</P.Button>
          ))}
        </Group>
        <Group title="Sizes">
          <P.Button size="lg">Continue</P.Button>
          <P.Button size="md">Continue</P.Button>
          <P.Button size="sm">Continue</P.Button>
        </Group>
        <Group title="Disabled and block" width={340}>
          <P.Button disabled>Add to plan</P.Button>
          <P.Button block variant="sulphur" size="lg">Request to book</P.Button>
        </Group>
        <Group title="Outline and light over a photo">
          <div style={{ position: "relative", padding: 16, borderRadius: 20, overflow: "hidden" }}>
            <img src={IMG.hero} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
            <div style={{ position: "relative", display: "flex", gap: 12 }}>
              <P.Button variant="outline">Switch sample guest</P.Button>
              <P.Button variant="light">Explore</P.Button>
            </div>
          </div>
        </Group>
      </Page>
    )
  },

  tripprefs: function TripPrefsSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Clara Weiss (booked guest)">
          <div style={{ width: 380 }}>
            <P.TripPrefs prefs={booked.prefs} onChange={noop} />
          </div>
        </Group>
        <Group title="Jonas Hale (returning guest)">
          <div style={{ width: 380 }}>
            <P.TripPrefs prefs={returning.prefs} onChange={noop} />
          </div>
        </Group>
      </Page>
    )
  },

  suiteprefs: function SuitePrefsSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Full">
          <div style={{ width: 380 }}>
            <P.SuitePrefs prefs={booked.prefs} onChange={noop} />
          </div>
        </Group>
        <Group title="Compact (More choices collapsed)">
          <div style={{ width: 380 }}>
            <P.SuitePrefs compact prefs={returning.prefs} onChange={noop} />
          </div>
        </Group>
      </Page>
    )
  },

  extraspicker: function ExtrasPickerSpecimen() {
    const P = useParts()
    const selected: ExtraId[] = [...booked.booking!.extras]
    return (
      <Page>
        <Group title="Two extras selected (Clara's booking)">
          <div style={{ width: 380 }}>
            <P.ExtrasPicker selected={selected} onToggle={noop} />
          </div>
        </Group>
        <Group title="Nothing selected">
          <div style={{ width: 380 }}>
            <P.ExtrasPicker selected={[]} onToggle={noop} />
          </div>
        </Group>
        <Group title="All free extras selected">
          <div style={{ width: 380 }}>
            <P.ExtrasPicker selected={extraList.filter((x) => x.price === 0).map((x) => x.id)} onToggle={noop} />
          </div>
        </Group>
      </Page>
    )
  },

  timeofdayslider: function TimeOfDaySliderSpecimen() {
    const P = useParts()
    // The slider is fixed to the bottom of the viewer, so each state sits in its own box.
    return (
      <Page>
        <Group title="Morning, golden hour, night">
          {[0.05, 0.55, 0.95].map((v) => (
            <Frame key={v} width={340} height={110}>
              <P.TimeOfDaySlider value={v} onChange={noop} />
            </Frame>
          ))}
        </Group>
      </Page>
    )
  },

  splash: function SplashSpecimen() {
    const P = useParts()
    // Splash calls onDone after 1.9s; a stable do-nothing callback keeps it from re-arming, and the
    // guard stops any click or submit inside from navigating the canvas page itself.
    return (
      <Page>
        <Group title="Intro, over the whole screen">
          <NoNavigate>
            <Frame height={480} dark>
              <P.Splash onDone={noop} />
            </Frame>
          </NoNavigate>
        </Group>
      </Page>
    )
  },

  gate: function GateSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Phone">
          <NoNavigate>
            <Frame height={720} dark>
              <P.Gate onChoose={noop} />
            </Frame>
          </NoNavigate>
        </Group>
        <Group title="Tablet">
          <NoNavigate>
            <Frame width={760} height={640} dark>
              <P.Gate onChoose={noop} />
            </Frame>
          </NoNavigate>
        </Group>
      </Page>
    )
  },

  staycalendar: function StayCalendarSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Plunge pool suite, 4 to 10 June 2027 (calm sea month)">
          <div style={{ width: 360 }}>
            <P.StayCalendar checkIn="2027-06-04" checkOut="2027-06-10" suiteId={"pool" satisfies SuiteId} onChange={noop} />
          </div>
        </Group>
        <Group title="Cave suite, 12 to 16 July 2027 (meltemi month)">
          <div style={{ width: 360 }}>
            <P.StayCalendar checkIn="2027-07-12" checkOut="2027-07-16" suiteId={"cave" satisfies SuiteId} onChange={noop} />
          </div>
        </Group>
        <Group title="Cliff villa, 8 to 12 October 2027 (quiet season)">
          <div style={{ width: 360 }}>
            <P.StayCalendar checkIn="2027-10-08" checkOut="2027-10-12" suiteId={"villa" satisfies SuiteId} onChange={noop} />
          </div>
        </Group>
      </Page>
    )
  },

  staysheet: function StaySheetSpecimen() {
    // The sheet reads the guest's booking from the store, so each state gets the provider the app wraps it in.
    return (
      <Page>
        <Group title="Before the stay: extras can change">
          <Frame height={760}>
            <AspraProvider>
              <StayHarness phase="before" />
            </AspraProvider>
          </Frame>
        </Group>
        <Group title="During the stay: extras are read only">
          <Frame height={760}>
            <AspraProvider>
              <StayHarness phase="during" />
            </AspraProvider>
          </Frame>
        </Group>
      </Page>
    )
  },

  floorplan: function FloorPlanSpecimen() {
    const P = useParts()
    function Plan({ current, hasPool, heading }: { current: string | null; hasPool: boolean; heading: number }) {
      const pose = React.useRef<Pose>({ x: -0.3, z: -1.5, heading })
      return <P.FloorPlan pose={pose} current={current} hasPool={hasPool} />
    }
    return (
      <Page>
        <Group title="With a pool, standing at the window" dark>
          <Plan current="window" hasPool heading={0.3} />
        </Group>
        <Group title="No pool, on the terrace" dark>
          <Plan current="terrace" hasPool={false} heading={-0.6} />
        </Group>
        <Group title="Between places (no current spot)" dark>
          <Plan current={null} hasPool heading={1.2} />
        </Group>
      </Page>
    )
  },

  loadingoverlay: function LoadingOverlaySpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Waiting (progress 0), 45%, almost done">
          {[0, 45, 92].map((p) => (
            <Frame key={p} width={280} height={320}>
              <P.LoadingOverlay visible progress={p} />
            </Frame>
          ))}
        </Group>
      </Page>
    )
  },

  touchpointpanel: function TouchpointPanelSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Sleep (bed) and Minibar (bar)">
          <Frame width={400} height={560}>
            <P.TouchpointPanel touchpointId="bed" onClose={noop} />
          </Frame>
          <Frame width={400} height={560}>
            <P.TouchpointPanel touchpointId="bar" onClose={noop} />
          </Frame>
        </Group>
        <Group title="Atmosphere and Breakfast">
          <Frame width={400} height={560}>
            <P.TouchpointPanel touchpointId="atmosphere" onClose={noop} />
          </Frame>
          <Frame width={400} height={560}>
            <P.TouchpointPanel touchpointId="morning" onClose={noop} />
          </Frame>
        </Group>
      </Page>
    )
  },

  uploadzone: function UploadZoneSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="Waiting for a model">
          <Frame width={440} height={560}>
            <div style={{ display: "flex", height: "100%", alignItems: "center", justifyContent: "center" }}>
              <P.UploadZone onFile={noop} />
            </div>
          </Frame>
        </Group>
      </Page>
    )
  },

  viewerheader: function ViewerHeaderSpecimen() {
    const P = useParts()
    return (
      <Page>
        <Group title="With a loaded model and a reset button">
          <Frame width={560} height={72}>
            <P.ViewerHeader fileName="aspra-cave-suite-03.glb" onReset={noop} />
          </Frame>
        </Group>
        <Group title="Before a model is loaded">
          <Frame width={560} height={72}>
            <P.ViewerHeader />
          </Frame>
        </Group>
      </Page>
    )
  },

  "screen-app": function ScreenApp() {
    // The app has no client router: the first screen is the intro, then the "how would you like to start" gate,
    // and AspraApp moves between its screens itself. A trip saved by an earlier visit would skip the gate, so start clean.
    React.useEffect(() => {
      clearSaved()
    }, [])
    return (
      <div style={{ position: "relative", height: "100%", overflow: "auto", transform: "translateZ(0)" }}>
        <AspraApp initialKind={null} />
      </div>
    )
  },
}
