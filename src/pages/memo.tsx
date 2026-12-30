import {
  useEffect,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react"
import { useQuery } from "@tanstack/react-query"
import {
  ArrowDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  MessagesSquareIcon,
  XIcon,
} from "lucide-react"
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router"

import { LinkedText } from "@/components/linked-text"
import { AttachmentBar, AttachmentView } from "@/components/attachment-view"
import { DocumentTabs } from "@/components/document-tabs"
import { ZoomButtons } from "@/components/zoom-buttons"
import { LoadProblem } from "@/components/load-problem"
import {
  AnswerMemo,
  hasNextVersion,
  hasOwnMemoActions,
  PrepareVersion,
  OwnMemoActions,
} from "@/components/memo-actions"
import { goToOwnPlace, MemoDocument } from "@/components/memo-document"
import { PaperCard, PaperNote } from "@/components/memo-paper"
import { MemoPrint } from "@/components/memo-print"
import { Modal, useLeave } from "@/components/modal"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { ReviewEntry } from "@/components/review-entry"
import { ReviewMarks } from "@/components/review-marks"
import { ReviewPanel, showComments } from "@/components/review-panel"
import { ReviewTools, toolHelp } from "@/components/review-tools"
import { MarkForm, WordActions } from "@/components/review-writing"
import { SideScroll } from "@/components/side-scroll"
import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import { StatusBadge } from "@/components/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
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
import { useKeyboard } from "@/hooks/use-keyboard"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useRoomBelow } from "@/hooks/use-room-below"
import { useMemoReview, type MemoReview } from "@/hooks/use-memo-review"
import { usePageDrawer } from "@/hooks/use-page-drawer"
import { useOpenedFile } from "@/hooks/use-opened-file"
import { useConverterInAdvance } from "@/lib/converter-files"
import { formatMoment } from "@/lib/format"
import { memoQuery, useSeeMemo } from "@/lib/memo-api"
import { markBeside } from "@/lib/memo-review"
import {
  awayWords,
  describeMemoEvent,
  doneWords,
  numberWithVersion,
  pathToMemo,
  signerWords,
} from "@/lib/memo-words"
import { alertTones, badgeTones, memoStatus, type Status } from "@/lib/status"
import { cn } from "@/lib/utils"
import type {
  MemoDetails,
  MemoFile,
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

  // Whoever opens it has seen it, so it isn't new anymore.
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
  const { marks } = review
  // Beside the page there is only room for the panel on a computer.
  const isWide = useMediaQuery("(min-width: 1024px)")
  const [tab, setTab] = useState("comments")
  const [isHidden, setIsHidden] = useState(false)
  const [isPlaceSeen, setIsPlaceSeen] = useState(true)
  const navigate = useNavigate()
  const drawer = usePageDrawer("review")
  const isDrawerOpen = memo.canReview && !isWide && drawer.value !== null
  // A link can ask for the comments too. On a computer they are beside it.
  const isAsked = isWide && drawer.value !== null
  const isClosed = isWide && isHidden && !isAsked
  const side = useRoomBelow()
  const {
    file,
    open: openFile,
    place,
  } = useOpenedFile([...(version.paper?.files ?? []), ...version.attachments])
  const hasPanel = isWide && memo.canReview && !isClosed
  const done = doneWords(memo, address.get("done"))

  function withVersion(next: number) {
    const changed = new URLSearchParams(address)
    changed.delete("review")
    if (next === published[0].version) changed.delete("version")
    else changed.set("version", String(next))
    return changed
  }
  const choose = (next: number) =>
    setAddress(withVersion(next), { replace: true })

  function goTo(mark: MemoMark) {
    openFile(null)
    review.goTo(mark)
    if (mark.version !== version.version) choose(mark.version)
  }

  function open(mark: MemoMark) {
    if (!isWide) return goTo(mark)
    review.choose(mark)
    setTab("comments")
    setIsHidden(false)
  }

  /** On an empty place of the page. A phone has a button for it. */
  function clearChosen(event: MouseEvent<HTMLElement>) {
    const { target } = event
    // The click was on a highlight or a drawing.
    if (event.isDefaultPrevented()) return
    const isEmpty = target instanceof Element && !target.closest("button, a")
    if (isWide && isEmpty) review.setChosen(null)
  }

  const canClear = isWide && review.chosen !== null && !review.draft
  const { setChosen } = review
  useEffect(() => {
    if (!canClear) return
    const listen = (event: KeyboardEvent) => {
      // A menu or a drawer that is open closes first.
      const isOpen = document.querySelector("[role=menu], [role=dialog]")
      if (event.key === "Escape" && !isOpen) setChosen(null)
    }
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [canClear, setChosen])

  function hide(next: boolean) {
    setIsHidden(next)
    if (isAsked) void navigate(drawer.page, { replace: true })
  }

  function show(next: string) {
    setTab(next)
    if (isAsked) void navigate(drawer.page, { replace: true })
  }

  function handleSaved(id: string) {
    if (!isWide) return
    review.setChosen(id)
    setTab("comments")
  }

  const details = (
    <>
      {version.paper && (
        <PaperCard
          paper={version.paper}
          changePath={memo.canAddPaper ? pathToMemo(memo.id, "paper") : null}
        />
      )}
      <StepsCard
        memo={memo}
        version={version}
        isLatest={version === published[0]}
      />
      <CopiesCard memo={memo} />
      <HistoryCard memo={memo} />
    </>
  )
  const count = (marks ?? []).filter((mark) => !mark.resolved).length
  const signsHere =
    version.kind === "sign" && memo.isMyTurn && version === published[0]

  return (
    <>
      <PageHeader
        parents={parents}
        page={memo.number ?? "Memo"}
        kind="Memo"
        title={version.subject}
        badge={<MemoBadge memo={memo} latest={published[0]} />}
        about={[
          numberWithVersion(memo),
          `from ${memo.isMine ? "you" : memo.initiator.fullName}`,
        ].join(" · ")}
        actions={hasOwnMemoActions(memo) && <OwnMemoActions memo={memo} />}
        // The bottom of a phone is for reviewing.
        mainOnPhone="page"
        main={
          (hasNextVersion(memo) || (memo.isMyTurn && isWide)) && (
            <>
              <PrepareVersion memo={memo} />
              {memo.isMyTurn && (
                <div className="hidden gap-2 lg:flex">
                  <AnswerMemo memo={memo} />
                </div>
              )}
            </>
          )
        }
      />
      {memo.status === "paper" && !done && (
        <PaperNote memo={memo} version={published[0]} />
      )}
      {done && (
        <Alert role="status" className={alertTones.green}>
          <CircleCheckIcon />
          <AlertTitle>{done}</AlertTitle>
        </Alert>
      )}
      <div className={isClosed ? "min-w-0" : layout}>
        <div className="flex min-w-0 flex-col gap-3" onClick={clearChosen}>
          {version.note && (
            <Alert role="group" aria-label="What changed">
              <AlertTitle>What changed in version {version.version}</AlertTitle>
              <AlertDescription>
                <LinkedText text={version.note} />
              </AlertDescription>
            </Alert>
          )}
          <DocumentPart
            memo={memo}
            version={version}
            published={published}
            file={file}
            onOpen={openFile}
            place={place}
            choose={(next) => {
              choose(next)
              showComments(next)
            }}
            onPlace={setIsPlaceSeen}
            tools={isWide && memo.canMark && <ReviewTools review={review} />}
            others={
              isWide &&
              signsHere && (
                <Button variant="outline" onClick={goToOwnPlace}>
                  Go to where you sign
                </Button>
              )
            }
            last={
              isClosed && (
                <Button variant="outline" onClick={() => hide(false)}>
                  <MessagesSquareIcon />
                  Show comments
                  <Count count={count} />
                </Button>
              )
            }
          >
            {(page) =>
              memo.canReview && (
                <ReviewMarks
                  review={review}
                  page={page}
                  canMove={!isDrawerOpen}
                  isWide={isWide}
                  onOpen={open}
                  onSaved={handleSaved}
                />
              )
            }
          </DocumentPart>
        </div>
        {hasPanel ? (
          <Tabs
            value={isAsked ? "comments" : tab}
            onValueChange={show}
            ref={side}
            className="sticky top-14 flex min-w-0 flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <TabsList>
                <TabsTrigger value="comments">
                  Comments
                  <Count count={count} />
                </TabsTrigger>
                <TabsTrigger value="details">Details</TabsTrigger>
              </TabsList>
              <Button variant="outline" onClick={() => hide(true)}>
                Hide
              </Button>
            </div>
            <TabsContent
              value="comments"
              className="flex min-h-0 flex-col gap-3"
            >
              <ReviewPanel
                review={review}
                hint={
                  file
                    ? "Comments are about the memo"
                    : "Select words on the page to comment on them"
                }
                isBeside
                onGoTo={goTo}
              />
            </TabsContent>
            <TabsContent value="details" className="flex min-h-0 flex-col">
              <SideScroll>{details}</SideScroll>
            </TabsContent>
          </Tabs>
        ) : (
          !isClosed && (
            <div className="flex min-w-0 flex-col gap-4">{details}</div>
          )
        )}
      </div>
      {!isWide && (memo.isMyTurn || memo.canReview) && (
        <PhoneBar
          memo={memo}
          review={review}
          count={count}
          panelPath={drawer.path}
          withPlace={signsHere && !isPlaceSeen && !file}
          isReadingFile={file !== null}
          onGoTo={goTo}
        />
      )}
      {isDrawerOpen && (
        <Modal title="Comments" parent={drawer.page} isDetails>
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

const Count = ({ count }: { count: number }) =>
  count > 0 && (
    <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
  )

/** While it waits, people want to know for whom. */
function MemoBadge({
  memo,
  latest,
}: {
  memo: MemoDetails
  latest: MemoVersion
}) {
  const next = latest.steps.find(({ status }) => status === "waiting")
  if (memo.status !== "waiting" || !next) {
    return <StatusBadge status={memoStatus[memo.status]} />
  }
  return (
    <Badge className={badgeTones.amber}>
      Waiting for {memo.isMyTurn ? "you" : next.person.fullName}
    </Badge>
  )
}

/**
 * What a phone has instead of the tools and the panel. It stays at the bottom,
 * so the page is in sight while someone reads or writes a comment.
 */
function PhoneBar({
  memo,
  review,
  count,
  panelPath,
  withPlace,
  isReadingFile,
  onGoTo,
}: {
  memo: MemoDetails
  review: MemoReview
  count: number
  /** The address of the drawer with every comment. */
  panelPath: string
  /** Whether the place to sign is somewhere else on the page. */
  withPlace: boolean
  /** An attachment is open, which nobody marks. */
  isReadingFile: boolean
  onGoTo: (mark: MemoMark) => void
}) {
  const { draft, words, tool, chosen, listed, setChosen } = review
  const bottom = useKeyboard()
  const mark = review.marks?.find(({ id }) => id === chosen)
  const isReading = !draft && !words && !tool

  return (
    <div
      className="sticky z-10 -mx-3 -mb-3 flex flex-col gap-3 border-t bg-background p-3"
      style={{ bottom }}
    >
      {withPlace && isReading && !mark && (
        <Button
          variant="outline"
          className="absolute bottom-full left-1/2 mb-3 -translate-x-1/2 rounded-full bg-background shadow-md dark:bg-background"
          onClick={goToOwnPlace}
        >
          Go to where you sign
          <ArrowDownIcon />
        </Button>
      )}
      {draft ? (
        <MarkForm review={review} onSaved={() => {}} />
      ) : words ? (
        <div className="flex justify-center">
          <WordActions review={review} />
        </div>
      ) : mark && !tool ? (
        <>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous comment"
              disabled={listed.length < 2}
              onClick={() => onGoTo(markBeside(listed, chosen, -1)!)}
            >
              <ChevronLeftIcon />
            </Button>
            <span className="text-sm text-muted-foreground tabular-nums">
              {listed.findIndex(({ id }) => id === chosen) + 1} of{" "}
              {listed.length} {review.list}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next comment"
              disabled={listed.length < 2}
              onClick={() => onGoTo(markBeside(listed, chosen, 1)!)}
            >
              <ChevronRightIcon />
            </Button>
            <Link
              to={panelPath}
              className={cn(buttonVariants({ variant: "outline" }), "ml-auto")}
            >
              See all
            </Link>
            <Button
              variant="outline"
              size="icon"
              aria-label="Close"
              onClick={() => setChosen(null)}
            >
              <XIcon />
            </Button>
          </div>
          <div className="-m-1 max-h-[40svh] overflow-y-auto p-1">
            <ReviewEntry
              key={mark.id}
              mark={mark}
              review={review}
              withVersion={memo.version > 1}
              isChosen
              isPlain
              onGoTo={() => onGoTo(mark)}
              // The next one that is still open, if there is any.
              onDone={() => {
                const next = markBeside(listed, chosen, 1)
                if (next && next.id !== chosen) onGoTo(next)
                else setChosen(null)
              }}
            />
          </div>
        </>
      ) : (
        <>
          {memo.canReview && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {memo.canMark && !isReadingFile && (
                <ReviewTools review={review} withHighlight />
              )}
              <Link
                to={panelPath}
                aria-label={`Comments, ${count} open`}
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "ml-auto"
                )}
              >
                <MessagesSquareIcon />
                <span className="tabular-nums">{count}</span>
              </Link>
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
        </>
      )}
    </div>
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
      hint="Close this and choose Comment to add one"
      onGoTo={(mark) => {
        review.goTo(mark)
        leave(pathname + pathTo(mark))
      }}
    />
  )
}

function DocumentPart({
  memo,
  version,
  published,
  choose,
  file,
  onOpen,
  place,
  onPlace,
  tools,
  others,
  last,
  children,
}: {
  memo: MemoDetails
  version: MemoVersion
  published: MemoVersion[]
  choose: (version: number) => void
  /** The attachment that is open instead of the memo. */
  file: MemoFile | null
  onOpen: (id: string | null) => void
  place: RefObject<HTMLDivElement | null>
  onPlace: (isSeen: boolean) => void
  /** For marking the page. */
  tools: ReactNode
  /** On the other side, before and after the usual buttons. */
  others: ReactNode
  last: ReactNode
  /** What lies on a page. */
  children: (page: number) => ReactNode
}) {
  const [zoom, setZoom] = useState(1)
  const [fileZoom, setFileZoom] = useState(1)
  return (
    <>
      <div ref={place} className="-mb-3" />
      <div className="flex flex-col gap-2 lg:sticky lg:top-12 lg:z-10 lg:-my-2 lg:bg-background lg:py-2">
        <DocumentTabs
          paper={version.paper?.files}
          files={version.attachments}
          opened={file?.id ?? null}
          onOpen={(id) => {
            onOpen(id)
            setFileZoom(1)
          }}
        />
        {file ? (
          <AttachmentBar
            key={file.id}
            memoId={memo.id}
            file={file}
            zoom={<ZoomButtons zoom={fileZoom} onZoom={setFileZoom} />}
          >
            {last}
          </AttachmentBar>
        ) : (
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
            {tools}
            <div className="ml-auto flex flex-wrap items-center gap-1">
              {others}
              <ZoomButtons zoom={zoom} onZoom={setZoom} />
              <MemoPrint memo={memo} version={version} />
              {last}
            </div>
          </div>
        )}
      </div>
      {file && (
        <AttachmentView
          key={file.id}
          memoId={memo.id}
          file={file}
          zoom={fileZoom}
          onZoom={setFileZoom}
        />
      )}
      {/* It stays, so it is there at once when someone comes back. */}
      <div hidden={file !== null} className="min-w-0">
        <MemoDocument
          key={version.id}
          memo={memo}
          version={version}
          zoom={zoom}
          onZoom={setZoom}
          onPlace={onPlace}
        >
          {children}
        </MemoDocument>
      </div>
    </>
  )
}

const stepStatus: Record<MemoStepStatus, Status | null> = {
  signed: "signed",
  returned: "returned",
  waiting: "pending",
  later: null,
}

/** Who signs or approves this version, in their order. */
function StepsCard({
  memo,
  version,
  isLatest,
}: {
  memo: MemoDetails
  version: MemoVersion
  isLatest: boolean
}) {
  const isSigned = version.kind === "sign"
  const title = isSigned ? "Signatures" : "Approvals"
  return (
    <Card role="group" aria-label={title}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-4 text-sm">
          {version.steps.map((step) => {
            const { id, person, answeredAt, reason, position } = step
            const words = signerWords(step)
            const status =
              isSigned || step.status !== "signed"
                ? stepStatus[step.status]
                : // Whoever wrote it only published it.
                  position > 0
                  ? "approved"
                  : null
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
                {words && (
                  <span className="text-xs text-muted-foreground">{words}</span>
                )}
                {answeredAt && (
                  <span className="text-xs text-muted-foreground">
                    {formatMoment(answeredAt)}
                  </span>
                )}
                {reason && <LinkedText text={reason} />}
                {step.awayUntil && (
                  <span className="text-xs text-muted-foreground">
                    {awayWords(step.awayUntil)}
                  </span>
                )}
                {step.isGone && (
                  <span className="text-xs text-destructive">
                    Can't {isSigned ? "sign" : "approve"} anymore
                  </span>
                )}
                {canReplace && (
                  <Link
                    to={pathToMemo(memo.id, "replace", id)}
                    aria-label={`Someone else ${isSigned ? "signs" : "approves"} instead of ${person.fullName}`}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "self-start"
                    )}
                  >
                    Someone else {isSigned ? "signs" : "approves"}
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
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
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
