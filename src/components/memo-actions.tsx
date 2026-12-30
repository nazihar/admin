import { useState, type ReactNode } from "react"
import { CheckIcon, CopyPlusIcon, PenLineIcon, Undo2Icon } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { FormField } from "@/components/form-field"
import { useLeave } from "@/components/modal"
import { Button, buttonVariants } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { WaitingButton } from "@/components/waiting-button"
import { memoMarksQuery, useChangeMemo, useStartMemo } from "@/lib/memo-api"
import { countOpen } from "@/lib/memo-review"
import {
  canUseAgain,
  latestOf,
  memoProblem,
  numberWithVersion,
  openWords,
  pathAfter,
  pathToMemo,
} from "@/lib/memo-words"
import { buttonTones } from "@/lib/status"
import { cn } from "@/lib/utils"
import { longestNote, type MemoDetails } from "../../shared/memos"

/** For the one whose turn it is. */
export function AnswerMemo({ memo }: { memo: MemoDetails }) {
  if (!memo.isMyTurn) return null
  return (
    <>
      <Link
        to={pathToMemo(memo.id, "return")}
        className={cn(buttonVariants(), buttonTones.orange)}
      >
        <Undo2Icon />
        Return
      </Link>
      {memo.kind !== "sign" ? (
        <ApproveMemo memo={memo} />
      ) : (
        <Link
          to={pathToMemo(memo.id, "sign")}
          className={cn(buttonVariants(), buttonTones.green)}
        >
          <PenLineIcon />
          Sign
        </Link>
      )}
    </>
  )
}

/** The same question as for a request. It needs no signature or password. */
function ApproveMemo({ memo }: { memo: MemoDetails }) {
  const navigate = useNavigate()
  const [isAsking, setIsAsking] = useState(false)
  const { mutateAsync, error, isPending, reset } = useChangeMemo(memo.id)
  const open = countOpen(useQuery(memoMarksQuery(memo.id)).data)
  // What they read stays what they approve, also if the memo changes meanwhile.
  const [version, setVersion] = useState(latestOf(memo))
  if (!version) return null
  const { steps, kind, subject } = version
  const next = steps[steps.findIndex(({ status }) => status === "waiting") + 1]
  const writer = memo.initiator.fullName

  async function approve() {
    try {
      await mutateAsync({ type: "approve", version: version!.id })
      // They can have gone on to something else meanwhile.
      if (window.location.pathname !== pathToMemo(memo.id)) return
      void navigate(pathAfter(memo.id, "approved"), { replace: true })
    } catch {
      // The question says why.
    }
  }

  return (
    <>
      <Button
        className={buttonTones.green}
        onClick={() => {
          setVersion(latestOf(memo))
          setIsAsking(true)
        }}
      >
        <CheckIcon />
        Approve
      </Button>
      <AskDialog
        isOpen={isAsking}
        close={() => {
          setIsAsking(false)
          reset()
        }}
        title="Approve this memo?"
        details={
          <div className="text-sm">
            <div className="font-medium break-words">{subject}</div>
            <div className="text-muted-foreground">
              {numberWithVersion(memo)}, from {writer}
            </div>
            {open > 0 && (
              <div className="mt-2">
                {openWords(open)}. You can approve anyway.
              </div>
            )}
          </div>
        }
        yes={
          <>
            <CheckIcon />
            Approve
          </>
        }
        tone="green"
        problem={memoProblem(error)}
        isPending={isPending}
        onYes={() => void approve()}
      >
        {next
          ? `${next.person.fullName} gets an email and answers next.`
          : kind === "paper"
            ? `You are the last one. ${writer} then prints it, and everyone signs on paper.`
            : "You are the last one, so the memo is approved then."}{" "}
        You can't change your answer afterwards.
      </AskDialog>
    </>
  )
}

/** What the initiator can do with a memo that was published. */
export function OwnMemoActions({ memo }: { memo: MemoDetails }) {
  const { id, canTakeBack, canCancel } = memo

  return (
    <>
      {canUseAgain(memo) && <UseAgain id={id} />}
      {canCancel && <CancelMemo id={id} />}
      {canTakeBack && <TakeBack id={id} />}
    </>
  )
}

/** Whether there is anything among them. */
export const hasOwnMemoActions = (memo: MemoDetails) =>
  canUseAgain(memo) || memo.canCancel || memo.canTakeBack

/** Goes on with a version that isn't sent yet. */
export const PrepareVersion = ({ memo }: { memo: MemoDetails }) =>
  hasNextVersion(memo) && (
    <Link to={pathToMemo(memo.id, "prepare")} className={buttonVariants()}>
      Prepare version {memo.versions[0].version}
    </Link>
  )

export const hasNextVersion = ({ canPrepare, status }: MemoDetails) =>
  canPrepare && status !== "draft"

/** Opens a new memo that is filled in from this one. */
function UseAgain({ id }: { id: string }) {
  const leave = useLeave()
  const { mutate, isPending, error } = useStartMemo()
  return (
    <>
      <WaitingButton
        variant="outline"
        waiting="Opening…"
        isWaiting={isPending}
        onClick={() =>
          mutate(
            { from: "memo", id },
            { onSuccess: ({ id }) => leave(pathToMemo(id, "prepare")) }
          )
        }
      >
        <CopyPlusIcon />
        Use again
      </WaitingButton>
      {error && (
        <p role="alert" className="order-last w-full text-sm text-destructive">
          {memoProblem(error)}
        </p>
      )}
    </>
  )
}

function Ask({
  id,
  label,
  title,
  yes,
  tone,
  details,
  change,
  children,
}: {
  id: string
  label: string
  title: string
  yes: string
  tone?: "violet"
  details?: ReactNode
  change: Parameters<ReturnType<typeof useChangeMemo>["mutate"]>[0]
  children: ReactNode
}) {
  const [isAsking, setIsAsking] = useState(false)
  const { mutate, error, isPending, reset } = useChangeMemo(id)
  const close = () => {
    setIsAsking(false)
    reset()
  }

  return (
    <>
      <Button variant="outline" onClick={() => setIsAsking(true)}>
        {label}
      </Button>
      <AskDialog
        isOpen={isAsking}
        close={close}
        title={title}
        details={details}
        yes={yes}
        tone={tone}
        problem={memoProblem(error)}
        isPending={isPending}
        onYes={() => mutate(change, { onSuccess: close })}
      >
        {children}
      </AskDialog>
    </>
  )
}

const TakeBack = ({ id }: { id: string }) => (
  <Ask
    id={id}
    label="Take back"
    title="Take this memo back?"
    yes="Take back"
    tone="violet"
    change={{ type: "take-back" }}
  >
    Nobody can sign or approve it anymore. You can then prepare the next version
    and publish that one.
  </Ask>
)

function CancelMemo({ id }: { id: string }) {
  const [reason, setReason] = useState("")
  return (
    <Ask
      id={id}
      label="Cancel memo"
      title="Cancel this memo?"
      yes="Cancel the memo"
      details={
        <FormField id="cancel-reason" label="Reason (optional)">
          <Textarea
            id="cancel-reason"
            placeholder="Why it is no longer needed"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={longestNote}
          />
        </FormField>
      }
      change={{ type: "cancel", reason: reason.trim() || null }}
    >
      Nobody can sign or approve it anymore. It stays in the list with its
      number and history.
    </Ask>
  )
}
