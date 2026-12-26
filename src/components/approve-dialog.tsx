import { CheckIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { answerProblem, titleOf, wordsOf } from "@/lib/request-words"
import { buttonTones, statuses } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

/** Asks once more before approving, because an answer can't be taken back. */
export function ApproveDialog({
  requests,
  isOpen,
  onOpenChange,
  onApprove,
  isPending,
  error = null,
}: {
  requests: RequestSummary[]
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onApprove: () => void
  isPending: boolean
  error?: Error | null
}) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {requests.length === 1
              ? "Approve this request?"
              : `Approve ${requests.length} requests?`}
          </DialogTitle>
          <DialogDescription>
            You can't change your answer afterwards.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex max-h-[50svh] flex-col gap-3 overflow-y-auto text-sm">
          {requests.map((request) => (
            <li key={request.id}>
              <div className="font-medium">{request.employee.fullName}</div>
              <div className="break-words text-muted-foreground">
                {titleOf(request)}, {wordsOf(request)}
              </div>
            </li>
          ))}
        </ul>
        <p role="alert" className="text-sm text-destructive empty:hidden">
          {answerProblem(error)}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Go back
          </Button>
          <Button
            className={buttonTones[statuses.approved.tone]}
            disabled={isPending}
            onClick={onApprove}
          >
            <CheckIcon />
            Approve
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
