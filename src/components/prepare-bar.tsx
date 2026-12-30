import { CheckIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { formatTime } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * Stays at the bottom while someone prepares a memo. It says what is missing,
 * and that everything is saved.
 */
export function PrepareBar({
  words,
  isReady,
  isSaving,
  savedAt,
  problem,
  isGoing,
  onSaveDraft,
  onPublish,
  isTemplate = false,
  publishLabel,
}: {
  /** On the main button of a memo. */
  publishLabel: string
  /** What is still missing, or what happens now. */
  words: string
  isReady: boolean
  isSaving: boolean
  savedAt: Date | null
  /** Why it could not be saved. */
  problem: string | null
  /** On the way to another page. */
  isGoing: boolean
  onSaveDraft: () => void
  onPublish: () => void
  /** Then nothing counts until it is saved for everyone. */
  isTemplate?: boolean
}) {
  const saved = isTemplate
    ? null
    : isSaving
      ? "Saving…"
      : savedAt && `Saved ${formatTime(savedAt)}`
  const hasNote = problem !== null || saved !== null

  return (
    <div
      role="group"
      aria-label={isTemplate ? "Save" : "Publish"}
      className="sticky bottom-3 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card p-3 text-sm shadow-lg max-md:bottom-0 max-md:-mx-3 max-md:-mb-3 max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:bg-background max-md:shadow-none max-md:[&_button]:h-11"
    >
      <p
        role="status"
        className={
          isReady
            ? "flex items-center gap-1.5 text-green-700 dark:text-green-400"
            : "text-muted-foreground"
        }
      >
        {isReady && <CheckIcon className="size-4" />}
        {words}
      </p>
      {problem ? (
        <p role="alert" className="ml-auto text-destructive">
          {problem}
        </p>
      ) : (
        saved && (
          <p className="ml-auto text-muted-foreground tabular-nums">{saved}</p>
        )
      )}
      <div
        className={cn("flex gap-2", !hasNote && "ml-auto", "max-sm:ml-auto")}
      >
        <Button
          type="button"
          variant="outline"
          disabled={isGoing}
          onClick={onSaveDraft}
        >
          {isTemplate ? "Cancel" : "Save draft"}
        </Button>
        <Button type="button" disabled={isGoing} onClick={onPublish}>
          {isTemplate ? "Save template" : publishLabel}
        </Button>
      </div>
    </div>
  )
}
