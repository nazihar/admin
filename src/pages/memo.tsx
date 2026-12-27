import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ZoomInIcon, ZoomOutIcon } from "lucide-react"
import { Link, Navigate, useParams, useSearchParams } from "react-router"

import { LinkedText } from "@/components/linked-text"
import { LoadProblem } from "@/components/load-problem"
import { AnswerMemo, OwnMemoActions } from "@/components/memo-actions"
import { MemoDocument } from "@/components/memo-document"
import { MemoFilesCard } from "@/components/memo-files-card"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import { StatusBadge } from "@/components/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoment } from "@/lib/format"
import { memoQuery, useSeeMemo } from "@/lib/memo-api"
import {
  awayWords,
  describeMemoEvent,
  numberWithVersion,
  pathToMemo,
} from "@/lib/memo-words"
import { memoStatus, type Status } from "@/lib/status"
import type {
  MemoDetails,
  MemoStepStatus,
  MemoVersion,
} from "../../shared/memos"

const parents = [{ to: "/memos", label: "Memos" }]

export function MemoPage() {
  const { id = "" } = useParams()
  // What someone looks at in one memo never moves along to another.
  return <OneMemo key={id} id={id} />
}

function OneMemo({ id }: { id: string }) {
  const { data: memo, error, refetch } = useQuery(memoQuery(id))
  const { mutate: see } = useSeeMemo(id)
  const readAt = memo?.number ? memo.readAt : null

  // Whoever opens it has seen it, so the bell stops counting it.
  useEffect(() => {
    if (readAt) see(readAt)
  }, [readAt, see])

  if (error) {
    return (
      <>
        <PageHeader parents={parents} page="Memo" />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }
  if (!memo) {
    return (
      <>
        <PageHeader parents={parents} page="Memo" isLoading />
        <div className={layout}>
          <Loading>
            <Skeleton className="aspect-[1/1.414] w-full" />
          </Loading>
          <Loading>
            <ListSkeleton title="Signatures" withAvatar />
            <DetailsSkeleton title="History" />
          </Loading>
        </div>
      </>
    )
  }
  if (memo.status === "draft") {
    return <Navigate to={pathToMemo(id, "prepare")} replace />
  }
  return <MemoContent memo={memo} />
}

const layout =
  "grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"

function MemoContent({ memo }: { memo: MemoDetails }) {
  const [address, setAddress] = useSearchParams()
  const published = memo.versions.filter(({ publishedAt }) => publishedAt)
  const chosen = Number(address.get("version"))
  const version =
    published.find((one) => one.version === chosen) ?? published[0]

  function choose(next: number) {
    const changed = new URLSearchParams(address)
    if (next === published[0].version) changed.delete("version")
    else changed.set("version", String(next))
    setAddress(changed, { replace: true })
  }

  return (
    <>
      <PageHeader
        parents={parents}
        page={memo.number ?? "Memo"}
        title={version.subject}
        badge={<StatusBadge status={memoStatus[memo.status]} />}
        about={numberWithVersion(memo)}
        actions={
          <>
            <OwnMemoActions memo={memo} />
            {memo.isMyTurn && (
              <div className="hidden gap-2 md:flex">
                <AnswerMemo memo={memo} />
              </div>
            )}
          </>
        }
      />
      <div className={layout}>
        <div className="flex min-w-0 flex-col gap-3">
          <DocumentPart
            memo={memo}
            version={version}
            published={published}
            choose={choose}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {version.note && (
            <Card role="group" aria-label="What changed">
              <CardHeader className="border-b">
                <CardTitle>What changed</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                <LinkedText text={version.note} />
              </CardContent>
            </Card>
          )}
          <StepsCard
            memo={memo}
            version={version}
            isLatest={version === published[0]}
          />
          <MemoFilesCard memoId={memo.id} files={version.attachments} />
          <CopiesCard memo={memo} />
          <HistoryCard memo={memo} />
        </div>
      </div>
      {memo.isMyTurn && (
        <div className="sticky bottom-0 z-10 -mx-3 -mb-3 grid grid-cols-2 gap-2 border-t bg-background p-3 md:hidden">
          <AnswerMemo memo={memo} />
        </div>
      )}
    </>
  )
}

const zooms = [1, 1.25, 1.5, 2, 3]

function DocumentPart({
  memo,
  version,
  published,
  choose,
}: {
  memo: MemoDetails
  version: MemoVersion
  published: MemoVersion[]
  choose: (version: number) => void
}) {
  const [zoom, setZoom] = useState(1)
  const at = zooms.indexOf(zoom)

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {published.length > 1 && (
          <Select
            items={published.map(({ version }) => ({
              value: version,
              label: `Version ${version}`,
            }))}
            value={version.version}
            onValueChange={(next) => next && choose(next)}
          >
            <SelectTrigger aria-label="Version">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {published.map(({ id, version }) => (
                <SelectItem key={id} value={version}>
                  Version {version}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="Smaller"
            disabled={at === 0}
            onClick={() => setZoom(zooms[at - 1])}
          >
            <ZoomOutIcon />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Larger"
            disabled={at === zooms.length - 1}
            onClick={() => setZoom(zooms[at + 1])}
          >
            <ZoomInIcon />
          </Button>
        </div>
      </div>
      <MemoDocument
        key={version.id}
        memo={memo}
        version={version}
        zoom={zoom}
      />
    </>
  )
}

const stepStatus: Record<MemoStepStatus, Status | null> = {
  signed: "signed",
  returned: "returned",
  waiting: "pending",
  later: null,
}

/** Who signs this version, in their order. */
function StepsCard({
  memo,
  version,
  isLatest,
}: {
  memo: MemoDetails
  version: MemoVersion
  isLatest: boolean
}) {
  return (
    <Card role="group" aria-label="Signatures">
      <CardHeader className="border-b">
        <CardTitle>Signatures</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-4 text-sm">
          {version.steps.map((step) => {
            const { id, person, role, answeredAt, reason, position } = step
            const status = stepStatus[step.status]
            const canReplace =
              memo.canReplace &&
              isLatest &&
              position > 0 &&
              (step.status === "waiting" || step.status === "later")
            return (
              <li key={id} className="flex min-w-0 flex-col gap-1">
                <div className="flex items-start justify-between gap-2">
                  <PersonName name={person.fullName} code={person.code} />
                  {status && <StatusBadge status={status} />}
                </div>
                <span className="text-xs text-muted-foreground">
                  {role}
                  {answeredAt && `, ${formatMoment(answeredAt)}`}
                </span>
                {reason && <LinkedText text={reason} />}
                {step.awayUntil && (
                  <span className="text-xs text-muted-foreground">
                    {awayWords(step.awayUntil)}
                  </span>
                )}
                {step.isGone && (
                  <span className="text-xs text-destructive">
                    Can't sign anymore
                  </span>
                )}
                {canReplace && (
                  <Link
                    to={pathToMemo(memo.id, "replace", id)}
                    aria-label={`Someone else signs instead of ${person.fullName}`}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                      className: "self-start",
                    })}
                  >
                    Someone else signs
                  </Link>
                )}
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}

function CopiesCard({ memo }: { memo: MemoDetails }) {
  const { copied, canChangeCopied, id } = memo
  if (copied.length === 0 && !canChangeCopied) return null

  return (
    <Card role="group" aria-label="Copied to">
      <CardHeader className="border-b">
        <CardTitle>Copied to</CardTitle>
        {canChangeCopied && (
          <CardAction>
            <Link
              to={pathToMemo(id, "copies")}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Change
            </Link>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {copied.length === 0 ? (
          <p className="text-muted-foreground">Nobody</p>
        ) : (
          copied.map(({ code, fullName }) => (
            <PersonName key={code} name={fullName} code={code} />
          ))
        )}
      </CardContent>
    </Card>
  )
}

function HistoryCard({ memo }: { memo: MemoDetails }) {
  return (
    <Card role="group" aria-label="History">
      <CardHeader className="border-b">
        <CardTitle>History</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-4 text-sm">
          {memo.events.map((event) => (
            <li key={event.id} className="flex min-w-0 flex-col gap-1">
              <PersonName {...event.by} />
              <span className="text-xs text-muted-foreground">
                {describeMemoEvent(event)}, {formatMoment(event.at)}
              </span>
              {event.message && <LinkedText text={event.message} />}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
