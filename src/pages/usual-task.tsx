import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate, useParams } from "react-router"

import { CheckField } from "@/components/check-field"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { SearchSelect } from "@/components/search-select"
import { SettingsBreadcrumb } from "@/components/settings-breadcrumb"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import {
  employeesQuery,
  fieldProblem,
  Refused,
  usualTasksQuery,
  useSaveUsualTask,
} from "@/lib/api"
import { checklistDayLabels, taskDoerLabels } from "@/lib/checklist-words"
import { readText } from "@/lib/record-form"
import {
  checklistKinds,
  mostDaysApart,
  taskDoers,
  type ChecklistKind,
  type TaskDoer,
  type UsualTask,
} from "../../shared/checklists"
import type { EmployeeSummary } from "../../shared/employees"

type When = "before" | "on" | "after"

const settingsPath = "/settings/checklists"
const doerItems = taskDoers.map((value) => ({
  value,
  label: taskDoerLabels[value],
}))

/** HR adds or changes one of the usual tasks. */
export function UsualTaskPage() {
  const params = useParams()
  const tasks = useQuery(usualTasksQuery)
  const people = useQuery(employeesQuery)
  const task = tasks.data?.find(({ id }) => id === params.id)
  const kind = task?.kind ?? checklistKinds.find((one) => one === params.kind)
  const error =
    tasks.error ??
    people.error ??
    (tasks.data && !kind ? new Refused({ error: "not_found" }) : null)

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <SettingsBreadcrumb
        page={params.id ? (task?.title ?? "Task") : "New task"}
        parent="checklists"
      />
      {error ? (
        <LoadProblem
          error={error}
          retry={() => Promise.all([tasks.refetch(), people.refetch()])}
        />
      ) : tasks.data && people.data && kind ? (
        <TaskForm kind={kind} task={task} people={people.data} />
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
  )
}

function whenOf(days: number): When {
  if (days === 0) return "on"
  return days < 0 ? "before" : "after"
}

function TaskForm({
  kind,
  task,
  people,
}: {
  kind: ChecklistKind
  task: UsualTask | undefined
  people: EmployeeSummary[]
}) {
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useSaveUsualTask(task?.id)
  const [doer, setDoer] = useState<TaskDoer>(task?.doer ?? "hr")
  const [when, setWhen] = useState<When>(whenOf(task?.days ?? 0))
  const [active, setActive] = useState(task?.active ?? true)
  const day = checklistDayLabels[kind]
  const whenItems: { value: When; label: string }[] = [
    { value: "before", label: `Before the ${day}` },
    { value: "on", label: `On the ${day}` },
    { value: "after", label: `After the ${day}` },
  ]

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const apart = when === "on" ? 0 : Number(readText(form, "days"))
    mutate(
      {
        title: readText(form, "title"),
        details: readText(form, "details").trim() || null,
        days: when === "before" ? -apart : apart,
        doer,
        person: doer === "someone" ? readText(form, "person") : null,
        ...(task ? { active } : { kind }),
      },
      { onSuccess: () => void navigate(settingsPath) }
    )
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection
        title={
          kind === "joining"
            ? "Task when someone joins"
            : "Task when someone leaves"
        }
      >
        <div className="sm:col-span-2">
          <FormField
            id="title"
            label="Task"
            problem={fieldProblem(error, "title", "Enter what has to be done.")}
          >
            <Input
              id="title"
              name="title"
              placeholder="Such as: Prepare a computer and email account"
              defaultValue={task?.title}
              maxLength={150}
              autoComplete="off"
              required
            />
          </FormField>
        </div>
        <div className="sm:col-span-2">
          <FormField
            id="details"
            label="Details"
            problem={fieldProblem(
              error,
              "details",
              "Enter at most 1,000 letters."
            )}
          >
            <Textarea
              id="details"
              name="details"
              placeholder="Such as: Ask the manager which programs they need"
              defaultValue={task?.details ?? undefined}
              maxLength={1000}
            />
          </FormField>
        </div>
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
          <FormField
            id="person"
            label="Person"
            problem={fieldProblem(
              error,
              "person",
              "Choose someone who works here now."
            )}
          >
            <SearchSelect
              id="person"
              placeholder="Search employees"
              people
              options={people
                .filter(({ status }) => status !== "left")
                .map(({ code, fullName }) => ({
                  value: code,
                  label: fullName,
                  detail: code,
                }))}
              defaultValue={task?.person?.code}
              required
            />
          </FormField>
        )}
        <FormField id="when" label="When">
          <Select
            items={whenItems}
            value={when}
            onValueChange={(value) => value && setWhen(value)}
          >
            <SelectTrigger id="when" className="w-full">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              {whenItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        {when !== "on" && (
          <FormField
            id="days"
            label={when === "before" ? "Days before" : "Days after"}
            problem={fieldProblem(
              error,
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
        {task && (
          <CheckField
            id="active"
            label="In use"
            help="Without this, new checklists don't get the task."
            checked={active}
            onChange={setActive}
          />
        )}
      </FormSection>
      <FormFooter
        label={task ? "Save changes" : "Add task"}
        error={error}
        isPending={isPending}
        cancelTo={settingsPath}
      />
    </form>
  )
}
