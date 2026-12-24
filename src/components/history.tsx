import type { ReactNode } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatDate } from "@/lib/format"
import { officeToday } from "../../shared/today"

/** Dated entries, newest first. */
export function History({
  entries,
  onCancel,
}: {
  entries: { effectiveFrom: string; content: ReactNode }[]
  /** For someone who may cancel a change before it starts. */
  onCancel?: (effectiveFrom: string) => void
}) {
  const today = officeToday()

  return (
    <ol className="flex flex-col gap-3 text-sm">
      {entries.map(({ effectiveFrom, content }, index) => (
        <li key={effectiveFrom} className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted-foreground">
              From {formatDate(effectiveFrom)}
            </div>
            {content}
          </div>
          {/* The oldest entry always stays. */}
          {effectiveFrom > today && index < entries.length - 1 && (
            <>
              <Badge variant="outline">Planned</Badge>
              {onCancel && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Cancel the change planned for ${formatDate(effectiveFrom)}`}
                  onClick={() => onCancel(effectiveFrom)}
                >
                  Cancel
                </Button>
              )}
            </>
          )}
        </li>
      ))}
    </ol>
  )
}
