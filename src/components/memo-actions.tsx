import { useState, type ReactNode } from "react"
import { CopyPlusIcon, PenLineIcon, Undo2Icon } from "lucide-react"
import { Link } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { FormField } from "@/components/form-field"
import { useLeave } from "@/components/modal"
import { Button, buttonVariants } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { WaitingButton } from "@/components/waiting-button"
import { useChangeMemo, useStartMemo } from "@/lib/memo-api"
import { canUseAgain, memoProblem, pathToMemo } from "@/lib/memo-words"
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
      <Link
        to={pathToMemo(memo.id, "sign")}
        className={cn(buttonVariants(), buttonTones.green)}
      >
        <PenLineIcon />
        Sign
      </Link>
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
    Nobody can sign it anymore. You can then prepare the next version and
    publish that one.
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
      Nobody can sign it anymore. It stays in the list with its number and
      history.
    </Ask>
  )
}
