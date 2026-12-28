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
}: {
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
  isTemplate?: boolean
}) {
  const hasNote =
    !isTemplate && (problem !== null || isSaving || savedAt !== null)

  return (
    <div
      role="group"
      aria-label="Publish"
      className="sticky bottom-3 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card p-3 text-sm shadow-lg"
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
        !isTemplate &&
        (isSaving || savedAt) && (
          <p className="ml-auto text-muted-foreground tabular-nums">
            {isSaving ? "Saving…" : savedAt && `Saved ${formatTime(savedAt)}`}
          </p>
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
          {isTemplate ? "Save template" : "Sign and publish"}
        </Button>
      </div>
    </div>
  )
}
