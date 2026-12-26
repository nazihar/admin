import { useQuery } from "@tanstack/react-query"

import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { SettingsBreadcrumb } from "@/components/settings-breadcrumb"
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
import { formatMoment } from "@/lib/format"
import { formatBytes, usageStatus, usedWords } from "@/lib/limits"
import {
  limitConsequences,
  limitLabels,
  shareUsed,
  type Usage,
} from "../../shared/limits"

export function UsagePage() {
  const { data: usage, error, refetch } = useQuery(usageQuery)

  return (
    <>
      <SettingsBreadcrumb page="Limits and backups" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : usage ? (
        <UsageCards usage={usage} />
      ) : (
        <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
          <ListSkeleton title="Free limits" rows={6} />
          <DetailsSkeleton title="Last backup" rows={1} />
        </Loading>
      )}
    </>
  )
}

function UsageCards({ usage }: { usage: Usage }) {
  const { limits, lastBackup } = usage
  return (
    <CardColumns>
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
    </CardColumns>
  )
}

function Limit({ limit: { name, used } }: { limit: Usage["limits"][number] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Progress value={Math.min(shareUsed(name, used ?? 0) * 100, 100)}>
        <ProgressLabel>{limitLabels[name]}</ProgressLabel>
        <span className="ml-auto">
          <StatusBadge status={usageStatus(name, used)} />
        </span>
      </Progress>
      <p className="text-sm text-muted-foreground">
        {used !== null && `${usedWords(name, used)}. `}
        {limitConsequences[name]}
      </p>
    </div>
  )
}
