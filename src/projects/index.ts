import type { Manifest } from "@/project/model/types"
import type { Flow } from "@/project/canvases/flows/flows"
import type { ProjectConfig, Scan, Changes, ProjectSetup, PreviewModule, Project } from "./core"
import { buildProject } from "./core"
export * from "./core"

/**
 * Every project in src/projects/<id>/ that has been scanned: a folder is a project. Adding one needs its config.json,
 * manifest.ts, flows.ts and previews.tsx there, and a scan (npm run scan <id>); nothing here changes.
 */
const configs = import.meta.glob<ProjectConfig>("./*/config.json", { eager: true, import: "default" })
const scans = import.meta.glob<Scan>("./*/scan.json", { eager: true, import: "default" })
const changeSets = import.meta.glob<Changes>("./*/changes.json", { eager: true, import: "default" })
const manifests = import.meta.glob<Manifest>("./*/manifest.ts", { eager: true, import: "manifest" })
const flowSets = import.meta.glob<Flow[]>("./*/flows.ts", { eager: true, import: "flows" })
const previewModules = import.meta.glob<PreviewModule>("./*/previews.tsx")
const setups = import.meta.glob<ProjectSetup>("./*/setup.json", { eager: true, import: "default" })

export const projects: Record<string, Project> = Object.fromEntries(
  Object.entries(configs)
    .map(([file, config]) => [file.split("/")[1], config] as const)
    .filter(([dir]) => scans[`./${dir}/scan.json`] && manifests[`./${dir}/manifest.ts`] && previewModules[`./${dir}/previews.tsx`])
    .map(([dir, config]) => [
      config.id,
      buildProject({
        config,
        scan: scans[`./${dir}/scan.json`],
        changes: changeSets[`./${dir}/changes.json`],
        manifest: manifests[`./${dir}/manifest.ts`],
        flows: flowSets[`./${dir}/flows.ts`],
        setup: setups[`./${dir}/setup.json`],
        previews: previewModules[`./${dir}/previews.tsx`],
      }),
    ]),
)
