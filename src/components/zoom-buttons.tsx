import { ZoomInIcon, ZoomOutIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { largestZoom } from "@/hooks/use-pinch"

const zooms = [1, 1.25, 1.5, 2, 3, largestZoom]

export function ZoomButtons({
  zoom,
  onZoom,
}: {
  zoom: number
  onZoom: (zoom: number) => void
}) {
  // Two fingers can leave it between these steps.
  const smaller = zooms.findLast((one) => one < zoom)
  const larger = zooms.find((one) => one > zoom)
  return (
    <>
      <Button
        variant="outline"
        size="icon"
        aria-label="Smaller"
        disabled={!smaller}
        onClick={() => smaller && onZoom(smaller)}
      >
        <ZoomOutIcon />
      </Button>
      <Button
        variant="outline"
        size="icon"
        aria-label="Larger"
        disabled={!larger}
        onClick={() => larger && onZoom(larger)}
      >
        <ZoomInIcon />
      </Button>
    </>
  )
}
