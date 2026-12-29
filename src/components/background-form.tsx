import { useState, type FormEvent, type ReactNode } from "react"
import { PlusIcon, Trash2Icon } from "lucide-react"

import { DateInput } from "@/components/date-input"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fieldProblem } from "@/lib/api"
import { readText, useRecordForm } from "@/lib/record-form"
import type { Background } from "../../shared/background"
import type { EmployeeRecord } from "../../shared/employees"

const mostEntries = 20

/** Entries with a key of their own, so removing one keeps the others' text. */
function useEntries<T>(saved: T[]) {
  const [entries, setEntries] = useState(() =>
    saved.map((value, key): { key: number; value: T | null } => ({
      key,
      value,
    }))
  )
  const [nextKey, setNextKey] = useState(saved.length)

  return {
    entries,
    add: () => {
      setEntries([...entries, { key: nextKey, value: null }])
      setNextKey(nextKey + 1)
    },
    remove: (key: number) =>
      setEntries(entries.filter((entry) => entry.key !== key)),
  }
}

function EntrySection({
  title,
  onRemove,
  children,
}: {
  title: string
  onRemove: () => void
  children: ReactNode
}) {
  return (
    <FormSection title={title}>
      {children}
      <div className="flex justify-end sm:col-span-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Remove: ${title}`}
          onClick={onRemove}
        >
          <Trash2Icon />
          Remove
        </Button>
      </div>
    </FormSection>
  )
}

function AddButton({
  count,
  onClick,
  children,
}: {
  count: number
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className="self-start"
      disabled={count >= mostEntries}
      onClick={onClick}
    >
      <PlusIcon />
      {children}
    </Button>
  )
}

type FormProps = { record: EmployeeRecord }

/** Saves at once, for HR. */
export function BackgroundForm({ record }: FormProps) {
  const { save, formProps, footerProps } = useRecordForm(record)

  return (
    <BackgroundFields
      record={record}
      label="Save changes"
      onSave={(background) => save({ type: "background", background })}
      onChange={formProps.onChange}
      footerProps={footerProps}
    />
  )
}

export function BackgroundFields({
  record,
  label,
  onSave,
  onChange,
  footerProps,
}: FormProps & {
  label: string
  onSave: (background: Background) => void
  onChange: () => void
  footerProps: { error: Error | null; isPending: boolean; cancelTo: string }
}) {
  const { error } = footerProps
  const education = useEntries(record.background?.education ?? [])
  const employers = useEntries(record.background?.employers ?? [])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const read = (id: string) => readText(form, id).trim()
    onSave({
      education: education.entries.map(({ key }) => ({
        qualification: read(`qualification-${key}`),
        institution: read(`institution-${key}`),
        year: Number(read(`year-${key}`)) || null,
      })),
      employers: employers.entries.map(({ key }) => ({
        company: read(`company-${key}`),
        designation: read(`designation-${key}`) || null,
        startedOn: read(`startedOn-${key}`) || null,
        endedOn: read(`endedOn-${key}`) || null,
      })),
    })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onChange={onChange}
      onSubmit={handleSubmit}
    >
      {education.entries.map(({ key, value }, index) => (
        <EntrySection
          key={`education-${key}`}
          title={`Education ${index + 1}`}
          onRemove={() => education.remove(key)}
        >
          <FormField id={`qualification-${key}`} label="Qualification">
            <Input
              id={`qualification-${key}`}
              name={`qualification-${key}`}
              placeholder="Such as BSc in Physics"
              defaultValue={value?.qualification}
              maxLength={200}
              autoComplete="off"
              required
            />
          </FormField>
          <FormField id={`institution-${key}`} label="Institution">
            <Input
              id={`institution-${key}`}
              name={`institution-${key}`}
              placeholder="School, college or university"
              defaultValue={value?.institution}
              maxLength={200}
              autoComplete="off"
              required
            />
          </FormField>
          <FormField id={`year-${key}`} label="Year completed">
            <Input
              id={`year-${key}`}
              name={`year-${key}`}
              type="number"
              min={1950}
              max={2100}
              placeholder="Such as 2015"
              defaultValue={value?.year ?? undefined}
            />
          </FormField>
        </EntrySection>
      ))}
      <AddButton count={education.entries.length} onClick={education.add}>
        Add education
      </AddButton>

      {employers.entries.map(({ key, value }, index) => (
        <EntrySection
          key={`employer-${key}`}
          title={`Past employer ${index + 1}`}
          onRemove={() => employers.remove(key)}
        >
          <FormField id={`company-${key}`} label="Company">
            <Input
              id={`company-${key}`}
              name={`company-${key}`}
              placeholder="Company name"
              defaultValue={value?.company}
              maxLength={200}
              autoComplete="off"
              required
            />
          </FormField>
          <FormField id={`designation-${key}`} label="Designation">
            <Input
              id={`designation-${key}`}
              name={`designation-${key}`}
              placeholder="Such as Accountant"
              defaultValue={value?.designation ?? undefined}
              maxLength={200}
              autoComplete="off"
            />
          </FormField>
          <FormField id={`startedOn-${key}`} label="Started on">
            <DateInput
              id={`startedOn-${key}`}
              name={`startedOn-${key}`}
              defaultValue={value?.startedOn ?? undefined}
            />
          </FormField>
          <FormField
            id={`endedOn-${key}`}
            label="Ended on"
            problem={fieldProblem(
              error,
              `employers.${index}.endedOn`,
              "Choose a date after the start."
            )}
          >
            <DateInput
              id={`endedOn-${key}`}
              name={`endedOn-${key}`}
              defaultValue={value?.endedOn ?? undefined}
            />
          </FormField>
        </EntrySection>
      ))}
      <AddButton count={employers.entries.length} onClick={employers.add}>
        Add past employer
      </AddButton>

      <FormFooter label={label} {...footerProps} />
    </Form>
  )
}
