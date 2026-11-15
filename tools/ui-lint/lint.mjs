/**
 * Runs @shadcn/lint (https://github.com/shadcn-ui/lint) on a repo, with every rule on, and returns what it found as
 * data. Called by scripts/ui-lint.mjs; lives here so it imports this folder's own packages.
 */
import fs from "node:fs"
import path from "node:path"
import { ESLint } from "eslint"
import { plugin as shadcn } from "@shadcn/lint"
import tsParser from "@typescript-eslint/parser"

export const RULES = ["no-restyle", "no-raw-colors", "no-arbitrary-values", "no-inline-styles", "no-unknown-classes", "require-static-classes"]
export const VERSION = JSON.parse(fs.readFileSync(new URL("./node_modules/@shadcn/lint/package.json", import.meta.url), "utf8")).version

/** dirs: the source folders, relative to the repo. ui: where its shadcn components are imported from ("@/components/ui"). */
export async function lint(repo, { dirs, ui }) {
  const eslint = new ESLint({
    cwd: repo,
    overrideConfigFile: true,
    errorOnUnmatchedPattern: false,
    overrideConfig: [
      {
        files: ["**/*.{jsx,tsx}"],
        languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
        plugins: { shadcn },
        settings: ui ? { shadcn: { ui: [ui] } } : {},
        rules: Object.fromEntries(RULES.map((r) => [`shadcn/${r}`, "warn"])),
      },
      { ignores: ["**/node_modules/**", "**/.next/**", "**/dist/**"] },
    ],
  })
  const results = await eslint.lintFiles(dirs.map((d) => `${d}/**/*.{tsx,jsx}`))
  return results.flatMap((r) =>
    r.messages
      .filter((m) => m.ruleId?.startsWith("shadcn/"))
      .map((m) => ({ file: path.relative(repo, r.filePath), line: m.line, column: m.column, rule: m.ruleId.slice(7), message: m.message, ...(m.suggestions?.[0]?.desc ? { hint: m.suggestions[0].desc } : {}) })),
  )
}
