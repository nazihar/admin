import type { MouseEvent } from "react"

import { MovableBox } from "@/components/movable-box"
import { PdfPages } from "@/components/pdf-pages"
import { moveArea } from "@/lib/areas"
import type { Signer } from "@/lib/memo-draft"
import type { OpenPdf } from "@/lib/pdf"
import { cn } from "@/lib/utils"
import { boxSize, smallestBox, type MemoBox } from "../../shared/memos"

/**
 * Where everyone signs. A click on a page places the active person, and boxes
 * move from there. The names in the boxes are never printed.
 */
export function SignatureBoxes({
  pdf,
  signers,
  active,
  onPlace,
}: {
  pdf: OpenPdf
  signers: Signer[]
  /** The one whose place the next click chooses. */
  active: string | null
  /** Also while a box is moved, which isn't a click. */
  onPlace: (key: string, box: MemoBox, isClick: boolean) => void
}) {
  function place(event: MouseEvent<HTMLButtonElement>, page: number) {
    if (!active) return
    const { left, top, width, height } =
      event.currentTarget.getBoundingClientRect()
    // The keyboard has no place on the page, so it starts in the middle.
    const isPointer = event.detail > 0
    const across = isPointer ? (event.clientX - left) / width : 0.5
    const down = isPointer ? (event.clientY - top) / height : 0.5
    const now = signers.find(({ key }) => key === active)?.box
    const size = now ? { width: now.width, height: now.height } : boxSize
    const area = moveArea(
      { ...size, x: 0, y: 0 },
      { x: across - size.width / 2, y: down - size.height / 2 }
    )
    onPlace(active, { page, ...area }, true)
  }

  return (
    <PdfPages pdf={pdf}>
      {(page) => (
        <>
          {active && (
            <button
              type="button"
              aria-label={`Sign on page ${page}`}
              className="absolute inset-0 cursor-crosshair outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
              onClick={(event) => place(event, page)}
            />
          )}
          {signers.map(({ key, name, designation, box }) =>
            box?.page === page ? (
              <MovableBox
                key={key}
                area={box}
                onChange={(area) => onPlace(key, { ...area, page }, false)}
                smallest={smallestBox}
                label={`Where ${name} signs`}
                className={cn(
                  "@container flex flex-col justify-center overflow-visible bg-blue-600/10 text-center text-blue-900",
                  key === active && "bg-blue-600/25"
                )}
              >
                <span className="truncate px-1 text-[clamp(0.5rem,9cqw,0.875rem)] leading-tight font-medium">
                  {name}
                </span>
                {designation && (
                  <span className="truncate px-1 text-[clamp(0.5rem,8cqw,0.75rem)] leading-tight">
                    {designation}
                  </span>
                )}
              </MovableBox>
            ) : null
          )}
        </>
      )}
    </PdfPages>
  )
}
