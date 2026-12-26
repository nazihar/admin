import type { ReactNode } from "react"
import { Link } from "react-router"

import { useModal } from "@/components/modal"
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

/** The buttons at the end of a form. They stay in sight in a drawer or dialog. */
export function FormButtons({
  problem,
  cancelTo,
  children,
}: {
  problem?: string | null
  cancelTo?: string
  children: ReactNode
}) {
  const modal = useModal()

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-end gap-2",
        modal &&
          "sticky -bottom-4 z-10 -mx-4 mt-auto -mb-4 border-t bg-popover p-4"
      )}
    >
      <p role="alert" className="text-sm text-destructive">
        {problem}
      </p>
      {cancelTo &&
        (modal ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => modal.leave(cancelTo)}
          >
            Cancel
          </Button>
        ) : (
          <Link
            to={cancelTo}
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Cancel
          </Link>
        ))}
      {children}
    </div>
  )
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
    <FormButtons problem={error && words(error)} cancelTo={cancelTo}>
      <Button type="submit" className={className} disabled={isPending}>
        {label}
      </Button>
    </FormButtons>
  )
}
