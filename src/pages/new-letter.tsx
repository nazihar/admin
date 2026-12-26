import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate, useParams } from "react-router"

import { FormSkeleton, Loading } from "@/components/skeletons"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { RecordBreadcrumb } from "@/components/record-breadcrumb"
import { SearchSelect } from "@/components/search-select"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  fieldProblem,
  letterTemplatesQuery,
  useDraftLetter,
  useSaveLetter,
} from "@/lib/api"
import { readText } from "@/lib/record-form"
import { recordPath } from "@/lib/record-tabs"
import {
  openBlanks,
  type LetterTemplate,
  type LetterText,
} from "../../shared/letters"

/** First the template, then the text that the tool filled in. */
export function NewLetterPage() {
  const { code = "" } = useParams()
  const { data: templates, error, refetch } = useQuery(letterTemplatesQuery)
  const [draft, setDraft] = useState<LetterText | null>(null)

  return (
    <div className="flex flex-col gap-4">
      <RecordBreadcrumb code={code} page="Write a letter" part="letters" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : !templates ? (
        <Loading>
          <FormSkeleton fields={1} />
        </Loading>
      ) : draft ? (
        <LetterForm code={code} draft={draft} />
      ) : (
        <TemplateForm code={code} templates={templates} onDraft={setDraft} />
      )}
    </div>
  )
}

function TemplateForm({
  code,
  templates,
  onDraft,
}: {
  code: string
  templates: LetterTemplate[]
  onDraft: (draft: LetterText) => void
}) {
  const { mutate, error, isPending } = useDraftLetter(code)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutate(readText(form, "templateId"), { onSuccess: onDraft })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <FormSection title="Template">
        <div className="sm:col-span-2">
          <FormField
            id="templateId"
            label="Kind of letter"
            help="You can change the text before you save it."
            problem={fieldProblem(error, "templateId", "Choose a template.")}
          >
            <SearchSelect
              id="templateId"
              placeholder="Search templates"
              options={templates
                .filter(({ active }) => active)
                .map(({ id, name }) => ({ value: id, label: name }))}
              required
            />
          </FormField>
        </div>
      </FormSection>
      <FormFooter
        label="Continue"
        error={error}
        isPending={isPending}
        cancelTo={recordPath(code, "letters")}
      />
    </Form>
  )
}

function LetterForm({ code, draft }: { code: string; draft: LetterText }) {
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useSaveLetter(code)
  const [body, setBody] = useState(draft.body)
  const blanks = openBlanks(body)
  const [isSent, setIsSent] = useState(false)
  const blankWords =
    blanks.length > 0
      ? `Before saving, replace ${blanks.join(", ")}.`
      : undefined

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSent(true)
    if (blanks.length > 0) return
    const title = readText(new FormData(event.currentTarget), "title")
    mutate(
      { title, body },
      { onSuccess: ({ id }) => void navigate(`/letters/${id}`) }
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
      <FormSection title="Letter">
        <div className="sm:col-span-2">
          <FormField
            id="title"
            label="Title"
            problem={fieldProblem(error, "title", "Enter a title.")}
          >
            <Input
              id="title"
              name="title"
              placeholder="Such as Appointment letter"
              defaultValue={draft.title}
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
            help={blankWords}
            problem={
              (isSent && blankWords) ||
              fieldProblem(error, "body", "Enter the text.")
            }
          >
            <Textarea
              id="body"
              className="min-h-96"
              placeholder="The text of the letter"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={20_000}
              required
            />
          </FormField>
        </div>
      </FormSection>
      <FormFooter
        label="Save letter"
        error={error}
        isPending={isPending}
        cancelTo={recordPath(code, "letters")}
      />
    </Form>
  )
}
