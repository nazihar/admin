import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useAnswerRequest, type RequestLink } from "@/lib/api"
import { answerProblem } from "@/lib/request-words"
import { buttonTones, statuses } from "@/lib/status"

type QuestionProps = {
  request: RequestLink
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
}

/** Asks once more before leave is called off. */
export function CancelLeaveDialog(props: QuestionProps) {
  return (
    <Question
      {...props}
      type="cancel"
      title="Cancel this leave?"
      yes="Cancel leave"
    >
      The days go back to the balance. To take the leave after all, it has to be
      requested again.
    </Question>
  )
}

/** Asks once more before a request is taken back. */
export function WithdrawDialog(props: QuestionProps) {
  return (
    <Question
      {...props}
      type="withdraw"
      title="Withdraw this request?"
      yes="Withdraw request"
    >
      Nobody can answer it anymore. You can always send a new one.
    </Question>
  )
}

function Question({
  request,
  isOpen,
  onOpenChange,
  type,
  title,
  yes,
  children,
}: QuestionProps & {
  type: "cancel" | "withdraw"
  title: string
  yes: string
  children: ReactNode
}) {
  const { mutate, error, isPending, reset } = useAnswerRequest(request)
  const close = () => {
    onOpenChange(false)
    reset()
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => (open ? onOpenChange(true) : close())}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{children}</DialogDescription>
        </DialogHeader>
        <p role="alert" className="text-sm text-destructive empty:hidden">
          {answerProblem(error)}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Keep it
          </Button>
          <Button
            className={buttonTones[statuses.cancelled.tone]}
            disabled={isPending}
            onClick={() => mutate({ type }, { onSuccess: close })}
          >
            {yes}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
