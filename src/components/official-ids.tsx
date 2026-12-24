import { EyeIcon, EyeOffIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useRevealOfficialId } from "@/lib/api"
import { officialIdLabels } from "@/lib/labels"
import type { OfficialIdField } from "../../shared/official-ids"

/** A saved number stays hidden until someone asks, and the server logs that. */
export function OfficialId({
  code,
  field,
}: {
  code: string
  field: OfficialIdField
}) {
  const { data, error, isPending, mutate, reset } = useRevealOfficialId(code)
  const label = officialIdLabels[field]

  return (
    <span className="flex flex-wrap items-center gap-2">
      <span>{data ? data.value : "Hidden"}</span>
      <Button
        variant="outline"
        size="sm"
        aria-label={`${data ? "Hide" : "Show"}: ${label}`}
        disabled={isPending}
        onClick={() => (data ? reset() : mutate(field))}
      >
        {data ? <EyeOffIcon /> : <EyeIcon />}
        {data ? "Hide" : "Show"}
      </Button>
      {error && (
        <span role="alert" className="text-destructive">
          Not loaded. Try again.
        </span>
      )}
    </span>
  )
}
