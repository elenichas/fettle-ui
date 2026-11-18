// @ts-nocheck: written by AI from the repo's code, whose types are not visible here (src/projects/repos.d.ts); the canvas checks it by rendering it
import * as React from "react"
import { useParts } from "./parts"

const PAD = { padding: 20 } as const
const row: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }
const col: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 8 }
const cap: React.CSSProperties = { fontSize: 12, opacity: 0.6 }
const dark: React.CSSProperties = { background: "#0b0d12", padding: 20 }
// Containing box: transform makes position:fixed children resolve against it.
const frame = (w: number, h: number): React.CSSProperties => ({
  position: "relative", width: w, height: h, overflow: "hidden", transform: "translateZ(0)",
})

const Cap = ({ children }: { children: React.ReactNode }) => (
  <div data-canvas-label style={cap}>{children}</div>
)
const State = ({ title, children, bg }: { title: string; children: React.ReactNode; bg?: React.CSSProperties }) => (
  <div style={col}>
    <Cap>{title}</Cap>
    <div style={bg}>{children}</div>
  </div>
)

const photoSrc =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#cfe3e6'/><stop offset='1' stop-color='#8fb4ba'/></linearGradient></defs><rect width='320' height='200' fill='url(#g)'/></svg>`,
  )
const noop = () => {}

