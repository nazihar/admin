import { Link } from "react-router"

import { Button, buttonVariants } from "@/components/ui/button"
import { Refused } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { RefusalCode } from "../../shared/refusals"

const wordsFor: Partial<Record<RefusalCode, string>> = {
  already_pending:
    "A request for this section is already waiting. Withdraw it first.",
  not_enough_days:
    "Not saved. There aren't enough days left for this. Choose fewer days, or another type such as leave without pay.",
  already_away: "Not saved. There is already leave or a request on these days.",
  no_working_days: "Not saved. These are all days off.",
}

function words(error: Error): string {
  if (!(error instanceof Refused)) {
    return "Not saved. Check your connection, then try again."
  }
  const known = wordsFor[error.code]
  if (known) return known
  return error.fields.length > 0
    ? "Not saved. Check the marked fields."
    : "Not saved. You may not have access to this anymore."
}

/** The end of every form: what went wrong, then the buttons on the right. */
export function FormFooter({
  label,
  error,
  isPending,
  cancelTo,
  className,
}: {
  label: string
  error: Error | null
  isPending: boolean
  cancelTo?: string
  /** For a button that leads to a status, the color of that status. */
  className?: string
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <p role="alert" className="text-sm text-destructive">
        {error && words(error)}
      </p>
      {cancelTo && (
        <Link
          to={cancelTo}
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          Cancel
        </Link>
      )}
      <Button type="submit" className={className} disabled={isPending}>
        {label}
      </Button>
    </div>
  )
}
