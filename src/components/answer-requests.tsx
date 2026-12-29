import { CheckIcon, XIcon } from "lucide-react"

import { ApproveDialog } from "@/components/approve-dialog"
import { RefuseDialog } from "@/components/refuse-dialog"
import { Button } from "@/components/ui/button"
import type { Answers } from "@/hooks/use-answers"
import { answerProblem, detailsOf, titleOf } from "@/lib/request-words"
import { buttonTones, statuses } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

type RowProps = { answers: Answers; request: RequestSummary }

const nameOf = (request: RequestSummary) =>
  `${request.employee.fullName}, ${titleOf(request)}, ${detailsOf(request)}`

/** The answer that could not be saved. */
export function AnswerProblem({ answers: { failed } }: { answers: Answers }) {
  if (!failed) return null

  return (
    <p role="alert" className="text-sm text-destructive">
      {failed.request.employee.fullName}: {answerProblem(failed.error)}
    </p>
  )
}

export function AnswerButtons({ answers, request }: RowProps) {
  const { approve, refuse } = answers

  return (
    <>
      <Button
        size="sm"
        className={buttonTones[statuses.refused.tone]}
        aria-label={`Refuse ${nameOf(request)}`}
        onClick={() => refuse(request)}
      >
        <XIcon />
        Refuse
      </Button>
      <Button
        size="sm"
        className={buttonTones[statuses.approved.tone]}
        aria-label={`Approve ${nameOf(request)}`}
        onClick={() => approve(request)}
      >
        <CheckIcon />
        Approve
      </Button>
    </>
  )
}

/** What a list asks after Approve or Refuse. */
export function AnswerDialogs({ answers }: { answers: Answers }) {
  const { approving, refusing, isRefusing, setIsRefusing } = answers

  return (
    <>
      {approving && (
        <ApproveDialog
          request={approving}
          isOpen={answers.isApproving}
          onOpenChange={answers.setIsApproving}
          onApprove={answers.approveNow}
          isPending={answers.isPending}
        />
      )}
      {refusing && (
        <RefuseDialog
          key={refusing.id}
          request={refusing}
          isOpen={isRefusing}
          onOpenChange={setIsRefusing}
        />
      )}
    </>
  )
}
