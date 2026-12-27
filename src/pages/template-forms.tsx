import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { EmployeeField } from "@/components/employee-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormButtons, FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { SearchSelect } from "@/components/search-select"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { fieldProblem, Refused } from "@/lib/api"
import { projectsQuery } from "@/lib/project-api"
import { readText } from "@/lib/record-form"
import { taskPriorityLabels } from "@/lib/task-words"
import {
  templateQuery,
  templatesQuery,
  useAddTemplate,
  useChangeTemplate,
} from "@/lib/template-api"
import { doerLabels, mainDayOf } from "@/lib/template-words"
import { usePeople } from "@/pages/project-forms"
import type { PersonLink } from "../../shared/employees"
import { longestProjectName, type ProjectSummary } from "../../shared/projects"
import {
  longestText,
  longestTitle,
  mostSteps,
  taskPriorities,
} from "../../shared/tasks"
import {
  mostDaysApart,
  mostTemplateTasks,
  templateDoers,
  type TemplateDetails,
  type TemplateDoer,
  type TemplateTask,
} from "../../shared/templates"

const listPath = "/projects/templates"
const notAllowed = () => new Refused({ error: "not_allowed" })

export function NewTemplatePage() {
  const templates = useQuery(templatesQuery)
  const projects = useQuery(projectsQuery)
  const error =
    templates.error ??
    projects.error ??
    (templates.data && !templates.data.canAdd ? notAllowed() : null)

  return (
    <Modal title="New template" parent={listPath}>
      {error ? (
        <LoadProblem
          error={error}
          retry={() => Promise.all([templates.refetch(), projects.refetch()])}
        />
      ) : templates.data && projects.data ? (
        <NewTemplateForm
          projects={projects.data.filter(
            ({ isMember, kind }) => isMember && !kind
          )}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={3} />
        </Loading>
      )}
    </Modal>
  )
}

/** The name and description, for a new template and a changed one. */
function TemplateFields({
  template,
  error,
}: {
  template?: TemplateDetails
  error: Error | null
}) {
  return (
    <>
      <FormField
        id="name"
        label="Name"
        problem={fieldProblem(error, "name", "Enter a name.")}
      >
        <Input
          id="name"
          name="name"
          placeholder="Such as: company picnic"
          defaultValue={template?.name}
          maxLength={longestProjectName}
          autoComplete="off"
          required
        />
      </FormField>
      <FormField id="description" label="Description (optional)">
        <Textarea
          id="description"
          name="description"
          placeholder="Such as: everything for the picnic each winter"
          defaultValue={template?.description ?? undefined}
          maxLength={longestText}
        />
      </FormField>
    </>
  )
}

const readTemplate = (form: FormData) => ({
  name: readText(form, "name"),
  description: readText(form, "description").trim() || null,
})

