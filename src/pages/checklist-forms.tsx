import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate, useParams, useSearchParams } from "react-router"

import { FormSkeleton, Loading } from "@/components/skeletons"
import { ChecklistBreadcrumb } from "@/components/checklist-breadcrumb"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { TaskPersonField, TaskTextFields } from "@/components/task-fields"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  checklistQuery,
  employeesQuery,
  fieldProblem,
  Refused,
  taskQuery,
  useChangeChecklist,
  useChangeTask,
  useStartChecklist,
} from "@/lib/api"
import { checklistKindLabels, taskDoerLabels } from "@/lib/checklist-words"
import { readText } from "@/lib/record-form"
import {
  checklistKinds,
  type ChecklistKind,
  type TaskDetails,
  type TaskValues,
} from "../../shared/checklists"
import type { EmployeeSummary } from "../../shared/employees"

const kindItems = checklistKinds.map((value) => ({
  value,
  label: checklistKindLabels[value],
}))
const doerItems = (["hr", "someone"] as const).map((value) => ({
  value,
  label: taskDoerLabels[value],
}))

/** What a page loads, shown once it is there. */
type Loaded<T> = {
  data: T | undefined
  error: Error | null
  refetch: () => unknown
}

function FormPage<T>({
  breadcrumb,
  query,
  children,
}: {
  breadcrumb: ReactNode
  query: Loaded<T>
  children: (data: T) => ReactNode
}) {
  const people = useQuery(employeesQuery)
  const error = query.error ?? people.error

  return (
    <div className="flex flex-col gap-4">
      {breadcrumb}
      {error ? (
        <LoadProblem
          error={error}
          retry={() => Promise.all([query.refetch(), people.refetch()])}
        />
      ) : query.data && people.data ? (
        children(query.data)
      ) : (
        <Loading>
          <FormSkeleton fields={4} />
        </Loading>
      )}
    </div>
  )
}

export function NewChecklistPage() {
  return (
    <FormPage
      breadcrumb={<ChecklistBreadcrumb page="Start checklist" />}
      query={useQuery(employeesQuery)}
    >
      {(people) => <NewChecklistForm people={people} />}
    </FormPage>
  )
}

function NewChecklistForm({ people }: { people: EmployeeSummary[] }) {
  const navigate = useNavigate()
  const [chosen] = useSearchParams()
  const { mutate, error, isPending, reset } = useStartChecklist()
  const [kind, setKind] = useState<ChecklistKind | null>(
    checklistKinds.find((one) => one === chosen.get("kind")) ?? null
  )
  const isAlreadyStarted =
    error instanceof Refused && error.code === "already_pending"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!kind) return
    const form = new FormData(event.currentTarget)
    mutate(
      { person: readText(form, "person"), kind, date: readText(form, "date") },
      { onSuccess: ({ id }) => void navigate(`/checklists/${id}`) }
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
      <FormSection title="Checklist">
        <TaskPersonField
          people={people}
          code={chosen.get("person")}
          error={error}
          problem={
            isAlreadyStarted
              ? "This person already has one that isn't finished."
              : undefined
          }
        />
        <FormField
          id="kind"
          label="Joining or leaving"
          problem={fieldProblem(
            error,
            "kind",
            "There are no usual tasks for this. Add some in settings first."
          )}
        >
          <Select
            items={kindItems}
            value={kind}
            onValueChange={setKind}
            required
          >
            <SelectTrigger id="kind" className="w-full">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              {kindItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          id="date"
          label={kind === "leaving" ? "Last day" : "Joining date"}
          help="The day for each task is counted from this one."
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
      </FormSection>
      <FormFooter
        label="Start checklist"
        error={isAlreadyStarted ? null : error}
        isPending={isPending}
        cancelTo="/checklists"
      />
    </Form>
  )
}

