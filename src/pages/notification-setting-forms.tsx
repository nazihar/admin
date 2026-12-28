import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useLocation, useParams } from "react-router"

import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { fieldProblem, Refused } from "@/lib/api"
import {
  notificationSettingsQuery,
  useChangeNotificationSettings,
} from "@/lib/news-api"
import { readText } from "@/lib/record-form"
import { statuses } from "@/lib/status"
import { wayStatus } from "@/pages/notification-settings"
import {
  emailWays,
  newsKind,
  newsKindNames,
  type EmailWay,
  type NewsKind,
  type NotificationSettings,
} from "../../shared/notifications"

const listPath = "/settings/notifications"
const wayItems = emailWays.map((value) => ({
  value,
  label: statuses[wayStatus[value]].label,
}))
const wayHelp: Record<EmailWay, string> = {
  at_once: "An email of its own, unless a day already has too many.",
  morning: "Part of the one email that each person gets on a working day.",
  never: "Only shown in the tool.",
}

/** For one kind of news, in the address. */
export function NewsKindPage() {
  const { kind = "" } = useParams()
  const { search } = useLocation()
  const { data, error, refetch } = useQuery(notificationSettingsQuery)
  const known = newsKindNames.find(
    (name) => name === kind && !newsKind(name).isFixed
  )
  const parent = listPath + search

  return (
    <Modal title="Email for this news" parent={parent} kind="dialog">
      {error || !known ? (
        <LoadProblem
          error={error ?? new Refused({ error: "not_found" })}
          retry={refetch}
        />
      ) : data ? (
        <WayForm
          kind={known}
          now={data.ways[known] ?? newsKind(known).email}
          backTo={parent}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={1} />
        </Loading>
      )}
    </Modal>
  )
}

function WayForm({
  kind,
  now,
  backTo,
}: {
  kind: NewsKind
  now: EmailWay
  backTo: string
}) {
  const leave = useLeave()
  const [way, setWay] = useState(now)
  const { mutate, error, isPending } = useChangeNotificationSettings()
  const { what, who, isOnHome } = newsKind(kind)
  // What is late is only worked out in the morning.
  const items = isOnHome
    ? wayItems.filter(({ value }) => value !== "at_once")
    : wayItems

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate({ kind, way }, { onSuccess: () => leave(backTo) })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <FormSection title="Email for this news">
        <p className="text-sm">
          {what}
          <span className="block text-muted-foreground">{who}</span>
        </p>
        <FormField id="way" label="Email" help={wayHelp[way]}>
          <Select
            items={items}
            value={way}
            onValueChange={(value) => value && setWay(value)}
          >
            <SelectTrigger id="way" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </FormSection>
      <FormFooter
        label="Save changes"
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}

export function CompanyNotificationsPage() {
  const { search } = useLocation()
  const { data, error, refetch } = useQuery(notificationSettingsQuery)
  const parent = listPath + search

  return (
    <Modal title="Whole company" parent={parent}>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <CompanyForm now={data} backTo={parent} />
      ) : (
        <Loading>
          <FormSkeleton fields={2} />
        </Loading>
      )}
    </Modal>
  )
}

function CompanyForm({
  now,
  backTo,
}: {
  now: NotificationSettings
  backTo: string
}) {
  const leave = useLeave()
  const [emailsNotices, setEmailsNotices] = useState(now.emailsNotices)
  const { mutate, error, isPending } = useChangeNotificationSettings()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutate(
      { reminderDays: Number(readText(form, "reminderDays")), emailsNotices },
      { onSuccess: () => leave(backTo) }
    )
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <FormSection title="Whole company">
        <FormField
          id="reminderDays"
          label="Working days until a reminder"
          help="Whoever has to answer a request or sign a memo gets one reminder after this time."
          problem={fieldProblem(
            error,
            "reminderDays",
            "Enter a number from 1 to 10."
          )}
        >
          <Input
            id="reminderDays"
            name="reminderDays"
            type="number"
            min={1}
            max={10}
            placeholder="Such as 2"
            defaultValue={now.reminderDays}
            required
          />
        </FormField>
        <CheckField
          id="emailsNotices"
          label="HR may send important notices by email"
          help="They are in the morning email of everyone who hasn't opened them yet."
          checked={emailsNotices}
          onChange={setEmailsNotices}
        />
      </FormSection>
      <FormFooter
        label="Save changes"
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}
