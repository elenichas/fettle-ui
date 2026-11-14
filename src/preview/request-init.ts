/** What a Request asks for, as fetch options for another URL; init's own options override it, as fetch(request, init) does. */
export async function requestInit(req: Request, init?: RequestInit): Promise<RequestInit> {
  const method = (init?.method ?? req.method).toUpperCase()
  const body = init && "body" in init ? init.body : method === "GET" || method === "HEAD" ? undefined : await req.clone().arrayBuffer().then((b) => (b.byteLength ? b : undefined))
  return {
    method,
    headers: init?.headers ?? req.headers,
    body,
    credentials: init?.credentials ?? req.credentials,
    cache: init?.cache ?? req.cache,
    redirect: init?.redirect ?? req.redirect,
    integrity: init?.integrity ?? req.integrity,
    keepalive: init?.keepalive ?? req.keepalive,
    signal: init?.signal ?? req.signal,
  }
}
