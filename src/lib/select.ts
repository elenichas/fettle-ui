/**
 * shadcn's Select (Radix) cannot have an item whose value is "", which the canvas uses for "any" and "none". These map
 * between the two: the item for "" has the value ANY.
 */
export const ANY = "__any__"
export const toSelect = (v: string | number | null | undefined) => (v === "" || v == null ? ANY : String(v))
export const fromSelect = (v: string) => (v === ANY ? "" : v)
