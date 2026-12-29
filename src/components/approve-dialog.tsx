import { CheckIcon } from "lucide-react"

import { AskDialog } from "@/components/ask-dialog"
import { answerProblem, titleOf, wordsOf } from "@/lib/request-words"
import { statuses } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

/** Asks once more before approving, because an answer can't be taken back. */
export function ApproveDialog({
  request,
  isOpen,
  onOpenChange,
  onApprove,
  isPending,
  error = null,
}: {
  request: RequestSummary
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onApprove: () => void
  isPending: boolean
  error?: Error | null
}) {
  return (
    <AskDialog
      isOpen={isOpen}
      close={() => onOpenChange(false)}
      title="Approve this request?"
      details={
        <div className="text-sm">
          <div className="font-medium">{request.employee.fullName}</div>
          <div className="break-words text-muted-foreground">
            {titleOf(request)}, {wordsOf(request)}
          </div>
        </div>
      }
      yes={
        <>
          <CheckIcon />
          Approve
        </>
      }
      tone={statuses.approved.tone}
      problem={answerProblem(error)}
      isPending={isPending}
      onYes={onApprove}
    >
      You can't change your answer afterwards.
    </AskDialog>
  )
}