export const specimens: Record<string, () => React.ReactNode> = {
  archmark: function ArchMarkSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Default"><P.ArchMark /></State>
        <State title="Large"><P.ArchMark className="size-16" /></State>
        <State title="On dark" bg={{ ...dark, color: "#fff" }}><P.ArchMark /></State>
      </div>
    )
  },

  wordmark: function WordmarkSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Dark tone"><P.Wordmark /></State>
        <State title="Light tone, on dark" bg={dark}><P.Wordmark tone="light" /></State>
      </div>
    )
  },

  iconbutton: function IconButtonSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Default">
          <P.IconButton label="Close" onClick={noop} className="hover:bg-ink/5"><span aria-hidden>✕</span></P.IconButton>
        </State>
        <State title="Bordered">
          <P.IconButton label="More guests" onClick={noop} className="border border-ink/15"><span aria-hidden>+</span></P.IconButton>
        </State>
        <State title="Disabled">
          <P.IconButton label="Fewer guests" disabled className="border border-ink/15 disabled:opacity-35"><span aria-hidden>−</span></P.IconButton>
        </State>
        <State title="On dark" bg={dark}>
          <P.IconButton label="Back" onClick={noop} className="text-white hover:bg-white/10"><span aria-hidden>←</span></P.IconButton>
        </State>
      </div>
    )
  },

  photo: function PhotoSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Rounded, 4:3">
          <P.Photo src={photoSrc} alt="Sea-view suite with a terrace" className="h-40 w-52 rounded-2xl" priority />
        </State>
        <State title="Square">
          <P.Photo src={photoSrc} alt="Courtyard with an arched doorway" className="size-32" />
        </State>
        <State title="Broken source (placeholder wash)">
          <P.Photo src="" alt="Room photo unavailable" className="h-24 w-40" />
        </State>
      </div>
    )
  },

  chip: function ChipSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Unselected"><P.Chip selected={false} onClick={noop}>Sea view</P.Chip></State>
        <State title="Selected"><P.Chip selected onClick={noop}>Sea view</P.Chip></State>
        <State title="Dark, unselected" bg={dark}><P.Chip tone="dark" selected={false} onClick={noop}>Late checkout</P.Chip></State>
        <State title="Dark, selected" bg={dark}><P.Chip tone="dark" selected onClick={noop}>Late checkout</P.Chip></State>
      </div>
    )
  },

  optionrow: function OptionRowSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Radio, unselected">
          <div style={{ width: 340 }}>
            <P.OptionRow selected={false} onClick={noop} title="Garden room" detail="Ground floor, private patio" aside="€320" />
          </div>
        </State>
        <State title="Radio, selected">
          <div style={{ width: 340 }}>
            <P.OptionRow selected onClick={noop} title="Sea suite" detail="Top floor, terrace and sea view" aside="€540" />
          </div>
        </State>
        <State title="Checkbox, unselected">
          <div style={{ width: 340 }}>
            <P.OptionRow role="checkbox" selected={false} onClick={noop} title="Breakfast included" />
          </div>
        </State>
        <State title="Checkbox, selected">
          <div style={{ width: 340 }}>
            <P.OptionRow role="checkbox" selected onClick={noop} title="Airport transfer" detail="Private car, 25 minutes" aside="€60" />
          </div>
        </State>
      </div>
    )
  },

  counter: function CounterSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Middle value">
          <div style={{ width: 320 }}><P.Counter label="Adults" hint="Age 13 or above" value={2} onChange={noop} /></div>
        </State>
        <State title="At minimum">
          <div style={{ width: 320 }}><P.Counter label="Children" hint="Ages 2–12" value={0} onChange={noop} /></div>
        </State>
        <State title="At maximum">
          <div style={{ width: 320 }}><P.Counter label="Rooms" value={4} max={4} min={1} onChange={noop} /></div>
        </State>
      </div>
    )
  },

  segmented: function SegmentedSpecimen() {
    const P = useParts()
    const opts = [
      { id: "photos", label: "Photos" },
      { id: "tour", label: "3D tour" },
      { id: "plan", label: "Floor plan" },
    ]
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Light, first active">
          <div style={{ width: 320 }}><P.Segmented label="Room view" value="photos" options={opts} onChange={noop} /></div>
        </State>
        <State title="Light, last active">
          <div style={{ width: 320 }}><P.Segmented label="Room view" value="plan" options={opts} onChange={noop} /></div>
        </State>
        <State title="On dark" bg={dark}>
          <div style={{ width: 320 }}><P.Segmented tone="dark" label="Room view" value="tour" options={opts} onChange={noop} /></div>
        </State>
      </div>
    )
  },

  flowheader: function FlowHeaderSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Back, title, close, progress">
          <div style={{ width: 380 }}>
            <P.FlowHeader onBack={noop} onClose={noop} title="Your stay" step={1} steps={4} />
          </div>
        </State>
        <State title="Title only">
          <div style={{ width: 380 }}><P.FlowHeader title="Choose a room" /></div>
        </State>
        <State title="On dark" bg={dark}>
          <div style={{ width: 380 }}>
            <P.FlowHeader tone="dark" onBack={noop} onClose={noop} title="Guests" step={2} steps={4} />
          </div>
        </State>
      </div>
    )
  },

  sheet: function SheetSpecimen() {
    const P = useParts()
    return (
      <div style={PAD}>
        <Cap>Open sheet, contained in a phone-sized frame</Cap>
        <div style={frame(420, 560)}>
          <P.Sheet
            open
            onClose={noop}
            title="Guests"
            footer={<P.Button block onClick={noop}>Save</P.Button>}
          >
            <P.Counter label="Adults" hint="Age 13 or above" value={2} onChange={noop} />
            <P.Counter label="Children" hint="Ages 2–12" value={1} onChange={noop} />
          </P.Sheet>
        </div>
      </div>
    )
  },

  sectiontitle: function SectionTitleSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Title only">
          <div style={{ width: 360 }}><P.SectionTitle>Your rooms</P.SectionTitle></div>
        </State>
        <State title="With action">
          <div style={{ width: 360 }}>
            <P.SectionTitle action={<P.TextLink onClick={noop}>See all</P.TextLink>}>Experiences</P.SectionTitle>
          </div>
        </State>
      </div>
    )
  },

  textlink: function TextLinkSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Default"><P.TextLink onClick={noop}>See all</P.TextLink></State>
        <State title="Longer label"><P.TextLink onClick={noop}>Change dates</P.TextLink></State>
      </div>
    )
  },

  fullscreen: function FullScreenSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Light">
          <div style={frame(360, 520)}>
            <P.FullScreen>
              <P.FlowHeader onBack={noop} title="Booking" />
              <div style={{ padding: 20 }}>Review your stay</div>
            </P.FullScreen>
          </div>
        </State>
        <State title="Dark">
          <div style={frame(360, 520)}>
            <P.FullScreen className="bg-obsidian text-white">
              <P.FlowHeader tone="dark" onClose={noop} title="3D tour" />
              <div style={{ padding: 20 }}>Walk through the suite</div>
            </P.FullScreen>
          </div>
        </State>
      </div>
    )
  },

  step: function StepSpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Forward">
          <P.Step id="dates"><div style={{ width: 280 }}>Pick your dates</div></P.Step>
        </State>
        <State title="Backward">
          <P.Step id="guests" dir={-1}><div style={{ width: 280 }}>How many guests?</div></P.Step>
        </State>
      </div>
    )
  },

  ease: function EaseSpecimen() {
    const P = useParts()
    // EASE is a cubic-bezier tuple, not a component; show its values.
    const ease = (P as unknown as { EASE?: readonly number[] }).EASE
    return (
      <div style={{ ...PAD, ...col }}>
        <Cap>Easing curve (cubic-bezier)</Cap>
        <code>cubic-bezier({(ease ?? [0.22, 1, 0.36, 1]).join(", ")})</code>
      </div>
    )
  },

  button: function ButtonSpecimen() {
    const P = useParts()
    const variants = ["primary", "dark", "sulphur", "outline", "ghost", "light"] as const
    return (
      <div style={{ ...PAD, ...col, gap: 20 }}>
        <div style={row}>
          {variants.slice(0, 5).map((v) => (
            <State key={v} title={v}><P.Button variant={v}>Reserve room</P.Button></State>
          ))}
        </div>
        <div style={row}>
          <State title="Small"><P.Button size="sm">Continue</P.Button></State>
          <State title="Medium"><P.Button size="md">Continue</P.Button></State>
          <State title="Large"><P.Button size="lg">Continue</P.Button></State>
          <State title="Disabled"><P.Button disabled>Continue</P.Button></State>
          <State title="On dark, light variant" bg={dark}><P.Button variant="light">Continue</P.Button></State>
        </div>
        <State title="Block">
          <div style={{ width: 340 }}><P.Button block size="lg">Confirm booking</P.Button></div>
        </State>
      </div>
    )
  },

  loadingoverlay: function LoadingOverlaySpecimen() {
    const P = useParts()
    return (
      <div style={{ ...PAD, ...row }}>
        <State title="Starting (no progress)">
          <div style={frame(280, 300)}><P.LoadingOverlay visible progress={0} /></div>
        </State>
        <State title="Loading 64%">
          <div style={frame(280, 300)}><P.LoadingOverlay visible progress={64} /></div>
        </State>
      </div>
    )
  },

  uploadzone: function UploadZoneSpecimen() {
    const P = useParts()
    return (
      <div style={PAD}>
        <Cap>Empty drop zone (error and drag states appear on interaction)</Cap>
        <div style={{ width: 440 }}><P.UploadZone onFile={noop} /></div>
      </div>
    )
  },
}
