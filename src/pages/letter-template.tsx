import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate, useParams } from "react-router"

import { FormSkeleton, Loading } from "@/components/skeletons"
import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { SettingsHeader } from "@/components/settings-header"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  fieldProblem,
  letterTemplatesQuery,
  Refused,
  useSaveLetterTemplate,
} from "@/lib/api"
import { readText } from "@/lib/record-form"
import { letterFields, type LetterTemplate } from "../../shared/letters"

const settingsPath = "/settings/letters"

export function LetterTemplatePage() {
  const { id } = useParams()
  const { data, error, refetch } = useQuery(letterTemplatesQuery)
  const template = data?.find((one) => one.id === id)
  const problem =
    error ??
    (data && id && !template ? new Refused({ error: "not_found" }) : null)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page={id ? (template?.name ?? "Template") : "New template"}
        parent="letters"
        isLoading={!data && !error}
      />
      {problem ? (
        <LoadProblem error={problem} retry={refetch} />
      ) : data ? (
        <TemplateForm template={template} />
      ) : (
        <Loading>
          <FormSkeleton fields={2} />
        </Loading>
      )}
    </div>
  )
}

function TemplateForm({ template }: { template: LetterTemplate | undefined }) {
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useSaveLetterTemplate(
    template?.id
  )
  const [active, setActive] = useState(template?.active ?? true)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutate(
      {
        name: readText(form, "name"),
        body: readText(form, "body"),
        ...(template && { active }),
      },
      { onSuccess: () => void navigate(settingsPath) }
    )
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="Template">
        <div className="sm:col-span-2">
          <FormField
            id="name"
            label="Name"
            problem={fieldProblem(
              error,
              "name",
              "Enter a name that no other template has."
            )}
          >
            <Input
              id="name"
              name="name"
              placeholder="Such as Promotion letter"
              defaultValue={template?.name}
              maxLength={150}
              autoComplete="off"
              required
            />
          </FormField>
        </div>
        <div className="sm:col-span-2">
          <FormField
            id="body"
            label="Text"
            help={`Filled in for each person: ${letterFields.map((field) => `[${field}]`).join(", ")}. Anything else in square brackets, such as [Monthly salary], is for HR to fill in.`}
            problem={fieldProblem(error, "body", "Enter the text.")}
          >
            <Textarea
              id="body"
              name="body"
              className="min-h-80"
              placeholder="Such as: Dear [Full name], we are pleased to…"
              defaultValue={template?.body}
              maxLength={20_000}
              required
            />
          </FormField>
        </div>
        {template && (
          <CheckField
            id="active"
            label="In use"
            help="Without this, it can't be chosen for a new letter."
            checked={active}
            onChange={setActive}
          />
        )}
      </FormSection>
      <FormFooter
        label={template ? "Save changes" : "Add template"}
        error={error}
        isPending={isPending}
        cancelTo={settingsPath}
      />
    </Form>
  )
}
