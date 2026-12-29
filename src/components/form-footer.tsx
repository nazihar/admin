import type { ReactNode } from "react"
import { Link } from "react-router"

import { useModal } from "@/components/modal"
import { WaitingButton } from "@/components/waiting-button"
import { DialogFooter } from "@/components/ui/dialog"
import { DrawerFooter } from "@/components/ui/drawer"
import { Button, buttonVariants } from "@/components/ui/button"
import { refusalWords } from "@/lib/refusal-words"
import { cn } from "@/lib/utils"

/** The buttons of a drawer stay in sight while the rest scrolls. */
export const stickyFooter =
  "max-md:*:h-11 sticky -bottom-4 z-10 -mx-4 -mb-4 bg-popover pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-linear-to-t before:from-popover"

/**
 * The buttons at the end of a form, laid out as shadcn/ui does it: next to
 * each other on a page and in a dialog, and under each other in a drawer,
 * where they stay in sight.
 */
export function FormButtons({
  problem,
  cancelTo,
  cancelLabel = "Cancel",
  children,
}: {
  problem?: string | null
  cancelTo?: string
  cancelLabel?: string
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
        {cancelLabel}
      </Button>
    ) : (
      <Link
        to={cancelTo}
        className={cn(buttonVariants({ variant: "outline" }))}
      >
        {cancelLabel}
      </Link>
    ))

  if (modal?.kind === "drawer") {
    return (
      <DrawerFooter className={stickyFooter}>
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
    <FormButtons problem={error && refusalWords(error)} cancelTo={cancelTo}>
      <WaitingButton type="submit" className={className} isWaiting={isPending}>
        {label}
      </WaitingButton>
    </FormButtons>
  )
}
