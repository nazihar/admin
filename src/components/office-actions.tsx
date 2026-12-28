import { useState, type FormEvent } from "react"
import { CheckIcon, PlayIcon } from "lucide-react"

import { AskDialog } from "@/components/ask-dialog"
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
import { useMoveOfficeRequest } from "@/lib/api"
import { answerProblem } from "@/lib/request-words"
import { buttonTones, statuses } from "@/lib/status"
import type { OfficeSummary } from "../../shared/office-requests"

/** The next steps of a request, for IT. In a list and in its drawer. */
export function OfficeSteps({
  request,
  size,
}: {
  request: OfficeSummary
  size?: "sm"
}) {
  const { mutate, error, isPending, reset } = useMoveOfficeRequest(request.id)
  const [isStarting, setIsStarting] = useState(false)
  const [isFinishing, setIsFinishing] = useState(false)
  const stopAsking = () => {
    setIsStarting(false)
    reset()
  }
  const about = `${request.subject}, ${request.employee.fullName}`

  return (
    <>
      {request.status === "new" && (
        <Button
          size={size}
          className={buttonTones[statuses.inProgress.tone]}
          aria-label={`In progress: ${about}`}
          onClick={() => setIsStarting(true)}
        >
          <PlayIcon />
          In progress
        </Button>
      )}
      <Button
        size={size}
        className={buttonTones[statuses.done.tone]}
        aria-label={`Done: ${about}`}
        onClick={() => setIsFinishing(true)}
      >
        <CheckIcon />
        Done
      </Button>
      <AskDialog
        isOpen={isStarting}
        close={stopAsking}
        title="Start on this request?"
        yes={
          <>
            <PlayIcon />
            In progress
          </>
        }
        tone={statuses.inProgress.tone}
        problem={answerProblem(error)}
        isPending={isPending}
        onYes={() => mutate({ type: "start" }, { onSuccess: stopAsking })}
      >
        {request.employee.fullName} hears that someone is working on it.
      </AskDialog>
      <Dialog open={isFinishing} onOpenChange={setIsFinishing}>
        <DialogContent>
          <FinishForm request={request} close={() => setIsFinishing(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}

type FormProps = { request: OfficeSummary; close: () => void }

function FinishForm({ request, close }: FormProps) {
  const { mutate, error, isPending } = useMoveOfficeRequest(request.id)
  const [message, setMessage] = useState("")

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate({ type: "done", message: message || null }, { onSuccess: close })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Mark this as done?</DialogTitle>
        <DialogDescription>
          {request.employee.fullName} hears about it, and can open it again if
          it isn't solved.
        </DialogDescription>
      </DialogHeader>
      <FormField
        id="message"
        label="Message (optional)"
        problem={answerProblem(error)}
      >
        <Textarea
          id="message"
          placeholder="What was done, or where to collect it"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={1000}
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Go back
        </Button>
        <WaitingButton
          type="submit"
          className={buttonTones[statuses.done.tone]}
          isWaiting={isPending}
        >
          <CheckIcon />
          Done
        </WaitingButton>
      </DialogFooter>
    </Form>
  )
}

/** For the person who asked, when a finished request isn't solved. */
export function ReopenButton({ request }: { request: OfficeSummary }) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <Button variant="outline" onClick={() => setIsOpen(true)}>
        Still not solved
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <ReopenForm request={request} close={() => setIsOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}

function ReopenForm({ request, close }: FormProps) {
  const { mutate, error, isPending } = useMoveOfficeRequest(request.id)
  const [message, setMessage] = useState("")

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate({ type: "reopen", message }, { onSuccess: close })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Open this request again?</DialogTitle>
        <DialogDescription>
          It goes back to IT as a new request.
        </DialogDescription>
      </DialogHeader>
      <FormField
        id="problem"
        label="What is still wrong"
        problem={answerProblem(error)}
      >
        <Textarea
          id="problem"
          placeholder="What is still not working"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={1000}
          required
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Go back
        </Button>
        <WaitingButton type="submit" isWaiting={isPending}>
          Open again
        </WaitingButton>
      </DialogFooter>
    </Form>
  )
}
