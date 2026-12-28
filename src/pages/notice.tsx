import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, Outlet, useParams } from "react-router"

import { AttachedFilesCard } from "@/components/attached-files-card"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { noticeStatus } from "@/components/notice-item"
import { PersonName } from "@/components/person"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { StatusBadge } from "@/components/status-badge"
import { WaitingButton } from "@/components/waiting-button"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  noticeQuery,
  Refused,
  useIsHr,
  useReadNotice,
  useRemoveNotice,
} from "@/lib/api"
import { formatDate, formatDay } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { NoticeDetails } from "../../shared/notices"

export function NoticePage() {
  const { id = "" } = useParams()
  const { data: notice, error, refetch } = useQuery(noticeQuery(id))
  const { mutate: markRead } = useReadNotice()
  const isNew = notice?.isNew ?? false

  // Whoever opens it has seen it, so the bell stops counting it.
  useEffect(() => {
    if (isNew) markRead(id)
  }, [id, isNew, markRead])

  return (
    <Modal title={notice?.title ?? "Notice"} parent="/notices" isDetails>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : notice ? (
        <div className="flex flex-col gap-4">
          <NoticeCard notice={notice} />
          <AttachedFilesCard place="notice" id={notice.id} />
        </div>
      ) : (
        <Loading>
          <DetailsSkeleton />
        </Loading>
      )}
      <Outlet />
    </Modal>
  )
}

function NoticeCard({ notice }: { notice: NoticeDetails }) {
  const isHr = useIsHr()
  const [isRemoving, setIsRemoving] = useState(false)

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>{formatDay(notice.writtenAt)}</CardTitle>
        <CardAction>
          {/* It is open now, so it is no longer new. */}
          <StatusBadge status={noticeStatus({ ...notice, isNew: false })} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <p className="break-words whitespace-pre-line">{notice.body}</p>
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Written by</dt>
            <dd className="mt-1">
              <PersonName {...notice.writtenBy} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              On the home page until
            </dt>
            <dd>{formatDate(notice.shownUntil)}</dd>
          </div>
          {notice.changedAt && (
            <div>
              <dt className="text-xs text-muted-foreground">Changed on</dt>
              <dd>{formatDay(notice.changedAt)}</dd>
            </div>
          )}
        </dl>
      </CardContent>
      {isHr && (
        <CardFooter className="flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => setIsRemoving(true)}>
            Remove
          </Button>
          <Link
            to={`/notices/${notice.id}/edit`}
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Edit
          </Link>
        </CardFooter>
      )}

      <Dialog open={isRemoving} onOpenChange={setIsRemoving}>
        <DialogContent>
          <RemoveNotice id={notice.id} close={() => setIsRemoving(false)} />
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function RemoveNotice({ id, close }: { id: string; close: () => void }) {
  const leave = useLeave()
  const { mutate, error, isPending } = useRemoveNotice(id)

  return (
    <>
      <DialogHeader>
        <DialogTitle>Remove this notice?</DialogTitle>
        <DialogDescription>
          Nobody can read it anymore, and you can't bring it back.
        </DialogDescription>
      </DialogHeader>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {error &&
          (error instanceof Refused
            ? "Someone may have already removed this. Reload the page to see."
            : "Not removed. Check your connection, then try again.")}
      </p>
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          Keep it
        </Button>
        <WaitingButton
          variant="destructive"
          isWaiting={isPending}
          onClick={() =>
            mutate(undefined, { onSuccess: () => leave("/notices") })
          }
        >
          Remove notice
        </WaitingButton>
      </DialogFooter>
    </>
  )
}
