import { describe, expect, it } from "vitest"
import type { MapNode, ScreenGraph } from "../map/map"
import { nodesForAddresses } from "./path-overlay"

const node = (id: string, component: string, flow: string, drive: string[] = []): MapNode => ({ id, title: id, kind: "page", kindGuessed: true, component, base: "screen-app", drive, at: [{ flow, screen: id, title: id }] })
const graph: ScreenGraph = {
  nodes: [node("explore", "Explore", "reserve"), node("booking", "Booking", "reserve", ["x"]), node("profile-reserved", "Profile", "reserve", ["x", "y", "z"]), node("profile-tab", "Profile", "browse", ["Profile"])],
  edges: [],
  gaps: [],
  coverage: { traced: 0, total: 0 },
  byScreen: {},
  starts: ["explore"],
}
const screens = [
  { id: "screen-app", route: "/", component: "Explore" },
  { id: "screen-booking", route: "/booking", component: "Booking" },
  { id: "screen-profile", route: "/profile", component: "Profile" },
]

describe("nodesForAddresses", () => {
  it("maps each address to its screen, once in a row, preferring the scenario's flow", () => {
    expect(nodesForAddresses(graph, screens, ["/", "/booking", "/booking", "/profile"], "reserve")).toEqual({ nodes: ["explore", "booking", "profile-reserved"], off: [] })
  })
  it("takes the screen reached in the fewest presses when no flow is given", () => {
    expect(nodesForAddresses(graph, screens, ["/profile"]).nodes).toEqual(["profile-tab"])
  })
  it("lists addresses no screen covers apart", () => {
    expect(nodesForAddresses(graph, screens, ["/", "/help", "/help?x=1"], "reserve")).toEqual({ nodes: ["explore"], off: ["/help", "/help?x=1"] })
  })
})
