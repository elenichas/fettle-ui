/** next/image in a preview: a plain image (no optimizer here), keeping its size and fill behaviour. */
import * as React from "react"

type Src = string | { src: string; width?: number; height?: number }
type Props = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & { src: Src; fill?: boolean; priority?: boolean; quality?: number; placeholder?: string; blurDataURL?: string; loader?: unknown; unoptimized?: boolean; overrideSrc?: string }

const Image = React.forwardRef<HTMLImageElement, Props>(function Image({ src, fill, priority: _p, quality: _q, placeholder: _ph, blurDataURL: _b, loader: _l, unoptimized: _u, overrideSrc: _o, style, width, height, ...rest }, ref) {
  const s = typeof src === "string" ? { src } : src
  const w = width ?? (typeof src === "object" ? src.width : undefined)
  const h = height ?? (typeof src === "object" ? src.height : undefined)
  return <img ref={ref} src={s.src} width={fill ? undefined : w} height={fill ? undefined : h} style={fill ? { position: "absolute", inset: 0, width: "100%", height: "100%", ...style } : style} {...rest} />
})
export default Image
