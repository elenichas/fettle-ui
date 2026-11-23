# Specs

`fixes.json` is the one description of every kind of problem Fettle finds and what it can do about each: for people
and for agents working in this repo, and for Fettle's own design agent at run time. The code reads it; nothing about
issue types, their actions or how they show is written anywhere else.

SHARED CONTRACT (next phase, 2026-11-23): the spec branch owns `fixes.json`, its schema and its validation. The
agent and editor branches read it. The top-level shape below is fixed; inside it, the spec branch decides.

```jsonc
{
  "version": 1,
  // what can be done about a problem, each once: who does it, whether AI is involved, how it shows in the app
  "actions": [
    { "id": "autofix", "label": "Autofix", "by": "rules", "ai": false /* … */ },
    { "id": "agent", "label": "Ask the agent", "by": "agent", "ai": true /* … */ },
    { "id": "edit", "label": "Edit", "by": "person", "ai": false /* … */ }
    // name, settle, consolidate, check-by-eye …
  ],
  // the kinds of problem: one entry per kind the app knows
  "issueTypes": [
    {
      "id": "text-contrast",
      "group": "a11y",               // broken | a11y | design | logic (src/project/model/finding.ts)
      "subtype": "text-contrast",
      "title": "Text that fails contrast",
      "rules": ["fettle/contrast", "axe/color-contrast"],   // which checks find it, and from which tool
      "actions": [ { "action": "autofix", "when": "…", "policies": ["text-contrast", "translucent-text", "glass-surface"] } /* … */ ]
      // … why, fix, recommended option, display, implementation: decided on the spec branch
    }
  ],
  "policies": [ /* the fix policies and their options (now src/project/fixes/policies.ts) */ ]
}
```

Served at `GET /__canvas/specs` for anything that runs outside the bundle (the design agent's tools).
