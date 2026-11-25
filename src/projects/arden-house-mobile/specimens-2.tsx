// @ts-nocheck: written by AI from the repo's code, whose types are not visible here (src/projects/repos.d.ts); the canvas checks it by rendering it
import * as React from "react"
import { Plus, Heart } from "lucide-react"
import { useParts } from "./parts"

const noop = () => {}

const photoSrc =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#cfe3e6'/><stop offset='1' stop-color='#8fb3b9'/></linearGradient></defs><rect width='160' height='160' fill='url(#g)'/></svg>`,
  )

const Pad = ({ children }: { children: React.ReactNode }) => (
  <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 20 }}>{children}</div>
)
const Cap = ({ children }: { children: React.ReactNode }) => (
  <div data-canvas-label style={{ fontSize: 12, opacity: 0.6, marginBottom: 8 }}>
    {children}
  </div>
)
const Row = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>{children}</div>
)
const State = ({ label, children, dark, width }: { label: string; children: React.ReactNode; dark?: boolean; width?: number }) => (
  <div style={{ width }}>
    <Cap>{label}</Cap>
    <div style={dark ? { background: "#0a0c11", padding: 16, color: "#fff" } : undefined}>{children}</div>
  </div>
)
// Contains position:fixed children so they fill this box instead of the canvas.
const Box = ({ height, children, width = 360 }: { height: number; children: React.ReactNode; width?: number }) => (
  <div style={{ position: "relative", width, height, overflow: "hidden", transform: "translateZ(0)", background: "#f4f1ec" }}>
    {children}
  </div>
)

