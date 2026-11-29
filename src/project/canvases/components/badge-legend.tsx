/**
 * What the badges on the Components canvas mean: a small widget in the bottom-right corner that opens into a legend.
 * The chips are the canvas's own (BadgeView), so the legend looks exactly like the cards. Whether it is open is
 * remembered in this browser.
 */
import { InTray } from "@/canvas/tray";
import { useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { BadgeView, type BadgeInfo, type Tone } from "./badges";
import { storageKey } from "@/lib/storage";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

/** One badge: its chip, a few words, and the full meaning on hover. */
type Row = {
  b: BadgeInfo;
  short: string;
  /** the merge chip: outlined, says what went into what */ merge?: boolean;
};
const row = (tone: Tone, text: string, short: string, means: string): Row => ({
  b: { tone, text, hint: means },
  short,
});

const GROUPS: Array<{ title: string; rows: Row[] }> = [
  {
    title: "Where it stands",
    rows: [
      row(
        "purple",
        "Changed",
        "not sent",
        "Fixed, edited or decided on the canvas. It waits in Send to repo.",
      ),
      row(
        "purple",
        "Sending",
        "writing",
        "Being written onto the branch you are sending.",
      ),
      row(
        "purple",
        "Sent",
        "PR open",
        "In an open pull request. Merge it there; the canvas notices.",
      ),
      row(
        "purple",
        "Merged",
        "re-checking",
        "In main; the canvas is rescanning it.",
      ),
      row(
        "purple",
        "Not sent",
        "cut off",
        "A send was cut off (the dev server restarted). Send it again.",
      ),
    ],
  },
  {
    title: "Decisions",
    rows: [
      {
        ...row(
          "purple",
          "dark → sulphur",
          "merged",
          "Merged on the canvas: what went → what it went into (two values of a component, or two duplicate components). Hover one on a card for the details.",
        ),
        merge: true,
      },
      row(
        "purple",
        "To remove",
        "next send",
        "Marked for removal: your next Send to repo removes it and its uses.",
      ),
      row(
        "red",
        "Removed",
        "gone",
        "You removed it, and main no longer has it.",
      ),
      row(
        "cyan",
        "New",
        "from main",
        "Arrived with a commit on main; not reviewed yet.",
      ),
    ],
  },
  {
    title: "Checks",
    rows: [
      row("green", "No issues", "all pass", "Checked, and nothing is open."),
      row(
        "red",
        "Broken",
        "won't render",
        "It does not render, so nothing else could be checked.",
      ),
      row(
        "red",
        "2 a11y",
        "accessibility",
        "Accessibility issues (WCAG and best practice), found on the rendered component or in its code, by Fettle's checks or axe-core. Hover for issues, warnings and what to check by eye.",
      ),
      row(
        "blue",
        "3 design",
        "theme, code",
        "Design issues: values off the theme, restyled or hand-written components, inconsistent with its family, missing states. Hover for the split.",
      ),
      row(
        "amber",
        "1 a11y",
        "to look at",
        "Only warnings or things to check by eye in that group: nothing failed outright.",
      ),
      row(
        "grey",
        "Not checked",
        "no data",
        "Nothing could be measured yet, or it cannot render here.",
      ),
    ],
  },
];

const KEY = storageKey("badge-legend");
const readOpen = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

/** At the right end of the canvas's bottom row (canvas/tray.tsx), which keeps it clear of the details panel. */
export function BadgeLegend() {
  const [open, setOpenState] = useState(readOpen);
  const setOpen = (on: boolean) => {
    setOpenState(on);
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {
      // private window: it just is not remembered
    }
  };
  return (
    <InTray end>
      <div className="pointer-events-auto" data-tour="badges">
        {open ? (
          <section
            aria-label="What the badges mean"
            className="bg-background/95 max-h-below-toolbar w-110 max-w-viewport overflow-y-auto rounded-xl border shadow-lg backdrop-blur"
          >
            <header className="flex items-center gap-2 border-b px-4 py-3">
              <Info className="text-muted-foreground size-4" />
              <h2 className="text-sm font-semibold">Badges</h2>
              <span className="text-muted-foreground text-xs">
                Hover one for the full meaning
              </span>
              <Button
                variant="quiet"
                size="icon-compact"
                onClick={() => setOpen(false)}
                aria-label="Close the legend"
                className="ml-auto"
              >
                <ChevronDown className="size-4" />
              </Button>
            </header>
            <div className="divide-y">
              {GROUPS.map((g) => (
                <Group key={g.title} title={g.title}>
                  {g.rows.map((r) => (
                    <Item key={r.b.text} hint={r.b.hint} label={r.short}>
                      {r.merge ? (
                        <Badge variant="merge">{r.b.text}</Badge>
                      ) : (
                        <BadgeView b={r.b} className="text-xs" />
                      )}
                    </Item>
                  ))}
                </Group>
              ))}
              <Group title="Outlines">
                <Item
                  hint="Changed or sent: main does not have it yet"
                  label="not in main"
                >
                  <span
                    className="block h-4 w-7 rounded-xs outline-3 outline-offset-1 outline-pending outline-dotted"
                    aria-hidden
                  />
                </Item>
                <Item
                  hint="The frame shows your change, not the repo's code"
                  label="your change"
                >
                  <span
                    className="block h-4 w-7 rounded-xs border-2 border-primary/60"
                    aria-hidden
                  />
                </Item>
              </Group>
            </div>
          </section>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOpen(true)}
            className="rounded-xl backdrop-blur"
            title="What the badges mean"
          >
            <span className="flex -space-x-0.5" aria-hidden>
              {(
                [
                  "bg-primary",
                  "bg-success",
                  "bg-danger",
                  "bg-info",
                  "bg-muted-foreground/40",
                ] as const
              ).map((c) => (
                <span
                  key={c}
                  className={cn(
                    "ring-background size-2.5 rounded-full ring-2",
                    c,
                  )}
                />
              ))}
            </span>
            Badges
          </Button>
        )}
      </div>
    </InTray>
  );
}

/** One group of the legend: a small heading, then its badges in two columns. */
function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="px-4 py-3">
      <h3 className="text-muted-foreground mb-2 text-2xs font-semibold tracking-wider uppercase">
        {title}
      </h3>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-2">{children}</ul>
    </div>
  );
}

/** A badge and the few words it means; the full meaning is its tooltip. */
function Item({
  hint,
  label,
  children,
}: {
  hint: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-center gap-2" title={hint}>
      <span className="shrink-0">{children}</span>
      <span className="text-muted-foreground truncate text-xs">{label}</span>
    </li>
  );
}
