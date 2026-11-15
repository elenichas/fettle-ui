/**
 * flows.ts as onboarding writes it once some screens could not be reached: the flows as written, and each one kept up
 * to (not including) its first screen that cannot be reached. A flow with no such screen is kept whole; a flow left
 * empty is dropped.
 */
export function pruneFlowsSource(text, failed) {
  return (
    text.replace(/export const flows: Flow\[\] = /, `/** Screens the onboarding check could not reach, left out: ${JSON.stringify(failed)} */\nconst written: Flow[] = `) +
    `\nconst unreachable = new Set(${JSON.stringify(Object.keys(failed))})\nexport const flows: Flow[] = written\n  .map((f) => {\n    const stop = f.screens.findIndex((s) => unreachable.has(\`\${f.id}/\${s.id}\`))\n    return { ...f, screens: stop === -1 ? f.screens : f.screens.slice(0, stop) }\n  })\n  .filter((f) => f.screens.length)\n`
  )
}
