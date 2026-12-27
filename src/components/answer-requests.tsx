import { CheckIcon, XIcon } from "lucide-react"

import { ApproveDialog } from "@/components/approve-dialog"
import { RefuseDialog } from "@/components/refuse-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import type { Answers } from "@/hooks/use-answers"
import { answerProblem, detailsOf, titleOf } from "@/lib/request-words"
import { buttonTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { RequestSummary } from "../../shared/requests"

type RowProps = { answers: Answers; request: RequestSummary }

const nameOf = (request: RequestSummary) =>
  `${request.employee.fullName}, ${titleOf(request)}, ${detailsOf(request)}`

/** Above a list: approving the chosen ones, and what could not be saved. */
export function AnswerBar({
  answers,
  chooseAllClassName,
}: {
  answers: Answers
  chooseAllClassName?: string
}) {
  const { quick, chosen, isPending, chooseAll, approve } = answers

  return (
    <>
      {quick.length > 1 && (
        <div
          className={cn(
            "flex min-h-8 items-center gap-2",
            chosen.length === 0 && chooseAllClassName
          )}
        >
          <Field
            orientation="horizontal"
            className={cn("px-3", chooseAllClassName)}
          >
            <Checkbox
              id="all-requests"
              checked={chosen.length === quick.length}
              onCheckedChange={chooseAll}
            />
            <FieldLabel htmlFor="all-requests">Choose all</FieldLabel>
          </Field>
          {chosen.length > 0 && (
            <Button
              size="sm"
              className={buttonTones[statuses.approved.tone]}
              disabled={isPending}
              onClick={() => approve(chosen)}
            >
              <CheckIcon />
              Approve {chosen.length}
            </Button>
          )}
        </div>
      )}
      <AnswerProblems answers={answers} />
    </>
  )
}

/** The answers that could not be saved. */
export function AnswerProblems({ answers: { failed } }: { answers: Answers }) {
  if (failed.length === 0) return null

  return (
    <ul role="alert" className="text-sm text-destructive">
      {failed.map(({ request, error }) => (
        <li key={request.id}>
          {request.employee.fullName}: {answerProblem(error)}
        </li>
      ))}
    </ul>
  )
}

/** Only there when there is something to choose from. */
export function ChooseRequest({ answers, request }: RowProps) {
  const { quick, chosen, choose } = answers
  if (quick.length < 2 || !quick.includes(request)) return null

  return (
    <Checkbox
      className="z-10"
      aria-label={`Choose ${nameOf(request)}`}
      checked={chosen.includes(request)}
      onCheckedChange={(isChosen) => choose(request.id, isChosen)}
    />
  )
}

export function AnswerButtons({ answers, request }: RowProps) {
  const { isPending, approve, refuse } = answers

  return (
    <>
      <Button
        size="sm"
        className={buttonTones[statuses.refused.tone]}
        aria-label={`Refuse ${nameOf(request)}`}
        disabled={isPending}
        onClick={() => refuse(request)}
      >
        <XIcon />
        Refuse
      </Button>
      <Button
        size="sm"
        className={buttonTones[statuses.approved.tone]}
        aria-label={`Approve ${nameOf(request)}`}
        disabled={isPending}
        onClick={() => approve([request])}
      >
        <CheckIcon />
        Approve
      </Button>
    </>
  )
}

/** What a list asks after Approve or Refuse. */
export function AnswerDialogs({ answers }: { answers: Answers }) {
  const { refusing, isRefusing, setIsRefusing } = answers

  return (
    <>
      <ApproveDialog
        requests={answers.approving}
        isOpen={answers.isApproving}
        onOpenChange={answers.setIsApproving}
        onApprove={answers.approveNow}
        isPending={answers.isPending}
      />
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
