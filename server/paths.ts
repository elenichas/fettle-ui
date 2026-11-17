/** Where the canvas keeps things on this machine, and running commands. */
import { execFile } from "node:child_process"
import path from "node:path"
import { promisify } from "node:util"

export const run = promisify(execFile)
export const root = path.resolve(import.meta.dirname, "..")
/** Canvas bookkeeping that is not part of the project (history, applied branches, worktrees). CANVAS_STATE moves it, e.g. for a sandbox. */
export const stateDir = process.env.CANVAS_STATE ? path.resolve(process.env.CANVAS_STATE) : path.join(root, ".canvas")

export const git = async (cwd: string, ...args: string[]) => (await run("git", args, { cwd, timeout: 30_000 })).stdout.trim()
