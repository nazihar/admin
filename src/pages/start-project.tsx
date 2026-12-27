import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams, useSearchParams } from "react-router"

import { CheckField } from "@/components/check-field"
import { EmployeeField } from "@/components/employee-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { PeopleSelect } from "@/components/people-select"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Input } from "@/components/ui/input"
import { fieldProblem, meQuery, Refused } from "@/lib/api"
import { formatCount } from "@/lib/format"
import { readText } from "@/lib/record-form"
import { templateQuery, useStartProject } from "@/lib/template-api"
import { mainDayLabel } from "@/lib/template-words"
import { usePeople } from "@/pages/project-forms"
import type { PersonLink } from "../../shared/employees"
import { longestProjectName, mostMembers } from "../../shared/projects"
import type { TemplateDetails } from "../../shared/templates"

/** Starts a project with the tasks of a template. */
export function StartProjectPage() {
  const { templateId = "" } = useParams()
  const { people, ...everyone } = usePeople()
  const me = useQuery(meQuery)
  const template = useQuery(templateQuery(templateId))
  const error = everyone.error ?? me.error ?? template.error

  return (
    <Modal title="Start project" parent="/projects">
      {error ? (
        <LoadProblem
          error={error}
          retry={() =>
            Promise.all([everyone.refetch(), me.refetch(), template.refetch()])
          }
        />
      ) : people && me.data && template.data ? (
        <StartForm
          template={template.data}
          people={people.filter(({ code }) => code !== me.data.employee?.code)}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={3} />
        </Loading>
      )}
    </Modal>
  )
}

function StartForm({
  template: { id, name, kind, tasks },
  people,
}: {
  template: TemplateDetails
  /** Without whoever starts it. */
  people: PersonLink[]
}) {
  const leave = useLeave()
  const [chosen] = useSearchParams()
  const { mutate, error, isPending, reset } = useStartProject(id)
  const [members, setMembers] = useState<PersonLink[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const isAlreadyStarted =
    error instanceof Refused && error.code === "already_pending"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutate(
      {
        name: kind ? null : readText(form, "name"),
        date: readText(form, "date"),
        person: kind ? readText(form, "person") : null,
        members: members.map(({ code }) => code),
        isOpen,
      },
      { onSuccess: ({ id }) => leave(`/projects/${id}`) }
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
      <p className="text-sm text-muted-foreground">
        From the template &ldquo;{name}&rdquo;, with{" "}
        {formatCount(tasks.length, "task", "tasks")}.
      </p>
      <FormSection title="Start project">
        {kind ? (
          <EmployeeField
            label="Employee"
            people={people}
            code={chosen.get("person")}
            error={error}
            problem={
              isAlreadyStarted
                ? "This person already has one that isn't closed."
                : undefined
            }
          />
        ) : (
          <FormField
            id="name"
            label="Name"
            problem={fieldProblem(error, "name", "Enter a name.")}
          >
            <Input
              id="name"
              name="name"
              placeholder="Such as: move to the new office"
              defaultValue={name}
              maxLength={longestProjectName}
              autoComplete="off"
              required
            />
          </FormField>
        )}
        <FormField
          id="date"
          label={mainDayLabel(kind)}
          help="The dates of the tasks count from this day. A date that is already over becomes today."
          problem={fieldProblem(error, "date", "Enter a date.")}
        >
          <Input
            id="date"
            name="date"
            type="date"
            defaultValue={chosen.get("date") ?? undefined}
            required
          />
        </FormField>
        {!kind && (
          <>
            <FormField
              id="members"
              label="Members (optional)"
              help="Whoever gets a task becomes a member too."
              problem={fieldProblem(
                error,
                "members",
                `Choose people who work here now, at most ${mostMembers}.`
              )}
            >
              <PeopleSelect
                id="members"
                people={people}
                selected={members}
                onChange={setMembers}
              />
            </FormField>
            <CheckField
              id="isOpen"
              label="Everyone in the company can read it"
              help="Otherwise only you and the members see it."
              checked={isOpen}
              onChange={setIsOpen}
            />
          </>
        )}
      </FormSection>
      <FormFooter
        label="Start project"
        error={isAlreadyStarted ? null : error}
        isPending={isPending}
        cancelTo="/projects"
      />
    </Form>
  )
}
