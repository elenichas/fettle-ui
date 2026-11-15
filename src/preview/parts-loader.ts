/**
 * Loads a project's library files one by one (parts.tsx, written by onboarding, uses it). A file that fails to load
 * (a syntax error, an import that throws, a server-only module) breaks only its own components: each of them renders
 * as a failure that names the file and the error, and every other component still renders.
 */

/** Thrown by a component whose file could not be loaded; the preview's error boundary words it as such. */
export class UnloadableError extends Error {
  name = "UnloadableError"
}

/**
 * The browser says only "Failed to fetch dynamically imported module: <url>" for a file the dev server could not
 * transform; the server's error page for that url carries the real reason.
 */
export function serverReason(page: string): string | undefined {
  const m = /const error = (\{.*?\})\s*\n/.exec(page)
  if (!m) return
  try {
    const message = String((JSON.parse(m[1]) as { message?: unknown }).message ?? "")
    // the first lines say what is wrong; the code frame after them is of the transformed file, so its lines mislead
    return message.split("\n").map((l) => l.trim()).filter((l) => l && !/^[│╭╰─]/.test(l)).slice(0, 2).join(" ") || undefined
  } catch {
    return
  }
}

export async function reasonOf(e: unknown, fetchPage: (url: string) => Promise<string> = (u) => fetch(u).then((r) => r.text())): Promise<string> {
  const message = String((e as Error)?.message ?? e)
  const url = /dynamically imported module:?\s*(\S+)/i.exec(message)?.[1]
  if (!url) return message
  // no error page: a loading hiccup (the dev server was still preparing packages). The original words are kept, so
  // the frame loads again once before calling it broken.
  return (await fetchPage(url).then(serverReason, () => undefined)) ?? message
}

export function partsLoader() {
  /** Library files that could not be loaded, with why. */
  const failed: Record<string, string> = {}
  async function load(file: string, get: () => Promise<unknown>): Promise<Record<string, unknown>> {
    try {
      return (await get()) as Record<string, unknown>
    } catch (e) {
      failed[file] = await reasonOf(e)
      console.error(`[canvas] ${file} could not be loaded; only its components are affected.`, failed[file])
      return {}
    }
  }
  /** An export of a file that failed renders as a failure naming the file and its error. */
  function pick(mod: Record<string, unknown>, file: string, name: string): unknown {
    if (name in mod || !(file in failed)) return mod[name]
    const Unloadable = () => {
      throw new UnloadableError(`${name} comes from ${file}, which could not be loaded: ${failed[file]}`)
    }
    Unloadable.displayName = name
    return Unloadable
  }
  return { failed, load, pick }
}
