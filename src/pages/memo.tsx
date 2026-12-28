import { useEffect, useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { MessagesSquareIcon, ZoomInIcon, ZoomOutIcon } from "lucide-react"
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router"

import { LinkedText } from "@/components/linked-text"
import { LoadProblem } from "@/components/load-problem"
import { AnswerMemo, OwnMemoActions } from "@/components/memo-actions"
import { MemoDocument } from "@/components/memo-document"
import { MemoFilesCard } from "@/components/memo-files-card"
import { MemoPrint } from "@/components/memo-print"
import { Modal, useLeave } from "@/components/modal"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { ReviewMarks } from "@/components/review-marks"
import { ReviewPanel } from "@/components/review-panel"
import { ReviewTools, toolHelp } from "@/components/review-tools"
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useMemoReview, type MemoReview } from "@/hooks/use-memo-review"
import { usePageDrawer } from "@/hooks/use-page-drawer"
import { largestZoom } from "@/hooks/use-pinch"
import { useConverterInAdvance } from "@/lib/converter-files"
import { formatMoment } from "@/lib/format"
import { memoQuery, useSeeMemo } from "@/lib/memo-api"
import { countOpen } from "@/lib/memo-review"
import {
  awayWords,
  describeMemoEvent,
  numberWithVersion,
  pathToMemo,
} from "@/lib/memo-words"
import { memoStatus, type Status } from "@/lib/status"
import { selectedWords } from "@/lib/selected-words"
import type {
  MemoDetails,
  MemoMark,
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
  // Such as after a return, which needs a new Word file.
  useConverterInAdvance(memo?.canPrepare ?? false)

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
  const review = useMemoReview(memo, version)
  const { marks, draft, tool } = review
  // Beside the page there is only room for the panel on a computer.
  const isWide = useMediaQuery("(min-width: 1024px)")
  const [tab, setTab] = useState("details")
  const navigate = useNavigate()
  const drawer = usePageDrawer("review")
  const isDrawerOpen = memo.canReview && !isWide && drawer.value !== null

  function withVersion(next: number) {
    const changed = new URLSearchParams(address)
    changed.delete("review")
    if (next === published[0].version) changed.delete("version")
    else changed.set("version", String(next))
    return changed
  }
  const choose = (next: number) =>
    setAddress(withVersion(next), { replace: true })

  function showPanel() {
    if (isWide) setTab("review")
    else if (!isDrawerOpen) void navigate(drawer.path)
  }

  const place: MemoReview["place"] = (page, shape) => {
    review.place(page, shape)
    // A drawing can have more lines, so on a phone the drawer waits.
    if (isWide || shape.kind !== "pen") showPanel()
  }

  const details = (
    <>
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
    </>
  )
  const open = countOpen(marks)
  const hasBar = memo.isMyTurn || memo.canReview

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
              <div className="hidden gap-2 lg:flex">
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
            tools={isWide && memo.canMark && <ReviewTools review={review} />}
          >
            {(page) =>
              memo.canReview && (
                <ReviewMarks
                  review={{ ...review, place }}
                  page={page}
                  canMove={!isDrawerOpen}
                  onOpen={(mark) => {
                    review.choose(mark)
                    showPanel()
                  }}
                />
              )
            }
          </DocumentPart>
          {tool === "highlight" && <SelectionWatcher place={place} />}
        </div>
        {isWide && memo.canReview ? (
          <Tabs
            value={tab}
            onValueChange={(next: string) => setTab(next)}
            className="sticky top-16 -m-1 max-h-[calc(100svh-5rem)] min-w-0 gap-4 overflow-y-auto p-1"
          >
            <TabsList>
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="review">
                Review
                {open > 0 && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {open}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="details" className="flex flex-col gap-4">
              {details}
            </TabsContent>
            <TabsContent value="review" className="flex flex-col gap-4">
              <ReviewPanel
                review={review}
                onSaved={() => {}}
                onGoTo={(mark) => {
                  review.goTo(mark)
                  if (mark.version !== version.version) choose(mark.version)
                }}
              />
            </TabsContent>
          </Tabs>
        ) : (
          <div className="flex min-w-0 flex-col gap-4">{details}</div>
        )}
      </div>
      {hasBar && (
        <div className="sticky bottom-0 z-10 -mx-3 -mb-3 flex flex-col gap-2 border-t bg-background p-3 lg:hidden">
          {memo.canReview && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {draft && !isDrawerOpen ? (
                <>
                  <Button variant="outline" onClick={review.discard}>
                    Discard
                  </Button>
                  <Button onClick={showPanel}>Continue</Button>
                </>
              ) : (
                <>
                  {memo.canMark && <ReviewTools review={review} />}
                  <Button
                    variant="outline"
                    className="ml-auto"
                    onClick={showPanel}
                  >
                    <MessagesSquareIcon />
                    Review
                    {open > 0 && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {open}
                      </span>
                    )}
                  </Button>
                </>
              )}
            </div>
          )}
          {tool && (
            <p role="status" className="text-xs text-muted-foreground">
              {toolHelp[tool]}
            </p>
          )}
          {memo.isMyTurn && (
            <div className="grid grid-cols-2 gap-2">
              <AnswerMemo memo={memo} />
            </div>
          )}
        </div>
      )}
      {isDrawerOpen && (
        <Modal title="Review" parent={drawer.page} isDetails>
          <DrawerPanel
            review={review}
            page={drawer.page}
            pathTo={(mark) => `?${withVersion(mark.version)}`}
          />
        </Modal>
      )}
    </>
  )
}

