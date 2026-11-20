/**
 * Runs a study: starts the app, checks it loads, then sends each agent (a Claude Code CLI run shut in by lockdown.ts)
 * to use it through the screen server. The harness, not the prompt, holds the budget and the persona's patience, logs
 * every action with its think-aloud and a screenshot, and runs the verifier when each agent stops.
 *
 * A run is kept in <state>/studies/runs/<project>/<run id>/: run.json and shots/*.jpg.
 */
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { Browser } from "playwright-core"
import { type AgentEnd, type AgentRun, type AgentSpec, type Step, type StudyRun, agentLabel, costOf, estimate, outcomeOf } from "../../src/project/canvases/studies/run.ts"
import type { Scenario } from "../../src/project/canvases/studies/scenario.ts"
import { loggedAi } from "../ai.ts"
import type { LoadedProject } from "../projects.ts"
import { type AppSettings, type RunningApp, SetupError, startApp } from "./app.ts"
import { FIRST_PROMPT, agentArgs, agentEnv, checkInit, mcpConfig, systemPrompt } from "./lockdown.ts"
import { type Content, type ToolResult, startScreenServer } from "./mcp.ts"
import { Screen, hashOf, openBrowser } from "./screen.ts"
import { checkCall, screenTools } from "./tools.ts"
import { verify } from "./verifier.ts"

const VIEWPORT = { width: 1024, height: 768 }
/** Seconds an agent may take in all, and after it stops, for its process to finish on its own. */
const AGENT_TIMEOUT_MS = Number(process.env.CANVAS_STUDY_AGENT_TIMEOUT_MS ?? 15 * 60_000)
const GRACE_MS = 20_000

export type StudyOptions = {
  project: LoadedProject
  scenario: Scenario
  settings: AppSettings
  agents: AgentSpec[]
  concurrency: number
  claudeBin: string
  /** The run's folder. */
  dir: string
  onChange: (run: StudyRun) => void
}

export function newRun(o: { id: string; project: string; scenario: Scenario; source: StudyRun["source"]; agents: AgentSpec[]; concurrency: number }): StudyRun {
  return {
    id: o.id,
    project: o.project,
    scenario: o.scenario,
    source: o.source,
    startedAt: new Date().toISOString(),
    state: "starting",
    agents: o.agents.map((a) => ({ ...a, state: "queued", steps: [], actions: 0 })),
    concurrency: o.concurrency,
    estimate: estimate(o.agents, o.scenario.budget, VIEWPORT, o.concurrency),
    viewport: VIEWPORT,
  }
}

export function runStudy(run: StudyRun, o: StudyOptions) {
  fs.mkdirSync(path.join(o.dir, "shots"), { recursive: true })
  let timer: ReturnType<typeof setTimeout> | undefined
  const save = (now = false) => {
    const write = () => {
      timer = undefined
      const tmp = path.join(o.dir, `run.json.${process.pid}.tmp`)
      fs.writeFileSync(tmp, JSON.stringify(run, null, 2))
      fs.renameSync(tmp, path.join(o.dir, "run.json"))
      o.onChange(run)
    }
    if (now) {
      clearTimeout(timer)
      return write()
    }
    timer ??= setTimeout(write, 250)
  }
  const stoppers = new Set<() => void>()
  let stopped = false
  const stop = () => {
    stopped = true
    for (const s of stoppers) s()
  }

  const done = (async () => {
    save(true)
    let app: RunningApp | undefined
    let browser: Browser | undefined
    let screens: Awaited<ReturnType<typeof startScreenServer>> | undefined
    const failSetup = (detail: string) => {
      run.state = "setup-failed"
      run.setup = { ok: false, detail }
      for (const a of run.agents) Object.assign(a, { state: "finished", outcome: "setup", note: "The app could not be tested." })
    }
    try {
      run.step = "Starting the app"
      save()
      app = await startApp(o.project, o.settings, (step) => ((run.step = step), save()))
      run.where = o.settings.source === "link" ? o.settings.link : app.baseUrl
      run.commit = app.commit
      run.step = "Checking the start page loads"
      save()
      browser = await openBrowser()
      // the setup check: the start page loads and shows something, before any agent goes
      const { screen, status } = await Screen.open(browser, app.baseUrl, o.scenario.start, VIEWPORT, app.headers)
      const text = (await screen.probe().text()).trim()
      const any = await screen.probe().visible("body *")
      await screen.close()
      if (status >= 400) throw new SetupError(`The start page ${o.scenario.start} answered ${status}.`)
      if (!text && !any) throw new SetupError(`The start page ${o.scenario.start} loaded, but shows nothing.`)
      run.setup = { ok: true, detail: `${o.scenario.start} loads (${status || "ok"}).` }
      if (stopped) throw new SetupError("Stopped before the agents started.")
      screens = await startScreenServer()
      run.state = "running"
      run.step = undefined
      save()
      // the agents, a few at a time
      const queue = [...run.agents]
      const worker = async () => {
        for (let a = queue.shift(); a; a = queue.shift()) await runAgent(a, { ...o, app: app!, browser: browser!, screens: screens!, run, save, stoppers, isStopped: () => stopped })
      }
      await Promise.all(Array.from({ length: Math.max(1, Math.min(o.concurrency, run.agents.length)) }, worker))
      run.state = stopped ? "stopped" : "finished"
    } catch (e) {
      if (e instanceof SetupError) failSetup(e.message)
      else failSetup(`Fettle could not run the study: ${String((e as Error).message ?? e)}`)
    } finally {
      run.step = undefined
      run.endedAt = new Date().toISOString()
      await screens?.close().catch(() => {})
      await browser?.close().catch(() => {})
      await app?.stop().catch(() => {})
      save(true)
    }
    return run
  })()
  return { stop, done }
}