export function MoveChecklistPage() {
  const { id = "" } = useParams()
  const query = useQuery(checklistQuery(id))
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useChangeChecklist(id)
  const backTo = `/checklists/${id}`

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const date = readText(new FormData(event.currentTarget), "date")
    mutate({ type: "move", date }, { onSuccess: () => void navigate(backTo) })
  }

  return (
    <FormPage
      breadcrumb={
        <ChecklistBreadcrumb
          page="Change date"
          checklist={{ id, name: query.data?.employee.fullName ?? "Checklist" }}
        />
      }
      query={query}
    >
      {({ kind, date }) => (
        <Form
          className="flex flex-col gap-4"
          onSubmit={handleSubmit}
          onChange={() => {
            if (error) reset()
          }}
        >
          <FormSection title="Date">
            <FormField
              id="date"
              label={kind === "leaving" ? "Last day" : "Joining date"}
              help="Tasks that aren't done move by the same number of days."
              problem={fieldProblem(error, "date", "Enter another date.")}
            >
              <Input
                id="date"
                name="date"
                type="date"
                defaultValue={date}
                required
              />
            </FormField>
          </FormSection>
          <FormFooter
            label="Save date"
            error={error}
            isPending={isPending}
            cancelTo={backTo}
          />
        </Form>
      )}
    </FormPage>
  )
}

export function NewTaskPage() {
  const { id = "" } = useParams()
  const query = useQuery(checklistQuery(id))
  const navigate = useNavigate()
  const { mutate, ...state } = useChangeChecklist(id)
  const backTo = `/checklists/${id}`

  return (
    <FormPage
      breadcrumb={
        <ChecklistBreadcrumb
          page="New task"
          checklist={{ id, name: query.data?.employee.fullName ?? "Checklist" }}
        />
      }
      query={query}
    >
      {() => (
        <TaskForm
          label="Add task"
          backTo={backTo}
          {...state}
          save={(values) =>
            mutate(
              { type: "addTask", values },
              { onSuccess: () => void navigate(backTo) }
            )
          }
        />
      )}
    </FormPage>
  )
}

export function EditTaskPage() {
  const { id = "" } = useParams()
  const query = useQuery(taskQuery(id))
  const navigate = useNavigate()
  const { mutate, ...state } = useChangeTask(id)
  const backTo = `/tasks/${id}`
  const task = query.data
  const isClosed = task && !task.checklistId

  return (
    <FormPage
      breadcrumb={
        <ChecklistBreadcrumb
          page="Edit task"
          checklist={
            task?.checklistId
              ? { id: task.checklistId, name: task.employee.fullName }
              : undefined
          }
        />
      }
      query={
        isClosed
          ? { ...query, error: new Refused({ error: "not_allowed" }) }
          : query
      }
    >
      {(task) => (
        <TaskForm
          label="Save changes"
          task={task}
          backTo={backTo}
          {...state}
          save={(values) =>
            mutate(
              { type: "change", values },
              { onSuccess: () => void navigate(backTo) }
            )
          }
        />
      )}
    </FormPage>
  )
}

function TaskForm({
  label,
  task,
  backTo,
  error,
  isPending,
  reset,
  save,
}: {
  label: string
  task?: TaskDetails
  backTo: string
  error: Error | null
  isPending: boolean
  reset: () => void
  save: (values: TaskValues) => void
}) {
  const { data: people = [] } = useQuery(employeesQuery)
  const [doer, setDoer] = useState<"hr" | "someone">(
    task?.assignee ? "someone" : "hr"
  )

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    save({
      title: readText(form, "title"),
      details: readText(form, "details").trim() || null,
      dueOn: readText(form, "dueOn"),
      person: doer === "someone" ? readText(form, "person") : null,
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
      <FormSection title="Task">
        <TaskTextFields task={task} error={error} />
        <FormField id="doer" label="Who does it">
          <Select
            items={doerItems}
            value={doer}
            onValueChange={(value) => value && setDoer(value)}
          >
            <SelectTrigger id="doer" className="w-full">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              {doerItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        {doer === "someone" && (
          <TaskPersonField
            people={people}
            code={task?.assignee?.code}
            error={error}
          />
        )}
        <FormField
          id="dueOn"
          label="Do it by"
          problem={fieldProblem(error, "dueOn", "Enter a date.")}
        >
          <Input
            id="dueOn"
            name="dueOn"
            type="date"
            defaultValue={task?.dueOn}
            required
          />
        </FormField>
      </FormSection>
      <FormFooter
        label={label}
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}
