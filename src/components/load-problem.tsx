import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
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

  if (code === "not_found" || code === "not_allowed") {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>
            {code === "not_found" ? "Not found" : "Not available to you"}
          </EmptyTitle>
          <EmptyDescription>
            {code === "not_found"
              ? "Check the address, or choose someone from the list."
              : "Ask HR if you need this page."}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>This didn't load</EmptyTitle>
        <EmptyDescription>
          Check your connection, then try again.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" onClick={() => void retry()}>
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  )
}
