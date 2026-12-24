import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

/** Goes one day or month back or forward, around what is shown now. */
export function StepButtons({
  label,
  unit,
  onBack,
  onForward,
}: {
  label: string
  unit: "day" | "month"
  onBack: () => void
  /** Left out when there is nothing later to see. */
  onForward?: () => void
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label={`Previous ${unit}`}
        onClick={onBack}
      >
        <ChevronLeftIcon />
      </Button>
      <span className="min-w-36 text-center text-sm font-medium">{label}</span>
      <Button
        variant="outline"
        size="icon"
        aria-label={`Next ${unit}`}
        disabled={!onForward}
        onClick={onForward}
      >
        <ChevronRightIcon />
      </Button>
    </div>
  )
}
