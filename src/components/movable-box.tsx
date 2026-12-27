import {
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react"

import { corners, moveArea, resizeArea, type Corner } from "@/lib/areas"
import { cn } from "@/lib/utils"
import type { Area, Spot } from "../../shared/memos"

const cornerPlaces: Record<Corner, string> = {
  "top-left": "-top-1.5 -left-1.5 cursor-nwse-resize",
  "top-right": "-top-1.5 -right-1.5 cursor-nesw-resize",
  "bottom-left": "-bottom-1.5 -left-1.5 cursor-nesw-resize",
  "bottom-right": "-right-1.5 -bottom-1.5 cursor-nwse-resize",
}

const steps: Record<string, Spot> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

/**
 * A box that people move with a finger, the mouse or the arrow keys, and make
 * larger or smaller at its corners, or with Shift and the arrow keys. It lies
 * on whatever is around it, which has to be "relative".
 */
export function MovableBox({
  area,
  onChange,
  smallest,
  label,
  hasAllCorners = false,
  className,
  children,
}: {
  area: Area
  onChange: (area: Area) => void
  /** In shares, like the area. */
  smallest: { width: number; height: number }
  /** For screen readers. */
  label: string
  /** A small box only has one, so there is room to move it. */
  hasAllCorners?: boolean
  className?: string
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ from: Spot; area: Area; corner?: Corner }>(null)

  function start(event: PointerEvent<HTMLElement>, corner?: Corner) {
    if (event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      from: { x: event.clientX, y: event.clientY },
      area,
      corner,
    }
  }

  function move(event: PointerEvent<HTMLElement>) {
    const place = box.current?.offsetParent
    if (!drag.current || !place) return
    event.stopPropagation()
    const { from, area: before, corner } = drag.current
    const by = {
      x: (event.clientX - from.x) / place.clientWidth,
      y: (event.clientY - from.y) / place.clientHeight,
    }
    onChange(
      corner ? resizeArea(before, corner, by, smallest) : moveArea(before, by)
    )
  }

  function end() {
    drag.current = null
  }

  function handleKey(event: KeyboardEvent) {
    const step = steps[event.key]
    if (!step) return
    event.preventDefault()
    const by = { x: step.x / 100, y: step.y / 100 }
    onChange(
      event.shiftKey
        ? resizeArea(area, "bottom-right", by, smallest)
        : moveArea(area, by)
    )
  }

  const listeners = {
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
  }

  return (
    <div
      ref={box}
      role="group"
      tabIndex={0}
      aria-label={label}
      aria-description="Arrow keys move it. With Shift, they change its size."
      data-base-ui-swipe-ignore
      className={cn(
        "absolute cursor-move touch-none rounded-sm border-2 border-blue-600 outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className
      )}
      style={{
        left: `${area.x * 100}%`,
        top: `${area.y * 100}%`,
        width: `${area.width * 100}%`,
        height: `${area.height * 100}%`,
      }}
      onPointerDown={(event) => start(event)}
      onKeyDown={handleKey}
      {...listeners}
    >
      {children}
      {(hasAllCorners ? corners : (["bottom-right"] as const)).map((corner) => (
        <span
          key={corner}
          // A finger needs more room than what is shown.
          className={cn(
            "absolute size-3 touch-none rounded-full border-2 border-white bg-blue-600 shadow-sm before:absolute before:-inset-1.5",
            cornerPlaces[corner]
          )}
          onPointerDown={(event) => start(event, corner)}
          {...listeners}
        />
      ))}
    </div>
  )
}
