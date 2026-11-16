/**
 * next/og in a preview: it draws images on the server (icons, social cards) with WebAssembly that does not bundle for
 * the browser, and a frame never needs one. A stand-in, so a repo that imports it still loads.
 */
export class ImageResponse extends Response {
  constructor(_element?: unknown, _options?: unknown) {
    super(null, { status: 204 })
  }
}
