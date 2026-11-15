/** next/headers in a preview: no request, so no cookies and no headers (server code reading them gets nothing). */
const jar = { get: (_: string) => undefined, getAll: () => [], has: (_: string) => false, set: () => {}, delete: () => {}, toString: () => "" }
export const cookies = () => jar
export const headers = () => new Headers()
export const draftMode = () => ({ isEnabled: false, enable: () => {}, disable: () => {} })
