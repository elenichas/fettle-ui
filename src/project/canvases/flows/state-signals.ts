/**
 * What a screen's code says about waiting and failing, for Journeys' Missing states check (experience.ts). Read by
 * the dev server, which has the source (server/api/routes/journeys.ts): no imports, so both sides can use it.
 */
/** What a file's code says about waiting and failing (read by the server, which has the source). */
export type StateSignals = { fetches: boolean; submits: boolean; loading: boolean; empty: boolean; error: boolean }

const FETCH = /\b(fetch\(|axios\b|useQuery\b|useSWR\b|useInfiniteQuery\b|\.get\(\s*["'`/]|loader\b|useLoaderData\b|getServerSideProps\b)/
const SUBMIT = /\b(onSubmit\b|useMutation\b|\.(post|put|patch|delete)\(\s*["'`/]|method:\s*["'](POST|PUT|PATCH|DELETE)["']|action=\{)/
const LOADING = /\b(isLoading|isPending|isFetching|loading|pending|isSubmitting|submitting|Skeleton|Spinner|Loader2?\b|aria-busy)/
const EMPTY = /\b(isEmpty|empty|\.length\s*===\s*0|!\w+\.length|no results|nothing (here|yet|found)|EmptyState)\b/i
const ERROR = /\b(isError|error|Error\b|catch\s*\(|\.catch\(|onError|ErrorBoundary|errorElement|failed|try\s*\{)/

export function stateSignals(text: string): StateSignals {
  const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")
  return { fetches: FETCH.test(code), submits: SUBMIT.test(code), loading: LOADING.test(code), empty: EMPTY.test(code), error: ERROR.test(code) }
}
