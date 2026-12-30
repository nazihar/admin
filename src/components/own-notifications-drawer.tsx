import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"

import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { usePageDrawer } from "@/hooks/use-page-drawer"
import {
  ownNotificationsQuery,
  useChangeOwnNotifications,
} from "@/lib/news-api"
import type { OwnNotifications } from "../../shared/notifications"

/** Opens over any page, from the bell and the page with all notifications. */
export function OwnNotificationsDrawer() {
  const { value, page } = usePageDrawer("notifications")
  if (value === null) return null

  return (
    <Modal title="Notification settings" parent={page}>
      <Loaded cancelTo={page} />
    </Modal>
  )
}

function Loaded({ cancelTo }: { cancelTo: string }) {
  const { data, error, refetch } = useQuery(ownNotificationsQuery)
  if (error) return <LoadProblem error={error} retry={refetch} />
  return data ? (
    <OwnNotificationsForm now={data} cancelTo={cancelTo} />
  ) : (
    <Loading>
      <FormSkeleton fields={4} />
    </Loading>
  )
}

function OwnNotificationsForm({
  now,
  cancelTo,
}: {
  now: OwnNotifications
  cancelTo: string
}) {
  const leave = useLeave()
  const [wanted, setWanted] = useState(now)
  const { mutate, error, isPending } = useChangeOwnNotifications()
  const field = (name: keyof OwnNotifications) => ({
    id: name,
    checked: wanted[name],
    onChange: (checked: boolean) => setWanted({ ...wanted, [name]: checked }),
  })

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate(wanted, { onSuccess: () => leave(cancelTo) })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <FormSection title="Emails">
        <CheckField
          {...field("answers")}
          label="My requests"
          help="When a request is answered, or someone writes about it."
        />
        <CheckField
          {...field("memos")}
          label="My memos"
          help="When a memo is returned or approved."
        />
        <CheckField
          {...field("morning")}
          label="Morning email"
          help="One email on working days with what is new, due or late, and only when there is something."
        />
      </FormSection>
      <FormSection title="Bell">
        <CheckField
          {...field("followed")}
          label="Tasks I only follow"
          help="Comments on them, and when they are done or cancelled."
        />
      </FormSection>
      <FormSection title="Always on">
        <p className="text-sm text-muted-foreground">
          You always get emails about your login, and when someone needs you: a
          request to answer, a memo to sign or approve, an urgent task, or
          something that waited too long for you.
        </p>
      </FormSection>
      <FormFooter
        label="Save changes"
        error={error}
        isPending={isPending}
        cancelTo={cancelTo}
      />
    </Form>
  )
}