type AgentCtx = StudyOptions & {
  app: RunningApp
  browser: Browser
  screens: Awaited<ReturnType<typeof startScreenServer>>
  run: StudyRun
  save: (now?: boolean) => void
  stoppers: Set<() => void>
  isStopped: () => boolean
}

async function runAgent(a: AgentRun, c: AgentCtx) {
  if (c.isStopped()) return Object.assign(a, { state: "finished", ended: "stopped", outcome: "setup", note: "Stopped before it started." })
  const started = Date.now()
  a.state = "running"
  a.startedAt = new Date(started).toISOString()
  c.save()
  const s = c.scenario
  const { screen } = await Screen.open(c.browser, c.app.baseUrl, s.start, VIEWPORT, c.app.headers)
  let ended: AgentEnd | null = null
  let lastHash = ""
  let lastAddress = screen.address()
  let unchanged = 0
  let calls = 0
  let screenshots = 0
  let lockdownOk = false
  let child: ChildProcess | null = null
  let verified: Promise<void> = Promise.resolve()

  const shotFile = (n: number) => `${a.id}-${String(n).padStart(3, "0")}.jpg`
  const take = async (n: number) => {
    const buf = await screen.shot()
    fs.writeFileSync(path.join(c.dir, "shots", shotFile(n)), buf)
    return buf
  }
  const record = (step: Omit<Step, "n" | "at" | "ms" | "url"> & { url?: string }) => {
    const full: Step = { n: a.steps.length + 1, at: new Date().toISOString(), ms: Date.now() - started, url: screen.address(), ...step }
    a.steps.push(full)
    c.save()
    return full
  }
  const end = (why: AgentEnd, said?: string) => {
    if (ended) return
    ended = why
    a.ended = why
    if (said) a.said = said
    a.endedAt = new Date().toISOString()
    // the page as it is now, before anything else can change it
    verified = verify(s.doneWhen, screen.probe()).then((v) => {
      a.verify = v
      Object.assign(a, outcomeOf(why, why === "error" || why === "lockdown" ? undefined : v))
      c.save()
    })
    // give the agent a moment to stop on its own (so Claude Code reports the cost), then stop it
    setTimeout(() => kill(child), GRACE_MS).unref()
  }
  const kill = (p: ChildProcess | null) => {
    if (p && p.exitCode === null) p.kill("SIGTERM")
  }
  const stopThis = () => (end("stopped"), kill(child))
  c.stoppers.add(stopThis)

  const image = (buf: Buffer, text: string): ToolResult => {
    const content: Content[] = [{ type: "image", data: buf.toString("base64"), mimeType: "image/jpeg" }, { type: "text", text }]
    return { content }
  }
  const over = (): ToolResult => ({ content: [{ type: "text", text: "The study is over. Stop now: do not call any more tools." }], isError: true })

  const session = {
    tools: screenTools(VIEWPORT),
    call: async (name: string, args: unknown): Promise<ToolResult> => {
      if (ended) return over()
      if (!lockdownOk) return { content: [{ type: "text", text: "The screen is not ready yet." }], isError: true }
      calls++
      if (calls > s.budget * 3 + 10) {
        end("budget")
        return over()
      }
      const call = checkCall(name, args, VIEWPORT)
      const tool = (name.replace(/^mcp__\w+__/, "") as Step["tool"]) || "screenshot"
      if ("refused" in call) {
        record({ tool, args: {}, refused: call.refused })
        return { content: [{ type: "text", text: call.refused }], isError: true }
      }
      if (call.tool === "screenshot") {
        screenshots++
        if (screenshots > s.budget + 5) {
          end("budget")
          return over()
        }
        const n = a.steps.length + 1
        const buf = await take(n)
        lastHash = hashOf(buf)
        lastAddress = screen.address()
        record({ tool: "screenshot", args: {}, shot: shotFile(n) })
        return image(buf, `Address: ${screen.address()}`)
      }
      if (call.tool === "done" || call.tool === "give_up") {
        const said = call.tool === "done" ? call.summary : call.reason
        record({ tool: call.tool, args: {}, said })
        end(call.tool, said)
        return { content: [{ type: "text", text: "Thank you. The study is over." }] }
      }
      // an action: what was on the screen before it, to tell whether it changed anything
      if (!lastHash) lastHash = hashOf(await screen.shot())
      const hit = call.tool === "click" ? await screen.hitAt(call.x, call.y) : undefined
      await screen.act(call)
      const n = a.steps.length + 1
      const buf = await take(n)
      const h = hashOf(buf)
      const changed = h !== lastHash || screen.address() !== lastAddress
      lastHash = h
      lastAddress = screen.address()
      const { think, tool: t, ...rest } = call
      record({ tool: t, args: rest as Record<string, string | number>, think, shot: shotFile(n), changed, hit })
      a.actions++
      unchanged = changed ? 0 : unchanged + 1
      let note = ""
      if (unchanged >= s.patience) {
        end("patience")
        note = `\nNothing has changed for ${unchanged} tries in a row: as this person, you have run out of patience. The study is over.`
      } else if (a.actions >= s.budget) {
        end("budget")
        note = "\nThat was your last action: the study is over."
      } else note = `\nActions left: ${s.budget - a.actions}.`
      return image(buf, `Address: ${screen.address()}${changed ? "" : "\nThe screen did not change."}${note}`)
    },
  }
  const { url, remove } = c.screens.add(session)

  // the agent's own folders: an empty working folder outside any repo, and its MCP config somewhere else
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "fettle-agent-"))
  const conf = fs.mkdtempSync(path.join(os.tmpdir(), "fettle-agent-config-"))
  const confFile = path.join(conf, "mcp.json")
  fs.writeFileSync(confFile, JSON.stringify(mcpConfig(url)))
  const args = agentArgs({ agent: a, mcpConfigFile: confFile, systemPrompt: systemPrompt(s, VIEWPORT, c.settings.account), prompt: FIRST_PROMPT })
  const seen = new Set<string>()
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  let finalText = ""
  let stderr = ""
  try {
    // each agent is one line in the project's AI log (Overview: AI activity)
    const label = `${agentLabel(a)}: ${s.title}`
    await loggedAi(c.project.id, "study", label, () => new Promise<void>((resolve, reject) => {
      child = spawn(c.claudeBin, args, { cwd: work, env: agentEnv(process.env), stdio: ["ignore", "pipe", "pipe"] })
      const timeout = setTimeout(() => (end("timeout"), kill(child)), AGENT_TIMEOUT_MS)
      let buf = ""
      child.stdout!.on("data", (d: Buffer) => {
        buf += d.toString()
        let i: number
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim()
          buf = buf.slice(i + 1)
          if (!line) continue
          let ev: Record<string, unknown>
          try {
            ev = JSON.parse(line)
          } catch {
            continue
          }
          if (ev.type === "system" && ev.subtype === "init") {
            a.tools = (ev.tools as string[]) ?? []
            const wrong = checkInit(ev as { tools?: unknown; mcp_servers?: unknown })
            if (wrong) {
              a.error = wrong
              end("lockdown")
              kill(child)
            } else lockdownOk = true
            c.save()
          } else if (ev.type === "assistant") {
            const m = ev.message as { id?: string; usage?: Record<string, number> }
            if (m?.id && m.usage && !seen.has(m.id)) {
              seen.add(m.id)
              tokens.input += m.usage.input_tokens ?? 0
              tokens.output += m.usage.output_tokens ?? 0
              tokens.cacheRead += m.usage.cache_read_input_tokens ?? 0
              tokens.cacheWrite += m.usage.cache_creation_input_tokens ?? 0
            }
          } else if (ev.type === "result") {
            if (typeof ev.total_cost_usd === "number") a.costUsd = ev.total_cost_usd
            finalText = String(ev.result ?? "")
            if (ev.is_error && !ended) a.error = finalText.slice(0, 400) || String(ev.subtype ?? "error")
          }
        }
      })
      child.stderr!.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)))
      child.on("error", (e) => {
        a.error = `Claude Code could not start: ${e.message}`
        end("error")
      })
      child.on("close", (code) => {
        clearTimeout(timeout)
        if (!ended) {
          // it stopped without saying done or give_up
          if (code === 0 && !a.error) end("give_up", finalText.slice(0, 600) || "It stopped without saying why.")
          else {
            a.error ??= (stderr.trim() || `Claude Code stopped (exit ${code}).`).slice(-400)
            end("error")
          }
        }
        if (a.ended === "error" || a.ended === "lockdown") reject(new Error(a.error ?? a.ended))
        else resolve()
      })
    })).catch(() => {})
    await verified
  } finally {
    c.stoppers.delete(stopThis)
    remove()
    a.tokens = tokens
    if (a.costUsd === undefined && tokens.input + tokens.output + tokens.cacheRead > 0) a.costUsd = costOf(a.model, tokens)
    a.state = "finished"
    if (!a.outcome) a.outcome = "setup"
    await screen.close()
    fs.rmSync(work, { recursive: true, force: true })
    fs.rmSync(conf, { recursive: true, force: true })
    c.save()
  }
}
