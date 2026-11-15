/**
 * Push a canvas branch and open its pull request, from the canvas. The branch only leaves this machine when this
 * button is pressed, and it says where it will go first. With the GitHub CLI on a GitHub remote the pull request is
 * opened too; otherwise the branch is pushed and the button says where to open the pull request.
 */
import { useEffect, useState } from "react"
import { ExternalLink, LoaderCircle, Upload } from "lucide-react"
import { repoApi } from "./draft-api"
import type { Pushed } from "./review-model"

/** The remote in a few words: "owner/repo on GitHub", or the path or host it is. */
const short = (remote: string) => /github\.com[:/](.+?)(?:\.git)?$/.exec(remote)?.[1] ?? remote.replace(/^.*[/\\]([^/\\]+[/\\][^/\\]+)$/, "…/$1")

export function PublishButton({ project, entry, branch, sha, pushed, checksFail, onDone }: { project: string; /** left out: the combined branch */ entry?: string; branch: string; sha: string; pushed?: Pushed; checksFail?: boolean; onDone?: () => void }) {
  const [target, setTarget] = useState<{ remote: string; gh: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<Pushed | undefined>(pushed)
  useEffect(() => void repoApi.remote(project).then(setTarget), [project])
  useEffect(() => setDone(pushed), [pushed])
  const current = done && done.sha === sha
  const push = async () => {
    if (!target?.remote) return
    const what = target.gh ? "and open a pull request" : "(you open the pull request yourself)"
    if (!confirm(`Push ${branch} to ${target.remote} ${what}?${checksFail ? "\n\nThe repo's checks fail on this branch." : ""}${done ? "\n\nIt was pushed before: this replaces what is there." : ""}`)) return
    setBusy(true)
    setErr(null)
    try {
      setDone(await repoApi.publish(project, entry))
      onDone?.()
    } catch (e) {
      setErr(String((e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="text-xs">
      {current && (
        <p className="mb-1.5 rounded-md bg-emerald-50 p-2 text-emerald-800">
          Pushed to {short(done.remote)} at {done.sha}.{" "}
          {done.pr ? (
            <a href={done.pr} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline underline-offset-2">
              Pull request <ExternalLink className="size-3" />
            </a>
          ) : (
            done.note?.replace(/^Pushed\.\s*/, "")
          )}{" "}
          Merge it there: the canvas sees the merge by itself.
        </p>
      )}
      {done && !current && <p className="mb-1.5 text-amber-700">The branch changed since it was pushed ({done.sha}): push again to update it.</p>}
      {!current && (
        <button
          onClick={push}
          disabled={busy || !target?.remote}
          title={target?.remote ? `Pushes ${branch} to ${target.remote}${target.gh ? " and opens a pull request with the GitHub CLI" : ""}. Asks first.` : "The repo has no remote called origin."}
          className="bg-foreground text-background flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium disabled:opacity-50"
        >
          {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />} {target?.gh ? "Push and open a pull request" : "Push branch"}
        </button>
      )}
      {err && <p className="mt-1.5 text-red-600">{err}</p>}
    </div>
  )
}
