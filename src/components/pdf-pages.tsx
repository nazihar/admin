import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"

import { usePinch } from "@/hooks/use-pinch"
import { loadPdfProgram, type OpenPdf, type PdfPage } from "@/lib/pdf"
import { cn } from "@/lib/utils"

/**
 * The pages of a PDF under each other, as wide as the place they are in. What
 * lies on a page is placed in shares of its width and height, so it stays
 * where it is at any size.
 */
export function PdfPages({
  pdf,
  zoom = 1,
  onZoom,
  hasText = false,
  className,
  children,
}: {
  pdf: OpenPdf
  /** Wider than its place, it scrolls inside it. */
  zoom?: number
  /** Two fingers make the pages larger or smaller. */
  onZoom?: (zoom: number) => void
  /** Whether people can select the words. */
  hasText?: boolean
  className?: string
  /** What lies on a page, counted from 1. */
  children?: (page: number) => ReactNode
}) {
  const place = usePinch(zoom, onZoom)
  const [width, setWidth] = useState(0)

  // Before the first paint, or the place would be empty for a moment.
  useLayoutEffect(() => {
    if (!place.current) return
    setWidth(place.current.clientWidth)
    const watcher = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry.contentRect.width)
      // While an attachment stands in its place, it keeps the size it had.
      if (next > 0) setWidth(next)
    })
    watcher.observe(place.current)
    return () => watcher.disconnect()
  }, [place])

  return (
    <div
      ref={place}
      className={cn(
        "min-w-0 overflow-x-auto",
        // Otherwise the browser would make the whole screen larger.
        onZoom && "touch-pan-x touch-pan-y",
        className
      )}
    >
      {width === 0 ? (
        // As high as the pages will be, or the screen would scroll up.
        <div className="flex flex-col gap-3">
          {pdf.pages.map((page, index) => (
            <div
              key={index}
              style={{ aspectRatio: `${page.width} / ${page.height}` }}
            />
          ))}
        </div>
      ) : (
        <div className="flex w-max flex-col gap-3">
          {pdf.pages.map((page, index) => (
            <Page
              key={index}
              number={index + 1}
              count={pdf.pages.length}
              page={page}
              width={Math.round(width * zoom)}
              hasText={hasText}
            >
              {children?.(index + 1)}
            </Page>
          ))}
        </div>
      )}
    </div>
  )
}

/** Phones refuse to draw a picture much larger than this. */
const mostPixels = 8_000_000

function Page({
  number,
  count,
  page: { page, width: pageWidth, height: pageHeight },
  width,
  hasText,
  children,
}: {
  number: number
  count: number
  page: PdfPage
  width: number
  hasText: boolean
  children: ReactNode
}) {
  const place = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const words = useRef<HTMLDivElement>(null)
  const [isNear, setIsNear] = useState(false)
  const scale = width / pageWidth

  // Only the pages near the screen are drawn, because each takes much memory.
  useEffect(() => {
    if (!place.current) return
    const watcher = new IntersectionObserver(
      ([entry]) => setIsNear(entry.isIntersecting),
      { rootMargin: "100% 0px" }
    )
    watcher.observe(place.current)
    return () => watcher.disconnect()
  }, [])

  useEffect(() => {
    if (!isNear || !canvas.current) return
    const sharpness = Math.min(
      window.devicePixelRatio,
      Math.sqrt(mostPixels / (pageWidth * pageHeight * scale * scale))
    )
    const viewport = page.getViewport({ scale: scale * sharpness })
    // Drawn aside, so the page doesn't flash while its size changes.
    const drawn = document.createElement("canvas")
    drawn.width = Math.floor(viewport.width)
    drawn.height = Math.floor(viewport.height)
    const drawing = page.render({ canvas: drawn, viewport })
    drawing.promise.then(
      () => {
        const shown = canvas.current
        if (!shown) return
        shown.width = drawn.width
        shown.height = drawn.height
        shown.getContext("2d")?.drawImage(drawn, 0, 0)
      },
      // It was stopped, because the size changed or the page is gone.
      () => undefined
    )
    return () => drawing.cancel()
  }, [isNear, page, pageWidth, pageHeight, scale])

  useEffect(() => {
    const container = words.current
    if (!isNear || !container) return
    let isWanted = true
    let stop = () => {}
    void loadPdfProgram().then(({ TextLayer }) => {
      if (!isWanted) return
      const layer = new TextLayer({
        textContentSource: page.streamTextContent(),
        container,
        viewport: page.getViewport({ scale: 1 }),
      })
      stop = () => layer.cancel()
      layer.render().catch(() => undefined)
    })
    return () => {
      isWanted = false
      stop()
      container.replaceChildren()
    }
  }, [isNear, page, hasText])

  return (
    <div
      ref={place}
      data-page={number}
      role="group"
      aria-label={`Page ${number} of ${count}`}
      className="relative isolate overflow-hidden rounded-md border bg-white"
      style={
        {
          width,
          height: Math.round(pageHeight * scale),
          "--total-scale-factor": scale,
        } as CSSProperties
      }
    >
      {isNear && (
        <>
          <canvas ref={canvas} className="absolute inset-0 size-full" />
          {hasText && <div ref={words} className="pdf-words" />}
        </>
      )}
      {children}
    </div>
  )
}
