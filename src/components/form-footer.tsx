import { Link } from "react-router"

import { Button, buttonVariants } from "@/components/ui/button"
import { Refused } from "@/lib/api"
import { cn } from "@/lib/utils"

function words(error: Error): string {
  if (!(error instanceof Refused)) {
    return "Not saved. Check your connection, then try again."
  }
  if (error.code === "already_pending") {
    return "A request for this section is already waiting. Withdraw it first."
  }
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
