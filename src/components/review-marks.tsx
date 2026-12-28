import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react"
import { LockIcon } from "lucide-react"

import { numberTone } from "@/components/review-entry"
import { WritingBeside } from "@/components/review-writing"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useMarkUnderPointer } from "@/hooks/use-mark-under-pointer"
import type { MemoReview } from "@/hooks/use-memo-review"
import {
  canDrawMore,
  extendLine,
  filterMarks,
  markNames,
  roundSpot,
  startOf,
} from "@/lib/memo-review"
import { cn } from "@/lib/utils"
import type { MemoMark, MemoMarkShape, Spot } from "../../shared/memos"

/** What people marked on one page. It never becomes a part of the memo. */
export function ReviewMarks({
  review,
  page,
  onOpen,
  onSaved,
  canMove,
  isWide,
}: {
  review: MemoReview
  page: number
  /** Shows the mark in the panel. */
  onOpen: (mark: MemoMark) => void
  /** Whether nothing lies over the page, so it can move to a mark. */
  canMove: boolean
  /** Whether there is room to write beside the page's words. */
  isWide: boolean
  onSaved: (id: string) => void
}) {
  const { version, marks, filters, chosen, target, draft, tool } = review
  // The panel can show every version, but a page only its own.
  const shown = filterMarks(marks ?? [], filters).filter(
    (mark) => mark.version === version.version && mark.page === page
  )
  const own = draft?.page === page ? draft : null
  const pins = useRef<HTMLDivElement>(null)
  const hovered = useMarkUnderPointer(pins, shown, !tool && !own, onOpen)

  return (
    <>
      {shown.map((mark) => (
        <Shape
          key={mark.id}
          shape={mark.shape}
          isPrivate={!mark.isShared}
          isFaint={
            mark.resolved !== null || (chosen !== null && mark.id !== chosen)
          }
          isChosen={mark.id === chosen}
          isHovered={mark.id === hovered}
        />
      ))}
      {own && <Shape shape={own.shape} isPrivate={own.isPrivate} isChosen />}
      {tool === "comment" && <PlaceLayer review={review} page={page} />}
      {tool === "pen" && <PenLayer review={review} page={page} />}
      {isWide && (
        <WritingBeside review={review} page={page} onSaved={onSaved} />
      )}
      {/* They keep the tools from being used on them, except the pen. */}
      <div
        ref={pins}
        className={cn(tool === "pen" && "[&>*]:pointer-events-none")}
      >
        {shown.map((mark) => (
          <Pin
            key={mark.id}
            mark={mark}
            isChosen={mark.id === chosen}
            isFaint={chosen !== null && mark.id !== chosen}
            isTarget={canMove && mark.id === target}
            arrive={review.arrive}
            onOpen={() => onOpen(mark)}
          />
        ))}
        {own?.shape.kind === "comment" && (
          <span
            aria-hidden="true"
            className="absolute z-20 size-5 -translate-1/2 rounded-full border-2 border-white bg-blue-700 shadow"
            style={placeOf(own.shape.spot)}
          />
        )}
      </div>
    </>
  )
}

/** Never half over the edge of the page. */
const placeOf = ({ x, y }: Spot, before = "0rem") => ({
  left: `clamp(0.75rem, ${x * 100}% - ${before}, 100% - 0.75rem)`,
  top: `clamp(0.75rem, ${y * 100}%, 100% - 0.75rem)`,
})

