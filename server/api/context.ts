/** What every route of the canvas API is given: the projects, the shared state, and the request. */
import type { IncomingMessage, ServerResponse } from "node:http"
import type { ViteDevServer } from "vite"
import type { AutofixJob } from "../ai.ts"
import type { LoadedProject } from "../projects.ts"
import type { RepoStatus } from "../repo-status.ts"

export type ApiContext = {
  projects: LoadedProject[]
  /** What the watcher knows about each repo. */
  status: Record<string, RepoStatus>
  /** AI fix jobs, by "<project>/<entry>", kept on disk through restarts. */
  jobs: Record<string, AutofixJob>
  saveJobs: () => void
  /** Checks every repo now (fetch, pull, rescan). */
  checkAll: (server: ViteDevServer) => Promise<unknown>
}

export type ApiRequest = { req: IncomingMessage; res: ServerResponse; url: URL; server: ViteDevServer; send: (code: number, body: unknown) => void }
/** Routes by path (under /__canvas). A route that does not answer (another method) ends in a 404. */
export type Routes = Record<string, (r: ApiRequest) => unknown>
