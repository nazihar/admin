import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "react-router"

import { DateInput } from "@/components/date-input"
import { EmployeeField } from "@/components/employee-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { SearchSelect } from "@/components/search-select"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { fieldProblem, meQuery, Refused } from "@/lib/api"
import { formatCount } from "@/lib/format"
import { useAddProject } from "@/lib/project-api"
import { readText } from "@/lib/record-form"
import { templatesQuery, useStartProject } from "@/lib/template-api"
import { mainDayLabel, projectKindLabels } from "@/lib/template-words"
import {
  AccessFields,
  DescriptionField,
  EndField,
  usePeople,
} from "@/pages/project-forms"
import type { PersonLink } from "../../shared/employees"
import { longestProjectName } from "../../shared/projects"
import type { TemplateSummary } from "../../shared/templates"

/** Starts a project: an empty one, or one with the tasks of a template. */
export function NewProjectPage() {
  const { people, ...everyone } = usePeople()
  const me = useQuery(meQuery)
  const templates = useQuery(templatesQuery)
  const error = everyone.error ?? me.error ?? templates.error

  return (
    <Modal title="New project" parent="/projects">
      {error ? (
        <LoadProblem
          error={error}
          retry={() =>
            Promise.all([everyone.refetch(), me.refetch(), templates.refetch()])
          }
        />
      ) : people && me.data && templates.data ? (
        <NewProjectForm
          people={people.filter(({ code }) => code !== me.data.employee?.code)}
          templates={templates.data.all.filter(
            ({ canStart, tasks }) => canStart && tasks > 0
          )}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={4} />
        </Loading>
      )}
    </Modal>
  )
}

function NewProjectForm({
  people,
  templates,
}: {
  /** Without whoever starts it. */
  people: PersonLink[]
  templates: TemplateSummary[]
}) {
  const leave = useLeave()
  // The suggestion on the home page fills in the template, person and date.
  const [chosen] = useSearchParams()
  const [templateId, setTemplateId] = useState(chosen.get("template"))
  const [person, setPerson] = useState(chosen.get("person"))
  const [from, setFrom] = useState(templateId ? "template" : "empty")
  const [typedName, setTypedName] = useState<string>()
  const [members, setMembers] = useState<PersonLink[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const add = useAddProject()
  const start = useStartProject()

  const isEmpty = from === "empty"
  const template = isEmpty
    ? undefined
    : templates.find(({ id }) => id === templateId)
  const kind = template?.kind ?? null
  const fullName = people.find(({ code }) => code === person)?.fullName
  const name =
    typedName ??
    (kind && fullName
      ? `${projectKindLabels[kind]}: ${fullName}`.slice(0, longestProjectName)
      : "")
  const { error, isPending } = isEmpty ? add : start
  const isAlreadyStarted =
    error instanceof Refused && error.code === "already_pending"
  const reset = () => {
    add.reset()
    start.reset()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const onSuccess = ({ id }: { id: string }) => leave(`/projects/${id}`)
    const shared = {
      name: readText(form, "name"),
      members: kind ? [] : members.map(({ code }) => code),
      isOpen: !kind && isOpen,
    }
    if (template) {
      start.mutate(
        {
          ...shared,
          templateId: template.id,
          date: readText(form, "date"),
          person: kind ? readText(form, "person") : null,
        },
        { onSuccess }
      )
    } else {
      add.mutate(
        {
          ...shared,
          description: readText(form, "description").trim() || null,
          endsOn: readText(form, "endsOn") || null,
        },
        { onSuccess }
      )
    }
  }

  const access = (
    <AccessFields
      people={people}
      members={members}
      onMembersChange={setMembers}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      error={error}
    />
  )

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="New project">
        <FormField
          id="name"
          label="Name"
          problem={fieldProblem(error, "name", "Enter a name.")}
        >
          <Input
            id="name"
            name="name"
            placeholder="A short, clear name"
            value={name}
            onChange={(event) => setTypedName(event.target.value)}
            maxLength={longestProjectName}
            autoComplete="off"
            required
          />
        </FormField>
        <Tabs
          value={from}
          onValueChange={(next) => {
            setFrom(String(next))
            reset()
          }}
          className="gap-4"
        >
          <TabsList aria-label="Start with" className="w-full">
            <TabsTrigger value="empty">Empty</TabsTrigger>
            <TabsTrigger value="template">From a template</TabsTrigger>
          </TabsList>
          <TabsContent value="empty">
            <FieldGroup className="gap-4">
              <DescriptionField />
              {access}
              <EndField error={error} />
            </FieldGroup>
          </TabsContent>
          <TabsContent value="template">
            <FieldGroup className="gap-4">
              <FormField
                id="template"
                label="Template"
                help={
                  template
                    ? `The project starts with its ${formatCount(template.tasks, "task", "tasks")}.`
                    : "The project starts with the tasks of the template."
                }
                problem={fieldProblem(error, "template", "Choose a template.")}
              >
                <SearchSelect
                  id="template"
                  placeholder="Search templates"
                  options={templates.map(({ id, name }) => ({
                    value: id,
                    label: name,
                  }))}
                  defaultValue={template?.id}
                  onChange={setTemplateId}
                  required
                />
              </FormField>
              {kind && (
                <EmployeeField
                  label="Employee"
                  people={people}
                  code={person}
                  onChange={setPerson}
                  error={error}
                  problem={
                    isAlreadyStarted
                      ? "This person already has one that isn't closed."
                      : undefined
                  }
                />
              )}
              <FormField
                id="date"
                label={mainDayLabel(kind)}
                help="The dates of the tasks count from this day. A date that is already over becomes today."
                problem={fieldProblem(error, "date", "Enter a date.")}
              >
                <DateInput
                  id="date"
                  name="date"
                  defaultValue={chosen.get("date") ?? undefined}
                  required
                />
              </FormField>
              {kind ? (
                <p className="text-sm text-muted-foreground">
                  Only HR sees this project. Others see just their own tasks in
                  it.
                </p>
              ) : (
                access
              )}
            </FieldGroup>
          </TabsContent>
        </Tabs>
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