function Pin({
  mark,
  isChosen,
  isFaint,
  isTarget,
  arrive,
  onOpen,
}: {
  mark: MemoMark
  isChosen: boolean
  /** Another one is chosen. */
  isFaint: boolean
  isTarget: boolean
  arrive: () => void
  onOpen: () => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  const name = markNames[mark.shape.kind]
  // On a phone, what someone wrote covers the lower half of the page.
  const isPhone = useMediaQuery("(max-width: 1023px)")

  useEffect(() => {
    if (!isTarget) return
    button.current?.scrollIntoView({
      block: isPhone ? "start" : "center",
      inline: "center",
    })
    arrive()
  }, [isTarget, isPhone, arrive])

  return (
    <button
      ref={button}
      type="button"
      aria-label={
        mark.number === null
          ? `Your own ${name.toLowerCase()}`
          : `${name} ${mark.number} by ${mark.by.name}`
      }
      aria-pressed={isChosen}
      className={cn(
        "absolute z-20 flex h-5 min-w-5 -translate-1/2 scroll-mt-28 items-center justify-center rounded-full border border-white px-1 text-[0.625rem] leading-none font-medium text-white tabular-nums shadow after:absolute after:-inset-2",
        numberTone(mark),
        isFaint && "opacity-60",
        isChosen && "z-30 scale-125 ring-3 ring-amber-700/40"
      )}
      // Beside highlighted words, not over the first one.
      style={placeOf(
        startOf(mark.shape),
        mark.shape.kind === "highlight" ? "0.75rem" : undefined
      )}
      onClick={onOpen}
    >
      {mark.number ?? <LockIcon className="size-2.5" />}
    </button>
  )
}

function Shape({
  shape,
  isPrivate,
  isFaint = false,
  isChosen,
  isHovered = false,
}: {
  shape: MemoMarkShape
  isPrivate: boolean
  isFaint?: boolean
  isChosen: boolean
  isHovered?: boolean
}) {
  if (shape.kind === "comment") return null
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className={cn(
        "pointer-events-none absolute inset-0 z-10 size-full mix-blend-multiply",
        isPrivate ? "text-sky-400" : "text-amber-400",
        isFaint && !isHovered && "opacity-40"
      )}
    >
      {shape.kind === "highlight"
        ? shape.areas.map((area, index) => (
            <rect
              key={index}
              {...area}
              fill="currentColor"
              fillOpacity={isChosen ? 0.75 : isHovered ? 0.6 : 0.45}
            />
          ))
        : shape.lines.map((line, index) => (
            <Line key={index} line={line} isChosen={isChosen || isHovered} />
          ))}
    </svg>
  )
}

const Line = ({ line, isChosen }: { line: Spot[]; isChosen: boolean }) => (
  <polyline
    // A single point needs an end to be seen.
    points={(line.length === 1 ? [line[0], line[0]] : line)
      .map(({ x, y }) => `${x},${y}`)
      .join(" ")}
    fill="none"
    className="stroke-red-600"
    strokeWidth={isChosen ? 4 : 2.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    vectorEffect="non-scaling-stroke"
  />
)

const spotOf = (event: MouseEvent): Spot => {
  const { left, top, width, height } =
    event.currentTarget.getBoundingClientRect()
  return roundSpot({
    x: (event.clientX - left) / width,
    y: (event.clientY - top) / height,
  })
}

/** A click or a tap on the page puts a comment there. */
const PlaceLayer = ({ review, page }: { review: MemoReview; page: number }) => (
  <button
    type="button"
    aria-label={`Comment on page ${page}`}
    className="absolute inset-0 z-10 cursor-crosshair"
    onClick={(event) =>
      review.place(page, {
        kind: "comment",
        // With the keyboard there is no place, so it starts in the middle.
        spot: event.detail === 0 ? { x: 0.5, y: 0.5 } : spotOf(event),
      })
    }
  />
)

/** Draws lines until the mark is added. */
function PenLayer({ review, page }: { review: MemoReview; page: number }) {
  const [line, setLine] = useState<Spot[] | null>(null)
  const { draft, place } = review
  const lines =
    draft?.page === page && draft.shape.kind === "pen" ? draft.shape.lines : []

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary) {
      // The second finger makes the page larger, and doesn't draw.
      setLine(null)
      return
    }
    if (event.button !== 0 || !canDrawMore(lines)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setLine([spotOf(event)])
  }

  return (
    <div
      role="img"
      aria-label={`Draw on page ${page}`}
      className="absolute inset-0 z-10 cursor-crosshair touch-none"
      onPointerDown={start}
      onPointerMove={(event) => {
        if (!line || !event.isPrimary || !canDrawMore([...lines, line])) return
        const spot = spotOf(event)
        // Several can come before the line shows again.
        setLine((drawn) => drawn && extendLine(drawn, spot))
      }}
      onPointerUp={(event) => {
        if (!line || !event.isPrimary) return
        place(page, { kind: "pen", lines: [...lines, line] })
        setLine(null)
      }}
      onPointerCancel={() => setLine(null)}
    >
      {line && (
        <svg
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 size-full"
        >
          <Line line={line} isChosen={false} />
        </svg>
      )}
    </div>
  )
}
