import { useQuery } from "@tanstack/react-query"

import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import { EmptyState } from "@/components/empty-state"
import { SettingsHeader } from "@/components/settings-header"
import { LoadProblem } from "@/components/load-problem"
import { StatusBadge } from "@/components/status-badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Progress, ProgressLabel } from "@/components/ui/progress"
import { usageQuery } from "@/lib/api"
import { formatCount, formatDay, formatMoment } from "@/lib/format"
import { formatBytes, usageStatus, usedWords } from "@/lib/limits"
import {
  limitConsequences,
  limitLabels,
  shareUsed,
  type FileOwner,
  type FilesUsage,
  type Usage,
} from "../../shared/limits"

export function UsagePage() {
  const { data: usage, error, refetch } = useQuery(usageQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader page="Limits and backups" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : usage ? (
        <UsageCards usage={usage} />
      ) : (
        <Loading>
          <ListSkeleton title="Free limits" rows={6} />
          <DetailsSkeleton title="Last backup" rows={1} />
        </Loading>
      )}
    </div>
  )
}

function UsageCards({ usage }: { usage: Usage & { files: FilesUsage } }) {
  const { limits, lastBackup, files } = usage
  return (
    <div className="flex flex-col gap-4">
      <Card role="group" aria-label="Free limits">
        <CardHeader className="border-b">
          <CardTitle>Free limits</CardTitle>
          <CardDescription>
            Read once a night. You'll see a warning on the home page from 70%.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {limits.map((limit) => (
            <Limit key={limit.name} limit={limit} />
          ))}
        </CardContent>
      </Card>
      <FilesCard files={files} />
      <Card role="group" aria-label="Last backup">
        <CardHeader className="border-b">
          <CardTitle>Last backup</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {lastBackup
            ? `${formatMoment(lastBackup.at)}, ${formatBytes(lastBackup.size)}. It was restored as a test.`
            : "There isn't one yet. The first is made tonight."}
        </CardContent>
      </Card>
    </div>
  )
}

const ownerLabels: Record<FileOwner, string> = {
  document: "Documents of employees",
  leave: "Leave",
  equipment: "Equipment",
  office: "Office requests",
  notice: "Notices",
  task: "Tasks",
  memo: "Memos",
  removed: "Removed, deleted after 30 days",
}

function FilesCard({ files: { places, largest } }: { files: FilesUsage }) {
  return (
    <Card role="group" aria-label="Space for files">
      <CardHeader className="border-b">
        <CardTitle>Space for files</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {places.length === 0 ? (
          <EmptyState title="No files yet" />
        ) : (
          <dl className="grid gap-3 sm:grid-cols-2">
            {places.map(({ place, count, size }) => (
              <div key={place}>
                <dt className="text-xs text-muted-foreground">
                  {ownerLabels[place]}
                </dt>
                <dd>
                  {formatBytes(size)} in {formatCount(count, "file", "files")}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {largest.length > 0 && (
          <div>
            <h3 className="mb-1 text-xs text-muted-foreground">
              The largest files
            </h3>
            <ul className="flex flex-col gap-1">
              {largest.map(({ id, place, size, addedAt }) => (
                <li key={id}>
                  {formatBytes(size)}, {ownerLabels[place]}, added on{" "}
                  {formatDay(addedAt)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Limit({ limit: { name, used } }: { limit: Usage["limits"][number] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Progress value={Math.min(shareUsed(name, used ?? 0) * 100, 100)}>
        <ProgressLabel>{limitLabels[name]}</ProgressLabel>
        {name !== "cloudflare_time" && (
          <span className="ml-auto">
            <StatusBadge status={usageStatus(name, used)} />
          </span>
        )}
      </Progress>
      <p className="text-sm text-muted-foreground">
        {used !== null && `${usedWords(name, used)}. `}
        {limitConsequences[name]}
      </p>
    </div>
  )
}
