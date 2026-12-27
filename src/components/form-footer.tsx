import type { ReactNode } from "react"
import { Link } from "react-router"

import { useModal } from "@/components/modal"
import { DialogFooter } from "@/components/ui/dialog"
import { DrawerFooter } from "@/components/ui/drawer"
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
  already_added: "Not saved. This file is already in the list.",
  too_many_files:
    "Not saved. There are too many files here. Remove one that isn't needed.",
  storage_full: "Not saved. The space for files is full. Please tell an admin.",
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

/**
 * The buttons at the end of a form, laid out as shadcn/ui does it: next to
 * each other on a page and in a dialog, and under each other in a drawer,
 * where they stay in sight.
 */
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
  const alert = (
    <p role="alert" className="text-sm text-destructive empty:hidden">
      {problem}
    </p>
  )
  const cancel =
    cancelTo &&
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
    ))

  if (modal?.kind === "drawer") {
    return (
      <DrawerFooter className="sticky -bottom-4 z-10 -mx-4 -mb-4 bg-popover pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-linear-to-t before:from-popover">
        {alert}
        {children}
        {cancel}
      </DrawerFooter>
    )
  }
  if (modal) {
    return (
      <>
        {alert}
        <DialogFooter>
          {cancel}
          {children}
        </DialogFooter>
      </>
    )
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {alert}
      {cancel}
      {children}
    </div>
  )
}

/** The end of every form: what went wrong, then the buttons. */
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
