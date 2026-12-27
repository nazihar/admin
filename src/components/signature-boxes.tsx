import { useState, type MouseEvent } from "react"
import { CheckIcon, MapPinIcon } from "lucide-react"

import { MovableBox } from "@/components/movable-box"
import { PdfPages } from "@/components/pdf-pages"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { moveArea } from "@/lib/areas"
import type { OpenPdf } from "@/lib/pdf"
import { cn } from "@/lib/utils"
import { boxSize, smallestBox, type MemoBox } from "../../shared/memos"

export type Signer = {
  key: string
  /** Empty until someone is chosen. */
  name: string | null
  role: string
  box: MemoBox | null
}

/** A place on a page that the PDF doesn't have anymore doesn't count. */
export const isPlaced = ({ box }: Pick<Signer, "box">, pages: number) =>
  box !== null && box.page <= pages

/**
 * Where everyone signs. People choose a name and click the place on the page,
 * and move the box from there. The names in the boxes are never printed.
 */
export function SignatureBoxes({
  pdf,
  signers,
  onPlace,
  problem,
}: {
  pdf: OpenPdf
  signers: Signer[]
  onPlace: (key: string, box: MemoBox) => void
  problem?: string | null
}) {
  const count = pdf.pages.length
  const firstOpen = (except?: string) =>
    signers.find((one) => one.key !== except && !isPlaced(one, count))?.key ??
    null
  const [chosen, setChosen] = useState<string | null>(null)
  const active = chosen ?? firstOpen()
  const nameOf = ({ name }: Signer) => name ?? "Not chosen yet"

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
    onPlace(active, {
      page,
      ...moveArea(
        { ...size, x: 0, y: 0 },
        { x: across - size.width / 2, y: down - size.height / 2 }
      ),
    })
    setChosen(null)
  }

  return (
    <div className="col-span-full flex min-w-0 flex-col gap-3">
      <div
        id="boxes"
        data-sticky
        className="sticky top-12 z-10 -mx-4 flex flex-col gap-2 bg-card px-4 py-2"
      >
        <p className="text-sm text-muted-foreground">
          {active
            ? "Click the place on the page where the marked person signs."
            : "Everyone has a place. Drag a box to move it, or its corner to change its size."}
        </p>
        <div
          role="group"
          aria-label="Who signs"
          className="flex flex-wrap gap-2"
        >
          {signers.map((signer) => (
            <Button
              key={signer.key}
              type="button"
              size="sm"
              variant={signer.key === active ? "default" : "outline"}
              aria-pressed={signer.key === active}
              onClick={() => setChosen(signer.key)}
            >
              {isPlaced(signer, count) ? <CheckIcon /> : <MapPinIcon />}
              {nameOf(signer)}
              <span className="sr-only">
                {isPlaced(signer, count)
                  ? `, on page ${signer.box?.page}`
                  : ", no place yet"}
              </span>
            </Button>
          ))}
        </div>
        {problem && <FieldError>{problem}</FieldError>}
      </div>
      <PdfPages pdf={pdf} className="w-full max-w-3xl">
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
            {signers.map((signer) =>
              signer.box?.page === page ? (
                <MovableBox
                  key={signer.key}
                  area={signer.box}
                  onChange={(area) => onPlace(signer.key, { ...area, page })}
                  smallest={smallestBox}
                  label={`Where ${nameOf(signer)} signs`}
                  className={cn(
                    "@container flex flex-col justify-center overflow-visible bg-blue-600/10 text-center text-blue-900",
                    signer.key === active && "bg-blue-600/25"
                  )}
                >
                  <span className="truncate px-1 text-[clamp(0.5rem,9cqw,0.875rem)] leading-tight font-medium">
                    {nameOf(signer)}
                  </span>
                  <span className="truncate px-1 text-[clamp(0.5rem,8cqw,0.75rem)] leading-tight">
                    {signer.role}
                  </span>
                </MovableBox>
              ) : null
            )}
          </>
        )}
      </PdfPages>
    </div>
  )
}
