// @ts-nocheck: written by AI from the repo's code, whose types are not visible here (src/projects/repos.d.ts); the canvas checks it by rendering it
/**
 * Sample content for the fix-lab canvas: one entry per component id (see manifest.ts), plus "screen-app" for the
 * whole app. Sample data is taken from the app's screens (explore.tsx, booking.tsx).
 */
import * as React from "react"
import { Route, Routes } from "react-router"
import { Explore } from "@repo/fix-lab/src/screens/explore"
import { Booking } from "@repo/fix-lab/src/screens/booking"
import { Profile } from "@repo/fix-lab/src/screens/profile"
import { useParts } from "./parts"

const noop = () => {}
const tags = ["Sea view", "Pet friendly", "Breakfast included", "Free parking", "Late check-out", "Sauna", "Family rooms"]

const wrap: React.CSSProperties = { padding: 20, display: "flex", flexDirection: "column", gap: 20 }
const row: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }
const col = (w: number): React.CSSProperties => ({ display: "flex", flexDirection: "column", gap: 8, width: w })
const cap: React.CSSProperties = { fontSize: 12, opacity: 0.7 }

function State({ title, width = 360, children, dark }: { title: string; width?: number; children: React.ReactNode; dark?: boolean }) {
  return (
    <div style={col(width)}>
      <span data-canvas-label style={cap}>{title}</span>
      <div style={dark ? { background: "#111", padding: 16 } : undefined}>{children}</div>
    </div>
  )
}

export const specimens: Record<string, () => React.ReactNode> = {
  card: function CardSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <div style={row}>
          <State title="Default" width={320}>
            <P.Card className="flex flex-col gap-4">
              <h2 className="text-base font-semibold text-foreground">Your stay</h2>
              <p className="text-sm text-muted-foreground">Check-in from 3pm. Quiet hours after 10pm.</p>
            </P.Card>
          </State>
          <State title="With border" width={320}>
            <P.Card className="flex flex-col gap-2 border border-border">
              <h2 className="text-base font-semibold text-foreground">House rules</h2>
              <p className="text-sm text-muted-foreground">Check-in from 3pm. Quiet hours after 10pm.</p>
            </P.Card>
          </State>
        </div>
      </div>
    )
  },

  navbar: function NavBarSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <State title="Default" width={360}>
          <P.NavBar />
        </State>
      </div>
    )
  },

  button: function ButtonSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <div style={row}>
          <State title="Primary" width={160}><P.Button onClick={noop}>Reserve</P.Button></State>
          <State title="Secondary" width={160}><P.Button variant="secondary" onClick={noop}>Back</P.Button></State>
          <State title="Primary, disabled" width={160}><P.Button disabled>Reserve</P.Button></State>
          <State title="Secondary, disabled" width={160}><P.Button variant="secondary" disabled>Back</P.Button></State>
        </div>
      </div>
    )
  },

  guestcounter: function GuestCounterSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <State title="Default" width={320}>
          <P.GuestCounter />
        </State>
      </div>
    )
  },

  hero: function HeroSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <div style={row}>
          <State title="Default" width={400}>
            <P.Hero title="Quiet weekends by the sea" place="Cornwall" />
          </State>
          <State title="Long title" width={400}>
            <P.Hero title="Slow mornings and long walks along the Cornish coast" place="St Ives, Cornwall" />
          </State>
        </div>
      </div>
    )
  },

  promobanner: function PromoBannerSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <div style={row}>
          <State title="Default" width={400}>
            <P.PromoBanner text="Book two nights, get the third free until Sunday." />
          </State>
          <State title="Long text" width={400}>
            <P.PromoBanner text="Book two nights, get the third free until Sunday. Free cancellation up to 48 hours before check-in on every stay." />
          </State>
        </div>
      </div>
    )
  },

  roompicker: function RoomPickerSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <div style={row}>
          <State title="Three options" width={360}>
            <P.RoomPicker options={["Double", "Twin", "Suite"]} />
          </State>
          <State title="Two options" width={360}>
            <P.RoomPicker options={["Double", "Twin"]} />
          </State>
        </div>
      </div>
    )
  },

  stattile: function StatTileSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <div style={row}>
          <State title="Default" width={160}><P.StatTile label="Nights" value="3" /></State>
          <State title="Price" width={160}><P.StatTile label="Total" value="£390" /></State>
          <State title="Long label" width={160}><P.StatTile label="Free cancellation until" value="Friday" /></State>
        </div>
      </div>
    )
  },

  staycard: function StayCardSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <div style={row}>
          <State title="Harbour Loft" width={380}><P.StayCard name="Harbour Loft" nights={2} price="£240" /></State>
          <State title="Cliff House" width={380}><P.StayCard name="Cliff House" nights={3} price="£390" /></State>
          <State title="Long name" width={380}><P.StayCard name="The Old Lighthouse Keeper's Cottage" nights={7} price="£1,240" /></State>
        </div>
      </div>
    )
  },

  tagstrip: function TagStripSpecimen() {
    const P = useParts()
    return (
      <div style={wrap}>
        <div style={row}>
          <State title="Overflowing (scrolls)" width={360}><P.TagStrip tags={tags} /></State>
          <State title="Few tags" width={360}><P.TagStrip tags={["Sea view", "Sauna"]} /></State>
        </div>
      </div>
    )
  },

  // The app's root (src/main.tsx) renders its browser router; here the same route table runs in a memory router
  // starting at the first screen.
  "screen-app": function ScreenApp() {
    return (
      <div style={{ height: "100%" }}>
        <Routes>
          <Route path="/" element={<Explore />} />
          <Route path="/booking" element={<Booking />} />
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </div>
    )
  },
}
