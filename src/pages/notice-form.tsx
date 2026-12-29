import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { CheckField } from "@/components/check-field"
import { DateInput } from "@/components/date-input"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { fieldProblem, noticeQuery, useSaveNotice } from "@/lib/api"
import { readText } from "@/lib/record-form"
import { addDays } from "../../shared/leave-days"
import type { NoticeDetails } from "../../shared/notices"
import { officeToday } from "../../shared/today"

/** How long a notice stays on the home page if HR doesn't choose. */
const usualDays = 14

export function NoticeFormPage() {
  const { id } = useParams()
  const {
    data: notice,
    error,
    refetch,
  } = useQuery({ ...noticeQuery(id ?? ""), enabled: !!id })

  return (
    <Modal
      title={id ? "Edit notice" : "New notice"}
      parent={id ? `/notices/${id}` : "/notices"}
    >
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : !id || notice ? (
        <NoticeForm notice={notice} />
      ) : (
        <Loading>
          <FormSkeleton fields={3} />
        </Loading>
      )}
    </Modal>
  )
}

function NoticeForm({ notice }: { notice: NoticeDetails | undefined }) {
  const leave = useLeave()
  const { mutate, error, isPending, reset } = useSaveNotice(notice?.id)
  const [tellAgain, setTellAgain] = useState(false)
  const [isImportant, setIsImportant] = useState(notice?.isImportant ?? false)
  const today = officeToday()
  const backTo = notice ? `/notices/${notice.id}` : "/notices"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = {
      title: readText(form, "title").trim(),
      body: readText(form, "body").trim().replaceAll("\r\n", "\n"),
      shownUntil: readText(form, "shownUntil"),
      isImportant,
    }
    // Only what changed, so that it doesn't undo someone else's change.
    const changes = Object.fromEntries(
      Object.entries(values).filter(
        ([field, value]) => value !== notice?.[field as keyof typeof values]
      )
    )
    mutate(notice ? { ...changes, tellAgain } : values, {
      onSuccess: () => leave(backTo),
    })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title={notice ? "Edit notice" : "New notice"}>
        <FormField
          id="title"
          label="Title"
          problem={fieldProblem(error, "title", "Enter a title.")}
        >
          <Input
            id="title"
            name="title"
            placeholder="What the notice is about"
            defaultValue={notice?.title}
            maxLength={120}
            autoComplete="off"
            required
          />
        </FormField>
        <FormField
          id="body"
          label="Text"
          help="Everyone who can sign in will be able to read this."
          problem={fieldProblem(error, "body", "Enter the text.")}
        >
          <Textarea
            id="body"
            name="body"
            placeholder="What everyone should know"
            defaultValue={notice?.body}
            maxLength={5000}
            className="min-h-40"
            required
          />
        </FormField>
        <FormField
          id="shownUntil"
          label="Show on the home page until"
          help="After this day it stays in the list of notices."
          problem={fieldProblem(
            error,
            "shownUntil",
            "Choose today or a later day."
          )}
        >
          <DateInput
            id="shownUntil"
            name="shownUntil"
            defaultValue={notice?.shownUntil ?? addDays(today, usualDays)}
            // An old notice can keep its day.
            min={
              notice && notice.shownUntil < today ? notice.shownUntil : today
            }
            required
          />
        </FormField>
        <CheckField
          id="isImportant"
          label="Important"
          help="If the notification settings allow it, whoever hasn't opened it by the next morning gets an email."
          checked={isImportant}
          onChange={setIsImportant}
        />
        {notice && (
          <CheckField
            id="tellAgain"
            label="Show as new again"
            help="For an important change. People who already read it get it under the bell once more."
            checked={tellAgain}
            onChange={setTellAgain}
          />
        )}
      </FormSection>
      <FormFooter
        label={notice ? "Save changes" : "Publish notice"}
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}
