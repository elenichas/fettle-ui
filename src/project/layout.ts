/**
 * The chrome's layout in px, for code that measures (fitting frames, panning clear of a panel). CSS uses the same
 * values as variables (index.css: --sidebar-width, --panel-width, --chrome-gap); keep the two in step.
 */
export const SIDEBAR_WIDTH = 260
/** The gap the floating chrome keeps from the window's edges and from each other. */
export const CHROME_GAP = 12
/** Where the canvas is clear of the open sidebar. */
export const SIDEBAR_EDGE = SIDEBAR_WIDTH + 2 * CHROME_GAP
/** The details panel on the right of the Components canvas. */
export const PANEL_WIDTH = 420
/** Where the canvas is clear of the open details panel. */
export const PANEL_EDGE = PANEL_WIDTH + 2 * CHROME_GAP