/** The panel on a phone. It closes to show a mark on its page. */
function DrawerPanel({
  review,
  page,
  pathTo,
}: {
  review: MemoReview
  /** The address behind the drawer. */
  page: string
  pathTo: (mark: MemoMark) => string
}) {
  const leave = useLeave()
  const { pathname } = new URL(page, window.location.origin)
  return (
    <ReviewPanel
      review={review}
      onSaved={() => leave(page)}
      onGoTo={(mark) => {
        review.goTo(mark)
        leave(pathname + pathTo(mark))
      }}
    />
  )
}

/** Highlights the words that someone selects, once they let go. */
function SelectionWatcher({ place }: { place: MemoReview["place"] }) {
  useEffect(() => {
    const handleUp = () => {
      const selection = window.getSelection()
      const words = selectedWords(selection)
      if (!words) return
      selection?.removeAllRanges()
      place(words.page, { kind: "highlight", areas: words.areas })
    }
    document.addEventListener("pointerup", handleUp)
    return () => document.removeEventListener("pointerup", handleUp)
  })
  return null
}

const zooms = [1, 1.25, 1.5, 2, 3, largestZoom]

function DocumentPart({
  memo,
  version,
  published,
  choose,
  tools,
  children,
}: {
  memo: MemoDetails
  version: MemoVersion
  published: MemoVersion[]
  choose: (version: number) => void
  tools: ReactNode
  /** What lies on a page. */
  children: (page: number) => ReactNode
}) {
  const [zoom, setZoom] = useState(1)
  // Two fingers can leave it between these steps.
  const smaller = zooms.findLast((one) => one < zoom)
  const larger = zooms.find((one) => one > zoom)

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 lg:sticky lg:top-12 lg:z-10 lg:-my-2 lg:bg-background lg:py-2">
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
        {tools}
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="Smaller"
            disabled={!smaller}
            onClick={() => smaller && setZoom(smaller)}
          >
            <ZoomOutIcon />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Larger"
            disabled={!larger}
            onClick={() => larger && setZoom(larger)}
          >
            <ZoomInIcon />
          </Button>
          <MemoPrint memo={memo} version={version} />
        </div>
      </div>
      <MemoDocument
        key={version.id}
        memo={memo}
        version={version}
        zoom={zoom}
        onZoom={setZoom}
      >
        {children}
      </MemoDocument>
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
