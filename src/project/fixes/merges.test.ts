import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { applyMergeVariant, countUses, mergeInDefinition, mergeInUses } from "../../../server/merge"
import { aspectOf, combineClasses, mergeLabel, sampleProps, variantMergeId } from "./merges"

const BUTTON = `type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "dark" | "light" | "outline" | "ghost" | "sulphur"
  size?: "md" | "lg" | "sm"
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex rounded-full",
        size === "lg" && "h-14 px-7 text-[16px]",
        size === "md" && "h-12 px-5 text-[15px]",
        variant === "primary" && "bg-ink text-white hover:bg-obsidian-3",
        variant === "dark" && "bg-obsidian text-white hover:bg-obsidian-2",
        variant === "sulphur" && "bg-sea text-white hover:bg-sea-deep",
        variant === "outline" && "border border-white/80 bg-white/55 text-ink backdrop-blur-md hover:bg-white/85",
        className,
      )}
      {...props}
    />
  )
})
`
const op = { op: "merge-variant" as const, file: "ui.tsx", component: "Button", prop: "variant", from: "dark", into: "sulphur" }

describe("merging two values of a prop", () => {
  it("drops the value from the component: its classes, its place in the type", () => {
    const out = mergeInDefinition(BUTTON, op)
    expect(out).not.toContain(`variant === "dark"`)
    expect(out).toContain(`variant?: "primary" | "light" | "outline" | "ghost" | "sulphur"`)
    expect(out).toContain(`variant === "sulphur" && "bg-sea text-white hover:bg-sea-deep",`)
  })
  it("gives the kept value the merged look, and moves the default when it was the one dropped", () => {
    const out = mergeInDefinition(BUTTON, { ...op, from: "primary", classes: "bg-ink text-white hover:bg-sea-deep" })
    expect(out).toContain(`variant === "sulphur" && "bg-ink text-white hover:bg-sea-deep",`)
    expect(out).toContain(`{ variant = "sulphur", size`)
  })
  it("refuses a component written another way", () => {
    expect(() => mergeInDefinition(`const v = cva("", { variants: { variant: { dark: "x" } } })`, op)).toThrow(/cannot merge it by itself/)
  })
  it("moves every use, plain choices included, and reports the computed ones", () => {
    const uses = `<Button variant="dark">A</Button>\n<Button size="sm" variant={on ? "dark" : "light"} />\n<Button variant={tone}>C</Button>\n<Button>D</Button>\n<ButtonGroup variant="dark" />`
    const r = mergeInUses(uses, op)
    expect(r.text).toContain(`<Button variant="sulphur">A</Button>`)
    expect(r.text).toContain(`variant={on ? "sulphur" : "light"}`)
    expect(r.text).toContain(`<ButtonGroup variant="dark" />`)
    expect(r.changed).toBe(2)
    expect(r.left).toEqual([3])
  })
  it("counts uses per value, the default included, in a checkout", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "merge-"))
    fs.writeFileSync(path.join(dir, "ui.tsx"), BUTTON)
    fs.mkdirSync(path.join(dir, "app"))
    fs.writeFileSync(path.join(dir, "app", "page.tsx"), `import { Button } from "@/ui"\n<Button variant="dark" />\n<Button />\n<Button variant={x ? "outline" : "primary"} />\n<Button variant={tone} />`)
    // a kit's own Button, with the same name: not this one
    fs.writeFileSync(path.join(dir, "app", "kit.tsx"), `import { Button } from "./kit-button"\n<Button variant="dark" />`)
    const c = countUses(dir, "ui.tsx", "Button", "variant")
    expect(c.default).toBe("primary")
    expect(c.counts).toEqual({ dark: 1, primary: 2, outline: 1 })
    expect(c.unknown).toHaveLength(1)
    const done = applyMergeVariant(op, dir)
    expect(done.left).toEqual(["app/page.tsx:5"])
    expect(fs.readFileSync(path.join(dir, "app", "kit.tsx"), "utf8")).toContain(`variant="dark"`)
    expect(fs.readFileSync(path.join(dir, "app", "page.tsx"), "utf8")).toContain(`<Button variant="sulphur" />`)
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe("picking a look from both", () => {
  it("sorts classes by what they do", () => {
    expect(["bg-sea", "text-white", "text-[15px]", "border-white/80", "backdrop-blur-md", "hover:bg-sea-deep", "rounded-full"].map(aspectOf)).toEqual(["fill", "text", null, "border", "effects", "hover", null])
  })
  it("takes each aspect from the side chosen", () => {
    expect(combineClasses("bg-sea text-white hover:bg-sea-deep", "bg-obsidian text-ink border border-white/80", { fill: "from", border: "from" })).toBe("text-white hover:bg-sea-deep bg-obsidian border border-white/80")
  })
  it("names merges and renders duplicates with sample props", () => {
    expect(variantMergeId({ component: "Button", prop: "variant", from: "dark" })).toBe("variant-button-variant-dark")
    expect(mergeLabel({ kind: "variant", component: "Button", file: "", prop: "variant", from: "dark", into: "sulphur", mode: "use", at: "" })).toBe("dark → sulphur")
    expect(sampleProps("{ label: string; value: string; strong?: boolean }")).toEqual({ label: "Label", value: "€ 1,240", strong: false })
  })
})
