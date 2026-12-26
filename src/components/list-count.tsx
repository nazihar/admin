import { Skeleton } from "@/components/ui/skeleton"
import { formatCount } from "@/lib/format"

/** How many rows a list shows, above the list. */
export function ListCount({
  count,
  one,
  many,
  note,
}: {
  /** Left out while the list loads. */
  count: number | undefined
  one: string
  many: string
  note?: string
}) {
  if (count === undefined) return <Skeleton className="h-4 w-20" />
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {formatCount(count, one, many)}
      {note && `. ${note}`}
    </p>
  )
}