export const specimens: Record<string, () => React.ReactNode> = {
  archmark: function ArchMarkSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Default">
            <P.ArchMark />
          </State>
          <State label="Large">
            <P.ArchMark className="size-14" />
          </State>
          <State label="On dark" dark>
            <P.ArchMark className="size-14" />
          </State>
        </Row>
      </Pad>
    )
  },

  wordmark: function WordmarkSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Dark tone">
            <P.Wordmark />
          </State>
          <State label="Light tone, on dark" dark>
            <P.Wordmark tone="light" />
          </State>
        </Row>
      </Pad>
    )
  },

  iconbutton: function IconButtonSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Default">
            <P.IconButton label="Favourite" onClick={noop}>
              <Heart className="size-5" />
            </P.IconButton>
          </State>
          <State label="Outlined">
            <P.IconButton label="Add" onClick={noop} className="border border-ink/15">
              <Plus className="size-4" />
            </P.IconButton>
          </State>
          <State label="Disabled">
            <P.IconButton label="Add" disabled className="border border-ink/15 disabled:opacity-35">
              <Plus className="size-4" />
            </P.IconButton>
          </State>
        </Row>
      </Pad>
    )
  },

  photo: function PhotoSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Thumbnail (experience row)">
            <P.Photo src={photoSrc} alt="" className="size-20 shrink-0 rounded-xl" />
          </State>
          <State label="Square">
            <P.Photo src={photoSrc} alt="Spa at Aspra" className="size-24 shrink-0 rounded-xl" priority />
          </State>
          <State label="Filling a box">
            <div style={{ position: "relative", width: 160, height: 120 }}>
              <P.Photo src={photoSrc} alt="Suite at Aspra" className="absolute inset-0 size-full" />
            </div>
          </State>
        </Row>
      </Pad>
    )
  },

  chip: function ChipSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Light, unselected">
            <P.Chip selected={false} onClick={noop}>Spa</P.Chip>
          </State>
          <State label="Light, selected">
            <P.Chip selected onClick={noop}>Spa</P.Chip>
          </State>
          <State label="Dark, unselected" dark>
            <P.Chip tone="dark" selected={false} onClick={noop}>Dinner</P.Chip>
          </State>
          <State label="Dark, selected" dark>
            <P.Chip tone="dark" selected onClick={noop}>Dinner</P.Chip>
          </State>
        </Row>
      </Pad>
    )
  },

  optionrow: function OptionRowSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Radio, unselected" width={340}>
            <P.OptionRow selected={false} onClick={noop} title="Sea view suite" detail="Balcony, king bed, 42 m²" aside="€420" />
          </State>
          <State label="Radio, selected" width={340}>
            <P.OptionRow selected onClick={noop} title="Garden room" detail="Terrace, twin beds, 34 m²" aside="€310" />
          </State>
          <State label="Checkbox, unselected" width={340}>
            <P.OptionRow role="checkbox" selected={false} onClick={noop} title="Airport transfer" detail="Private car, 25 minutes" aside="€60" />
          </State>
          <State label="Checkbox, selected, title only" width={340}>
            <P.OptionRow role="checkbox" selected onClick={noop} title="Late check-out" />
          </State>
        </Row>
      </Pad>
    )
  },

  counter: function CounterSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Middle value" width={320}>
            <P.Counter label="Adults" hint="Ages 13 or above" value={2} min={1} max={6} onChange={noop} />
          </State>
          <State label="At minimum" width={320}>
            <P.Counter label="Children" hint="Ages 2 to 12" value={0} onChange={noop} />
          </State>
          <State label="At maximum" width={320}>
            <P.Counter label="Rooms" value={6} onChange={noop} />
          </State>
        </Row>
      </Pad>
    )
  },

  segmented: function SegmentedSpecimen() {
    const P = useParts()
    const opts = [
      { id: "stay", label: "Stay" },
      { id: "dine", label: "Dine" },
      { id: "spa", label: "Spa" },
    ]
    const [a, setA] = React.useState("stay")
    const [b, setB] = React.useState("dine")
    return (
      <Pad>
        <Row>
          <State label="Light" width={300}>
            <P.Segmented label="Browse by" value={a} options={opts} onChange={setA} />
          </State>
          <State label="Dark" dark width={300}>
            <P.Segmented tone="dark" label="Browse by" value={b} options={opts} onChange={setB} />
          </State>
          <State label="Two options" width={300}>
            <P.Segmented
              label="Currency"
              value="eur"
              options={[
                { id: "eur", label: "EUR" },
                { id: "usd", label: "USD" },
              ]}
              onChange={noop}
            />
          </State>
        </Row>
      </Pad>
    )
  },

  flowheader: function FlowHeaderSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Light, back and close with steps" width={360}>
            <P.FlowHeader onBack={noop} onClose={noop} title="Your stay" step={1} steps={4} />
          </State>
          <State label="Light, title only" width={360}>
            <P.FlowHeader title="Welcome" />
          </State>
          <State label="Dark, first step" dark width={360}>
            <P.FlowHeader tone="dark" onClose={noop} title="Room tour" step={0} steps={3} />
          </State>
        </Row>
      </Pad>
    )
  },

  sheet: function SheetSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Open, with footer">
            <Box height={520}>
              <P.Sheet
                open
                onClose={noop}
                title="Choose dates"
                footer={<P.Button block onClick={noop}>Save dates</P.Button>}
              >
                <P.OptionRow selected onClick={noop} title="Fri 12 – Mon 15 June" detail="3 nights" aside="€1,260" />
                <div style={{ height: 8 }} />
                <P.OptionRow selected={false} onClick={noop} title="Fri 19 – Mon 22 June" detail="3 nights" aside="€1,380" />
              </P.Sheet>
            </Box>
          </State>
          <State label="Open, no footer">
            <Box height={520}>
              <P.Sheet open onClose={noop} title="Guests">
                <P.Counter label="Adults" hint="Ages 13 or above" value={2} min={1} onChange={noop} />
                <P.Counter label="Children" hint="Ages 2 to 12" value={1} onChange={noop} />
              </P.Sheet>
            </Box>
          </State>
        </Row>
      </Pad>
    )
  },

  sectiontitle: function SectionTitleSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Heading only" width={340}>
            <P.SectionTitle>Your experiences</P.SectionTitle>
          </State>
          <State label="With action" width={340}>
            <P.SectionTitle action={<P.TextLink onClick={noop}>See all</P.TextLink>}>Dining</P.SectionTitle>
          </State>
        </Row>
      </Pad>
    )
  },

  textlink: function TextLinkSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Default">
            <P.TextLink onClick={noop}>See all</P.TextLink>
          </State>
          <State label="Longer label">
            <P.TextLink onClick={noop}>Change dates</P.TextLink>
          </State>
        </Row>
      </Pad>
    )
  },

  fullscreen: function FullScreenSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Light">
            <Box height={480}>
              <P.FullScreen>
                <P.FlowHeader onClose={noop} title="Your stay" />
                <div style={{ padding: 20 }}>
                  <P.SectionTitle>Welcome to Aspra</P.SectionTitle>
                </div>
              </P.FullScreen>
            </Box>
          </State>
          <State label="Dark">
            <Box height={480}>
              <P.FullScreen className="bg-obsidian text-white">
                <P.FlowHeader tone="dark" onClose={noop} title="Room tour" />
                <div style={{ padding: 20 }}>
                  <P.Wordmark tone="light" />
                </div>
              </P.FullScreen>
            </Box>
          </State>
        </Row>
      </Pad>
    )
  },

  step: function StepSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Forward" width={320}>
            <P.Step id="dates" dir={1}>
              <P.SectionTitle>When are you staying?</P.SectionTitle>
              <P.OptionRow selected onClick={noop} title="Fri 12 – Mon 15 June" detail="3 nights" />
            </P.Step>
          </State>
          <State label="Backward" width={320}>
            <P.Step id="guests" dir={-1}>
              <P.SectionTitle>Who is coming?</P.SectionTitle>
              <P.Counter label="Adults" value={2} min={1} onChange={noop} />
            </P.Step>
          </State>
        </Row>
      </Pad>
    )
  },

  ease: function EaseSpecimen() {
    const P = useParts()
    // EASE is a constant (cubic-bezier control points), not a visual component; show its value.
    return (
      <Pad>
        <State label="EASE (cubic-bezier)">
          <code>cubic-bezier({(P.EASE as readonly number[]).join(", ")})</code>
        </State>
      </Pad>
    )
  },

  button: function ButtonSpecimen() {
    const P = useParts()
    const variants = ["primary", "dark", "light", "outline", "ghost", "sulphur"] as const
    return (
      <Pad>
        <Cap>Variants (md)</Cap>
        <Row>
          {variants.map((v) => (
            <State key={v} label={v} dark={v === "light" || v === "outline"}>
              <P.Button variant={v} onClick={noop}>Book your stay</P.Button>
            </State>
          ))}
        </Row>
        <Cap>Sizes</Cap>
        <Row>
          <P.Button size="sm" onClick={noop}>Details</P.Button>
          <P.Button size="md" onClick={noop}>Continue</P.Button>
          <P.Button size="lg" onClick={noop}>Confirm booking</P.Button>
        </Row>
        <Cap>Disabled and block</Cap>
        <Row>
          <P.Button disabled>Continue</P.Button>
          <div style={{ width: 320 }}>
            <P.Button block variant="sulphur" onClick={noop}>Reserve</P.Button>
          </div>
        </Row>
      </Pad>
    )
  },

  loadingoverlay: function LoadingOverlaySpecimen() {
    const P = useParts()
    return (
      <Pad>
        <Row>
          <State label="Waiting (no progress)">
            <Box height={280} width={320}>
              <P.LoadingOverlay visible progress={0} />
            </Box>
          </State>
          <State label="Loading 62%">
            <Box height={280} width={320}>
              <P.LoadingOverlay visible progress={62} />
            </Box>
          </State>
        </Row>
      </Pad>
    )
  },

  uploadzone: function UploadZoneSpecimen() {
    const P = useParts()
    return (
      <Pad>
        <State label="Idle" width={420}>
          <P.UploadZone onFile={noop} />
        </State>
      </Pad>
    )
  },
}
