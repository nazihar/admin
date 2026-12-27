import { useEffect, useLayoutEffect, useRef } from "react"

export const largestZoom = 4

type Pinch = {
  zoom: number
  distance: number
  /** What was between the fingers, in shares of everything inside. */
  x: number
  y: number
}

const between = ([one, other]: TouchList) => ({
  x: (one.clientX + other.clientX) / 2,
  y: (one.clientY + other.clientY) / 2,
  distance: Math.hypot(
    one.clientX - other.clientX,
    one.clientY - other.clientY
  ),
})

/**
 * Makes what scrolls inside an element larger with two fingers. What is
 * between the fingers stays there. Returns the ref of that element.
 */
export function usePinch(
  zoom: number,
  onZoom: ((zoom: number) => void) | undefined
) {
  const place = useRef<HTMLDivElement>(null)
  const latest = useRef({ zoom, onZoom })
  const pinch = useRef<Pinch>(null)
  const middle = useRef({ x: 0, y: 0 })

  useLayoutEffect(() => {
    latest.current = { zoom, onZoom }
    const inside = place.current?.firstElementChild
    if (!pinch.current || !place.current || !inside) return
    const { left, top, width, height } = inside.getBoundingClientRect()
    place.current.scrollLeft +=
      left + pinch.current.x * width - middle.current.x
    window.scrollBy(0, top + pinch.current.y * height - middle.current.y)
  }, [zoom, onZoom])

  const isOn = onZoom !== undefined
  useEffect(() => {
    const element = place.current
    if (!element || !isOn) return

    const handleStart = ({ touches }: TouchEvent) => {
      const inside = element.firstElementChild
      if (touches.length !== 2 || !inside) return
      const { x, y, distance } = between(touches)
      const { left, top, width, height } = inside.getBoundingClientRect()
      pinch.current = {
        zoom: latest.current.zoom,
        distance,
        x: (x - left) / width,
        y: (y - top) / height,
      }
    }
    const handleMove = (event: TouchEvent) => {
      if (!pinch.current || event.touches.length !== 2) return
      event.preventDefault()
      const { x, y, distance } = between(event.touches)
      middle.current = { x, y }
      const next = (pinch.current.zoom * distance) / pinch.current.distance
      latest.current.onZoom?.(Math.min(Math.max(next, 1), largestZoom))
    }
    const handleEnd = ({ touches }: TouchEvent) => {
      if (touches.length < 2) pinch.current = null
    }

    element.addEventListener("touchstart", handleStart, { passive: true })
    element.addEventListener("touchmove", handleMove, { passive: false })
    element.addEventListener("touchend", handleEnd)
    element.addEventListener("touchcancel", handleEnd)
    return () => {
      element.removeEventListener("touchstart", handleStart)
      element.removeEventListener("touchmove", handleMove)
      element.removeEventListener("touchend", handleEnd)
      element.removeEventListener("touchcancel", handleEnd)
    }
  }, [isOn])

  return place
}
