/**
 * Draft fix for SuitePrefs.
 * Copied from components/aspra/shared.tsx:120. Edit it here: the canvas shows it next to the current version
 * and runs the same accessibility checks on both. Approve it to hand it to an agent.
 */
import * as React from "react"
import { ChevronDown, Minus, Plus, Thermometer } from "lucide-react"
import { cn } from "@repo/arden-house-mobile/lib/utils"
import {
  dietOptions,
  extras,
  fridgeOptions,
  bedOptions,
  linenOptions,
  curtainOptions,
  welcomeOptions,
  terraceOptions,
  flowerOptions,
  interests,
  occasionOptions,
  paceOptions,
  pillowOptions,
  scentOptions,
  euro,
  type ExtraId,
  type Prefs,
} from "@repo/arden-house-mobile/components/aspra/data"
import { Chip, IconButton, OptionRow, Segmented } from "@repo/arden-house-mobile/components/aspra/ui"

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="mb-7">
      <legend className="mb-1 text-base font-semibold text-ink">{label}</legend>
      {hint && <p className="mb-3 text-sm leading-snug text-ink-3">{hint}</p>}
      {!hint && <div className="mb-3" />}
      {children}
    </fieldset>
  )
}

export function SuitePrefs({
  prefs,
  onChange,
  compact = false,
}: {
  prefs: Prefs
  onChange: (p: Partial<Prefs>) => void
  /** Show bed, pillows and temperature first, and keep the rest behind "More choices". */
  compact?: boolean
}) {
  const [more, setMore] = React.useState(!compact)
  const temperature = (
      <Field label="Room temperature on arrival">
        <div className="flex items-center justify-between rounded-xl glass px-4 py-2">
          <span className="flex items-center gap-2 text-base text-ink-2">
            <Thermometer className="size-4" aria-hidden /> Set to
          </span>
          <div className="flex items-center gap-3">
            <IconButton
              label="Cooler"
              disabled={prefs.temperature <= 18}
              onClick={() => onChange({ temperature: prefs.temperature - 1 })}
              className="size-11 border border-ink/15 disabled:opacity-35"
            >
              <Minus className="size-4" />
            </IconButton>
            <output aria-live="polite" className="w-12 text-center text-lg font-semibold tabular-nums">
              {prefs.temperature}°C
            </output>
            <IconButton
              label="Warmer"
              disabled={prefs.temperature >= 26}
              onClick={() => onChange({ temperature: prefs.temperature + 1 })}
              className="size-11 border border-ink/15 disabled:opacity-35"
            >
              <Plus className="size-4" />
            </IconButton>
          </div>
        </div>
      </Field>
  )
  return (
    <div>
      <Field label="Bed">
        <div className="flex flex-wrap gap-2">
          {bedOptions.map((o) => (
            <Chip key={o.id} selected={prefs.bed === o.id} onClick={() => onChange({ bed: o.id })}>
              {o.label}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="Pillows">
        <div className="flex flex-wrap gap-2">
          {pillowOptions.map((o) => (
            <Chip key={o.id} selected={prefs.pillow === o.id} onClick={() => onChange({ pillow: o.id })}>
              {o.label}
            </Chip>
          ))}
        </div>
      </Field>

      {temperature}

      {!more && (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setMore(true)}
          className="mb-7 flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl glass px-4 py-3 text-left disabled:cursor-not-allowed disabled:text-ink-3 disabled:opacity-70"
        >
          <span>
            <span className="block text-base font-medium text-ink">More choices</span>
            <span className="block text-sm text-ink-3">Linen, scent, flowers, curtains, terrace, table, fridge and notes</span>
          </span>
          <ChevronDown className="size-5 shrink-0 text-ink-3" aria-hidden />
        </button>
      )}

      {more && (
        <>
      <Field label="Bed linen">
        <div className="flex flex-wrap gap-2">
          {linenOptions.map((o) => (
            <Chip key={o.id} selected={prefs.linen === o.id} onClick={() => onChange({ linen: o.id })}>
              <span className="size-3.5 rounded-full border border-ink/20" style={{ background: o.swatch }} aria-hidden />
              {o.label}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="Room scent" hint="Distilled on the island by Mélissa in Pollonia.">
        <div className="flex flex-wrap gap-2">
          {scentOptions.map((o) => (
            <Chip key={o.id} selected={prefs.scent === o.id} onClick={() => onChange({ scent: o.id })}>
              {o.label}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="Flowers">
        <div className="flex flex-wrap gap-2">
          {flowerOptions.map((o) => (
            <Chip key={o.id} selected={prefs.flowers === o.id} onClick={() => onChange({ flowers: o.id })}>
              {o.label}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="Curtains when you arrive">
        <div className="flex flex-wrap gap-2">
          {curtainOptions.map((o) => (
            <Chip key={o.id} selected={prefs.curtains === o.id} onClick={() => onChange({ curtains: o.id })}>
              {o.label}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="On the terrace">
        <div className="flex flex-wrap gap-2">
          {terraceOptions.map((o) => (
            <Chip key={o.id} selected={(prefs.terrace ?? "loungers") === o.id} onClick={() => onChange({ terrace: o.id })}>
              {o.label}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="On the table">
        <div className="flex flex-wrap gap-2">
          {welcomeOptions.map((o) => (
            <Chip key={o.id} selected={prefs.welcome === o.id} onClick={() => onChange({ welcome: o.id })}>
              {o.label}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="Fridge">
        <div className="flex flex-wrap gap-2">
          {fridgeOptions.map((o) => (
            <Chip key={o.id} selected={prefs.fridge === o.id} onClick={() => onChange({ fridge: o.id })}>
              {o.label}
            </Chip>
          ))}
        </div>
      </Field>

      <Field label="Anything else" hint="Allergies, a surprise, a habit we should know.">
        <textarea aria-label="For example, oat milk with coffee"
          value={prefs.note}
          onChange={(e) => onChange({ note: e.target.value })}
          rows={3}
          placeholder="For example, oat milk with coffee"
          className="w-full resize-none rounded-xl glass px-4 py-3 text-base text-ink placeholder:text-ink-3 focus:border-sea focus:outline-none"
        />
      </Field>
        </>
      )}
    </div>
  )
}

/** Components this draft replaces in the canvas preview. */
export const parts = { SuitePrefs }
