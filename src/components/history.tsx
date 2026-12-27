import { useState, type ReactNode } from "react"

import { AskDialog } from "@/components/ask-dialog"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { formatDate } from "@/lib/format"
import { officeToday } from "../../shared/today"

export type CancelChange = {
  run: (effectiveFrom: string, onSuccess: () => void) => void
  error: Error | null
  isPending: boolean
  reset: () => void
}

/** Dated entries, newest first. */
export function History({
  entries,
  cancel,
}: {
  entries: { effectiveFrom: string; content: ReactNode }[]
  /** For someone who may cancel a change before it starts. */
  cancel?: CancelChange | undefined
}) {
  const today = officeToday()
  const [isAsking, setIsAsking] = useState(false)
  const [asked, setAsked] = useState(today)

  return (
    <>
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
                <StatusBadge status="planned" />
                {cancel && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Cancel the change planned for ${formatDate(effectiveFrom)}`}
                    onClick={() => {
                      setAsked(effectiveFrom)
                      setIsAsking(true)
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </>
            )}
          </li>
        ))}
      </ol>
      {cancel && (
        <CancelQuestion
          effectiveFrom={asked}
          cancel={cancel}
          isOpen={isAsking}
          close={() => setIsAsking(false)}
        />
      )}
    </>
  )
}

function CancelQuestion({
  effectiveFrom,
  cancel: { run, error, isPending, reset },
  isOpen,
  close,
}: {
  effectiveFrom: string
  cancel: CancelChange
  isOpen: boolean
  close: () => void
}) {
  return (
    <AskDialog
      isOpen={isOpen}
      close={() => {
        close()
        reset()
      }}
      title="Cancel this planned change?"
      no="Keep it"
      yes="Cancel the change"
      problem={error && "Not cancelled. Reload the page, then try again."}
      isPending={isPending}
      onYes={() => run(effectiveFrom, close)}
    >
      It won't start on {formatDate(effectiveFrom)}. What applied before it goes
      on.
    </AskDialog>
  )
}
