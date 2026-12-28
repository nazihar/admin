import { useState, type FormEvent } from "react"

import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { WaitingButton } from "@/components/waiting-button"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { useAnswerRequest } from "@/lib/api"
import { answerProblem } from "@/lib/request-words"
import { buttonTones, statuses } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

/** Asks for the reason, which the person who asked can read. */
export function RefuseDialog({
  request,
  isOpen,
  onOpenChange,
}: {
  request: RequestSummary
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
}) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <RefuseForm request={request} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function RefuseForm({
  request,
  close,
}: {
  request: RequestSummary
  close: () => void
}) {
  const { mutate, error, isPending } = useAnswerRequest(request)
  const [reason, setReason] = useState("")

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate({ type: "decide", approve: false, reason }, { onSuccess: close })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Refuse this request</DialogTitle>
        <DialogDescription>
          {request.employee.fullName} will see your reason.
        </DialogDescription>
      </DialogHeader>
      <FormField id="reason" label="Reason" problem={answerProblem(error)}>
        <Textarea
          id="reason"
          placeholder="Why you are refusing it"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={1000}
          required
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <WaitingButton
          type="submit"
          className={buttonTones[statuses.refused.tone]}
          isWaiting={isPending}
        >
          Refuse
        </WaitingButton>
      </DialogFooter>
    </Form>
  )
}
