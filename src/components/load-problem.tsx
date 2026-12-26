import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { Refused } from "@/lib/api"

/** Shown in place of a screen that could not be loaded. */
export function LoadProblem({
  error,
  retry,
}: {
  error: Error
  retry: () => unknown
}) {
  const code = error instanceof Refused ? error.code : null

  if (code === "not_found") {
    return (
      <EmptyState
        title="Not found"
        help="Check the address, or choose someone from the list."
      />
    )
  }
  if (code === "not_allowed") {
    return (
      <EmptyState
        title="Not available to you"
        help="Ask HR if you need this page."
      />
    )
  }
  return (
    <EmptyState
      title="This didn't load"
      help="Check your connection, then try again."
      action={
        <Button variant="outline" size="sm" onClick={() => void retry()}>
          Try again
        </Button>
      }
    />
  )
}
