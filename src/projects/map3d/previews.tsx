/**
 * Preview renderers for the map3d canvas. Each key matches an entry id in manifest.ts.
 * Components come from the scanned repo as they are; only the sample content is chosen here.
 */
import "./preview.css"
import * as React from "react"
import { ChevronLeft, ChevronRight, Download } from "lucide-react"
import { Button, NextButton, PrevButton } from "@repo/map3d/src/components/button/BottomButton"
import { NavButton, TopNav } from "@repo/map3d/src/components/nav/TopNav"
import { Title } from "@repo/map3d/src/components/text/Title"
import { Description } from "@repo/map3d/src/components/text/Description"
import { Row } from "@repo/map3d/src/components/flex/Row"
import { Column } from "@repo/map3d/src/components/flex/Column"
import { Modal } from "@repo/map3d/src/components/modal/Modal"
import { FullscreenModal } from "@repo/map3d/src/components/FullscreenModal"
import { MapComponent } from "@repo/map3d/src/components/map/SelectMap"
import { BuildingHeights } from "@repo/map3d/src/components/map/Processing"
import * as colors from "@repo/map3d/src/theme/color"
import App from "@repo/map3d/src/ui/App"

/* ─── parts: the shared components specimens use; a draft fix can replace any of them ─── */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const parts: Record<string, React.ComponentType<any>> = { Button, NextButton, PrevButton, NavButton, TopNav, Title, Description, Row, Column, Modal, FullscreenModal, MapComponent, BuildingHeights }
export const Parts = React.createContext(parts)
const useParts = () => React.useContext(Parts)

/** Lazy loaders for every component file, for components from main that no specimen covers yet. */
export const modules = import.meta.glob<Record<string, unknown>>(["@repo/map3d/src/components/**/*.tsx", "@repo/map3d/src/ui/**/*.tsx"])

export function AutoFrame({ children }: { children: React.ReactNode }) {
  return <div style={{ padding: 20, minHeight: "100%", boxSizing: "border-box", background: "#f4f6f8" }}>{children}</div>
}

const label = (text: string) => <div style={{ font: "12px ui-monospace, monospace", color: "#4b5563", margin: "14px 0 6px" }}>{text}</div>
/** The bottom buttons are pinned to the window: give them a box of their own to sit in. */
const Stage = ({ children, h = 96 }: { children: React.ReactNode; h?: number }) => (
  <div style={{ position: "relative", height: h, borderRadius: 10, background: "linear-gradient(135deg,#dfe7ee,#eef2f6)", overflow: "hidden", transform: "translateZ(0)" }}>{children}</div>
)
const icon = { width: 14, height: 14 }

const sampleBuildings = [
  { id: 4251, tags: { building: "yes", height: "18", name: "Pier 17" }, geometry: [{ lat: 40.70589, lng: -74.00174 }, { lat: 40.70602, lng: -74.00133 }] },
  { id: 4252, tags: { building: "apartments" }, geometry: [{ lat: 40.70611, lng: -74.00201 }] },
]

