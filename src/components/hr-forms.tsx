import type { FormEvent } from "react"

import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { fieldProblem } from "@/lib/api"
import { readText, useRecordForm } from "@/lib/record-form"
import type { EmployeeRecord } from "../../shared/employees"
import { officeToday } from "../../shared/today"

type FormProps = { record: EmployeeRecord }

export function ConsentForm({ record }: FormProps) {
  const { error, save, formProps, footerProps } = useRecordForm(record)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    save({
      type: "consent",
      consent: {
        givenOn: readText(form, "givenOn"),
        wording: readText(form, "wording"),
      },
    })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Consent">
        <FormField
          id="givenOn"
          label="Given on"
          problem={fieldProblem(error, "givenOn", "Choose today or earlier.")}
        >
          <Input
            id="givenOn"
            name="givenOn"
            type="date"
            max={officeToday()}
            required
          />
        </FormField>
        <div className="sm:col-span-2">
          <FormField
            id="wording"
            label="What they agreed to"
            help="Copy the exact words from the form they signed."
            problem={fieldProblem(error, "wording", "Enter the words.")}
          >
            <Textarea
              id="wording"
              name="wording"
              placeholder="Such as: I agree that the company keeps my details"
              maxLength={5000}
              required
            />
          </FormField>
        </div>
      </FormSection>
      <FormFooter label="Save consent" {...footerProps} />
    </Form>
  )
}

export function WithdrawConsentForm({ record }: FormProps) {
  const { error, save, formProps, footerProps } = useRecordForm(record)
  const consent = record.consents?.find(({ withdrawnOn }) => !withdrawnOn)
  if (!consent) {
    return (
      <p className="text-sm text-muted-foreground">
        There is no consent to withdraw.
      </p>
    )
  }
  const { id, givenOn, wording } = consent

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    save({
      type: "withdrawConsent",
      id,
      withdrawnOn: readText(form, "withdrawnOn"),
    })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Withdraw consent">
        <p className="text-sm break-words whitespace-pre-line sm:col-span-2">
          {wording}
        </p>
        <FormField
          id="withdrawnOn"
          label="Withdrawn on"
          help="The record keeps what they agreed to and both dates."
          problem={fieldProblem(
            error,
            "withdrawnOn",
            "Choose a date from when it was given until today."
          )}
        >
          <Input
            id="withdrawnOn"
            name="withdrawnOn"
            type="date"
            min={givenOn}
            max={officeToday()}
            required
          />
        </FormField>
      </FormSection>
      <FormFooter label="Withdraw consent" {...footerProps} />
    </Form>
  )
}

export function HrNoteForm({ record }: FormProps) {
  const { error, save, formProps, footerProps } = useRecordForm(record)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    save({ type: "note", note: readText(form, "note") })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="HR note">
        <div className="sm:col-span-2">
          <FormField
            id="note"
            label="Note"
            help="Only HR sees notes. A saved note can't be changed."
            problem={fieldProblem(error, "note", "Write a note.")}
          >
            <Textarea
              id="note"
              name="note"
              placeholder="Such as: returned the signed contract"
              maxLength={5000}
              required
            />
          </FormField>
        </div>
      </FormSection>
      <FormFooter label="Save note" {...footerProps} />
    </Form>
  )
}
