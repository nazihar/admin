import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"

import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { taskEmailsQuery, useChangeTaskEmails } from "@/lib/task-api"
import type { TaskEmails } from "../../shared/tasks"

/** Which emails about tasks someone wants. */
export function TaskEmailsPage() {
  const { list } = useTasksPlace()
  const { data, error, refetch } = useQuery(taskEmailsQuery)

  return (
    <Modal title="Emails about tasks" parent={list} kind="dialog">
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <EmailsForm now={data} />
      ) : (
        <Loading>
          <FormSkeleton fields={1} />
        </Loading>
      )}
    </Modal>
  )
}

function EmailsForm({ now }: { now: TaskEmails }) {
  const leave = useLeave()
  const { list } = useTasksPlace()
  const [morning, setMorning] = useState(now.morning)
  const { mutate, error, isPending } = useChangeTaskEmails()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate({ morning }, { onSuccess: () => leave(list) })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <FormSection title="Emails about tasks">
        <CheckField
          id="morning"
          label="One email in the morning"
          help="On working days, and only when something is due, late or new for you. An urgent task sends one at once, up to 30 emails a day for the whole office. Everything else is under the bell."
          checked={morning}
          onChange={setMorning}
        />
      </FormSection>
      <FormFooter
        label="Save changes"
        error={error}
        isPending={isPending}
        cancelTo={list}
      />
    </Form>
  )
}
