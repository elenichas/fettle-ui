/** next/server in a preview: its request and response helpers as plain Fetch objects. */
export class NextResponse extends Response {
  static json(body: unknown, init?: ResponseInit) {
    return new Response(JSON.stringify(body), { ...init, headers: { "Content-Type": "application/json", ...(init?.headers as Record<string, string>) } })
  }
  static redirect(url: string | URL, status = 307) {
    return new Response(null, { status, headers: { Location: String(url) } })
  }
  static next() {
    return new Response(null)
  }
}
export const NextRequest = Request
export const after = (f: () => unknown) => void queueMicrotask(() => void f())