function NewTemplateForm({ projects }: { projects: ProjectSummary[] }) {
  const leave = useLeave()
  const { mutate, error, isPending, reset } = useAddTemplate()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutate(
      {
        ...readTemplate(form),
        projectId: readText(form, "projectId") || null,
      },
      { onSuccess: ({ id }) => leave(`${listPath}/${id}`) }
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
      <FormSection title="New template">
        <TemplateFields error={error} />
        {projects.length > 0 && (
          <FormField
            id="projectId"
            label="Copy the tasks of a project (optional)"
            help="Everyone who can start a project will see them in the template."
            problem={fieldProblem(
              error,
              "projectId",
              `Choose a project that you work on, with at most ${mostTemplateTasks} tasks.`
            )}
          >
            <SearchSelect
              id="projectId"
              placeholder="Search projects"
              options={projects.map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
            />
          </FormField>
        )}
      </FormSection>
      <FormFooter
        label="Add template"
        error={error}
        isPending={isPending}
        cancelTo={listPath}
      />
    </Form>
  )
}

export function EditTemplatePage() {
  const { templateId = "" } = useParams()
  const { data: template, ...query } = useQuery(templateQuery(templateId))
  const error =
    query.error ?? (template && !template.canChange ? notAllowed() : null)

  return (
    <Modal title="Edit template" parent={`${listPath}/${templateId}`}>
      {error ? (
        <LoadProblem error={error} retry={query.refetch} />
      ) : template ? (
        <EditTemplateForm template={template} />
      ) : (
        <Loading>
          <FormSkeleton fields={2} />
        </Loading>
      )}
    </Modal>
  )
}

function EditTemplateForm({ template }: { template: TemplateDetails }) {
  const leave = useLeave()
  const { mutate, error, isPending, reset } = useChangeTemplate(template.id)
  const backTo = `${listPath}/${template.id}`

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const changes = readTemplate(new FormData(event.currentTarget))
    mutate({ type: "edit", changes }, { onSuccess: () => leave(backTo) })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="Edit template">
        <TemplateFields template={template} error={error} />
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

/** One task of a template: a new one, or one to change or remove. */
export function TemplateTaskPage() {
  const { templateId = "", taskId } = useParams()
  const { people, ...everyone } = usePeople()
  const { data: template, ...query } = useQuery(templateQuery(templateId))
  // Kept here, because a removed task isn't in the template anymore.
  const change = useChangeTemplate(templateId)
  const isSaving = change.isPending || change.isSuccess
  const [task, setTask] = useState<TemplateTask>()
  const found = template?.tasks.find(({ id }) => id === taskId)
  if (found && !task) setTask(found)
  const error =
    everyone.error ??
    query.error ??
    (template && !template.canChange ? notAllowed() : null) ??
    (template && taskId && !found && !isSaving
      ? new Refused({ error: "not_found" })
      : null)

  return (
    <Modal
      title={taskId ? "Edit task" : "New task"}
      parent={`${listPath}/${templateId}`}
    >
      {error ? (
        <LoadProblem
          error={error}
          retry={() => Promise.all([everyone.refetch(), query.refetch()])}
        />
      ) : template && people && (!taskId || task) ? (
        <TaskForm
          template={template}
          task={task}
          people={people}
          change={change}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={6} />
        </Loading>
      )}
    </Modal>
  )
}

type When = "before" | "on" | "after" | "none"

function whenOf(days: number | null): When {
  if (days === null) return "none"
  if (days === 0) return "on"
  return days < 0 ? "before" : "after"
}

function daysFrom(when: When, apart: number): number | null {
  if (when === "none") return null
  if (when === "on") return 0
  return when === "before" ? -apart : apart
}

const priorityItems = taskPriorities.map((value) => ({
  value,
  label: taskPriorityLabels[value],
}))

/** A short list to choose from. */
function Choice<T extends string>({
  id,
  items,
  value,
  onChange,
}: {
  id: string
  items: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => next && onChange(next)}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder="Choose one" />
      </SelectTrigger>
      <SelectContent>
        {items.map(({ value, label }) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function TaskForm({
  template: { id, kind },
  task,
  people,
  change: { mutate, error, isPending, reset, variables },
}: {
  template: TemplateDetails
  task: TemplateTask | undefined
  people: PersonLink[]
  change: ReturnType<typeof useChangeTemplate>
}) {
  const leave = useLeave()
  const backTo = `${listPath}/${id}`
  const [doer, setDoer] = useState<TemplateDoer>(
    task?.doer ?? (kind ? "hr" : "self")
  )
  const [when, setWhen] = useState<When>(whenOf(task ? task.days : 0))
  const [priority, setPriority] = useState(task?.priority ?? "normal")
  const [isRemoving, setIsRemoving] = useState(false)
  const removeError = variables?.type === "removeTask" ? error : null
  const saveError = removeError ? null : error
  const day = mainDayOf(kind)
  const labels = doerLabels(kind)
  const whenItems: { value: When; label: string }[] = [
    { value: "before", label: `Before the ${day}` },
    { value: "on", label: `On the ${day}` },
    { value: "after", label: `After the ${day}` },
    { value: "none", label: "No date" },
  ]

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = {
      title: readText(form, "title"),
      details: readText(form, "details").trim() || null,
      days: daysFrom(when, Number(readText(form, "days"))),
      doer,
      person: doer === "someone" ? readText(form, "person") : null,
      priority,
      steps: readText(form, "steps")
        .split("\n")
        .map((step) => step.trim())
        .filter(Boolean),
    }
    mutate(
      task
        ? { type: "changeTask", taskId: task.id, values }
        : { type: "addTask", values },
      { onSuccess: () => leave(backTo) }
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
      <FormSection title={task ? "Edit task" : "New task"}>
        <FormField
          id="title"
          label="Task"
          problem={fieldProblem(
            saveError,
            "title",
            "Enter what has to be done."
          )}
        >
          <Input
            id="title"
            name="title"
            placeholder="Such as: book the bus"
            defaultValue={task?.title}
            maxLength={longestTitle}
            autoComplete="off"
            required
          />
        </FormField>
        <FormField id="details" label="Details (optional)">
          <Textarea
            id="details"
            name="details"
            placeholder="Such as: ask two companies for a price"
            defaultValue={task?.details ?? undefined}
            maxLength={longestText}
          />
        </FormField>
        <FormField id="doer" label="Who does it">
          <Choice
            id="doer"
            items={templateDoers.map((value) => ({
              value,
              label: labels[value],
            }))}
            value={doer}
            onChange={setDoer}
          />
        </FormField>
        {doer === "someone" && (
          <EmployeeField
            people={people}
            code={task?.person?.code}
            error={saveError}
          />
        )}
        <FormField id="when" label="When">
          <Choice id="when" items={whenItems} value={when} onChange={setWhen} />
        </FormField>
        {(when === "before" || when === "after") && (
          <FormField
            id="days"
            label={when === "before" ? "Days before" : "Days after"}
            problem={fieldProblem(
              saveError,
              "days",
              `Enter a number from 1 to ${mostDaysApart}.`
            )}
          >
            <Input
              id="days"
              name="days"
              type="number"
              min={1}
              max={mostDaysApart}
              placeholder="Such as 3"
              defaultValue={Math.abs(task?.days ?? 0) || undefined}
              required
            />
          </FormField>
        )}
        <FormField id="priority" label="Priority">
          <Choice
            id="priority"
            items={priorityItems}
            value={priority}
            onChange={setPriority}
          />
        </FormField>
        <FormField
          id="steps"
          label="Steps (optional)"
          help="One on each line. They can be ticked one by one."
          problem={
            saveError instanceof Refused &&
            // It names the step, such as "steps.0".
            saveError.fields.some((field) => field.startsWith("steps"))
              ? `Enter at most ${mostSteps} steps of ${longestTitle} letters.`
              : null
          }
        >
          <Textarea
            id="steps"
            name="steps"
            placeholder="Such as: count the people"
            defaultValue={task?.steps.join("\n")}
          />
        </FormField>
      </FormSection>
      {task ? (
        <FormButtons
          problem={saveError && "Not saved. Check the fields, then try again."}
          cancelTo={backTo}
        >
          <Button type="submit" disabled={isPending}>
            Save changes
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => setIsRemoving(true)}
          >
            Remove task
          </Button>
        </FormButtons>
      ) : (
        <FormFooter
          label="Add task"
          error={saveError}
          isPending={isPending}
          cancelTo={backTo}
        />
      )}
      {task && (
        <AskDialog
          isOpen={isRemoving}
          close={() => {
            setIsRemoving(false)
            if (removeError) reset()
          }}
          title="Remove this task?"
          yes="Remove from template"
          problem={removeError && "Not removed. Try again in a moment."}
          isPending={isPending}
          onYes={() =>
            mutate(
              { type: "removeTask", taskId: task.id },
              {
                onSuccess: () => {
                  setIsRemoving(false)
                  leave(backTo)
                },
              }
            )
          }
        >
          New projects from this template don&rsquo;t get it anymore. Projects
          that were started before keep it.
        </AskDialog>
      )}
    </Form>
  )
}
