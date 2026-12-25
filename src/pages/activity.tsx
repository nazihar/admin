import { useState } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { XIcon } from "lucide-react"
import { Link } from "react-router"

import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { activityKindLabels, describeActivity } from "@/lib/activity-words"
import { activityQuery } from "@/lib/api"
import { formatMoment } from "@/lib/format"
import { activityKinds, type ActivityEntry } from "../../shared/activity"

export function ActivityPage() {
  const [kinds, setKinds] = useState<string[]>([])
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetching } =
    useInfiniteQuery(activityQuery(kinds))
  const entries = data?.pages.flatMap((page) => page.entries)

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <FacetedFilter
          title="Kind"
          options={activityKinds.map((kind) => ({
            value: kind,
            label: activityKindLabels[kind],
          }))}
          selected={kinds}
          onChange={setKinds}
        />
        {kinds.length > 0 && (
          <Button variant="ghost" onClick={() => setKinds([])}>
            Reset
            <XIcon />
          </Button>
        )}
      </div>

      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : !entries ? (
        <Skeleton className="h-64" aria-label="Loading" />
      ) : (
        <Card>
          <CardHeader className="border-b">
            <CardTitle>Activity</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {entries.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Nothing recorded here yet.
              </p>
            )}
            <ol className="flex flex-col gap-4">
              {entries.map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))}
            </ol>
            {hasNextPage && (
              <Button
                variant="outline"
                className="self-center"
                disabled={isFetching}
                onClick={() => void fetchNextPage()}
              >
                Show older
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function Entry({ entry }: { entry: ActivityEntry }) {
  const { actor, employee, at } = entry

  return (
    <li className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-x-2">
        {actor ? <PersonName name={actor} code={null} /> : "The system"}
        <time dateTime={at} className="text-xs text-muted-foreground">
          {formatMoment(at)}
        </time>
      </div>
      <p className="break-words">{describeActivity(entry)}</p>
      {employee && employee.fullName !== actor && (
        <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
          For
          <Link
            to={`/employees/${employee.code}`}
            className="text-foreground hover:underline"
          >
            <PersonName name={employee.fullName} code={employee.code} />
          </Link>
        </p>
      )}
    </li>
  )
}