const specimens: Record<string, () => React.ReactNode> = {
  tokens: () => (
    <AutoFrame>
      <Row gap="12px">
        {Object.entries(colors).map(([name, value]) => (
          <div key={name} style={{ width: 110 }}>
            <div style={{ height: 56, borderRadius: 8, background: String(value), border: "1px solid #0001" }} />
            <div style={{ font: "11px ui-monospace, monospace", marginTop: 6, color: "#333" }}>{name}</div>
            <div style={{ font: "11px ui-monospace, monospace", color: "#666" }}>{String(value)}</div>
          </div>
        ))}
      </Row>
    </AutoFrame>
  ),
  "next-button": function NextSpec() {
    const P = useParts()
    return (
      <AutoFrame>
        {label("enabled")}
        <Stage>
          <P.NextButton isShow onClick={() => {}}>
            Next Step <ChevronRight style={icon} />
          </P.NextButton>
        </Stage>
        {label("disabled (no area chosen yet)")}
        <Stage>
          <P.NextButton isShow disabled>
            Next Step <ChevronRight style={icon} />
          </P.NextButton>
        </Stage>
      </AutoFrame>
    )
  },
  "prev-button": function PrevSpec() {
    const P = useParts()
    return (
      <AutoFrame>
        <Stage>
          <P.PrevButton isShow onClick={() => {}}>
            <ChevronLeft style={icon} /> Prev Step
          </P.PrevButton>
        </Stage>
      </AutoFrame>
    )
  },
  button: function ButtonSpec() {
    const P = useParts()
    return (
      <AutoFrame>
        <Column gap="0.5rem">
          {label("in a modal")}
          <P.Button isShow onClick={() => {}}>
            GLB Download <Download style={icon} />
          </P.Button>
          {label("disabled")}
          <P.Button isShow disabled>
            Next Step <ChevronRight style={icon} />
          </P.Button>
        </Column>
      </AutoFrame>
    )
  },
  "nav-button": function NavSpec() {
    const P = useParts()
    return (
      <AutoFrame>
        <Row gap="0.5rem">
          <P.NavButton isShow>GitHub</P.NavButton>
          <P.NavButton isShow>Options</P.NavButton>
          <P.NavButton isShow>Car Mode</P.NavButton>
        </Row>
      </AutoFrame>
    )
  },
  title: function TitleSpec() {
    const P = useParts()
    return (
      <AutoFrame>
        <P.Title>Generate 3d map</P.Title>
      </AutoFrame>
    )
  },
  description: function DescSpec() {
    const P = useParts()
    return (
      <AutoFrame>
        <P.Description>Tools to create 3D maps based on maps and export them in GLB format</P.Description>
      </AutoFrame>
    )
  },
  row: function RowSpec() {
    const P = useParts()
    const box = (t: string) => <div style={{ padding: 10, background: "#fff", borderRadius: 6, font: "13px system-ui" }}>{t}</div>
    return (
      <AutoFrame>
        <P.Row gap="0.5rem">{["One", "Two", "Three"].map(box)}</P.Row>
      </AutoFrame>
    )
  },
  column: function ColumnSpec() {
    const P = useParts()
    const box = (t: string) => <div style={{ padding: 10, background: "#fff", borderRadius: 6, font: "13px system-ui" }}>{t}</div>
    return (
      <AutoFrame>
        <P.Column gap="0.5rem">{["One", "Two", "Three"].map(box)}</P.Column>
      </AutoFrame>
    )
  },
  modal: function ModalSpec() {
    const P = useParts()
    return (
      <div style={{ height: "100%", background: "#dfe7ee" }}>
        <P.Modal isOpen onClose={() => {}}>
          <P.Column gap="0.5rem">
            <P.Title>The area is too big </P.Title>
            <P.Description>Do you want to proceed?</P.Description>
            <P.Button isShow onClick={() => {}}>
              Next Step <ChevronRight style={icon} />
            </P.Button>
          </P.Column>
        </P.Modal>
      </div>
    )
  },
  "fullscreen-modal": function FullSpec() {
    const P = useParts()
    return (
      <div style={{ height: "100%", background: "linear-gradient(135deg,#9fb6c8,#dfe7ee)" }}>
        <P.FullscreenModal isOpen>
          <P.Column gap="0.5rem">
            <P.Title>Processing</P.Title>
            <P.Description>Click Next Step to fetch building information.</P.Description>
          </P.Column>
        </P.FullscreenModal>
      </div>
    )
  },
  "top-nav": function NavBarSpec() {
    const P = useParts()
    return (
      <div style={{ height: 120, background: "linear-gradient(135deg,#9fb6c8,#dfe7ee)" }}>
        <P.TopNav step={1} />
      </div>
    )
  },
  map: function MapSpec() {
    const P = useParts()
    return (
      <AutoFrame>
        <P.MapComponent onDone={() => {}} onRemove={() => {}} />
      </AutoFrame>
    )
  },
  "building-heights": function BuildingsSpec() {
    const P = useParts()
    return (
      <AutoFrame>
        <div style={{ height: 420, position: "relative" }}>
          <P.BuildingHeights buildings={sampleBuildings} loading={false} />
        </div>
      </AutoFrame>
    )
  },
  "screen-app": () => <App />,
  "drift-buttons": function DriftSpec() {
    const P = useParts()
    return (
      <AutoFrame>
        {label("NextButton · PrevButton (pinned)")}
        <Stage>
          <P.PrevButton isShow>
            <ChevronLeft style={icon} /> Prev Step
          </P.PrevButton>
          <P.NextButton isShow>
            Next Step <ChevronRight style={icon} />
          </P.NextButton>
        </Stage>
        {label("Button · NavButton")}
        <P.Row gap="0.5rem">
          <P.Button isShow>GLB Download</P.Button>
          <P.NavButton isShow>Options</P.NavButton>
        </P.Row>
      </AutoFrame>
    )
  },
}

/** Each specimen renders as a component of its own, so it can use hooks (the parts context). */
export const previews: Record<string, () => React.ReactNode> = Object.fromEntries(Object.entries(specimens).map(([id, Spec]) => [id, () => React.createElement(Spec as React.FC)]))
