/**
 * Stand-in for src/three/Space.tsx on the canvas: the real one is a full-window react-three-fiber scene of the
 * chosen area. It is out of scope for a component review, and flows never reach the 3D step (it needs the
 * Overpass API), so the canvas shows nothing behind the panels instead.
 */
export function Space() {
  return <div style={{ position: "fixed", inset: 0, background: "#eef1f5" }} aria-hidden />
}
export function Export() {
  return null
}
