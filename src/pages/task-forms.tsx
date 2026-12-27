import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams, useSearchParams } from "react-router"

import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { PeopleSelect } from "@/components/people-select"
import { SearchSelect } from "@/components/search-select"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { employeesQuery, fieldProblem, meQuery, Refused } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { projectsQuery } from "@/lib/project-api"
import { readText } from "@/lib/record-form"
import {
  taskDayQuery,
  taskQuery,
  teamTasksQuery,
  useAddTask,
  useChangeTask,
} from "@/lib/task-api"
import {
  taskPriorityLabels,
  taskRepeatLabels,
  taskTeamLabels,
} from "@/lib/task-words"
import type { EmployeeSummary, Me, PersonLink } from "../../shared/employees"
import { taskRepeats } from "../../shared/repeats"
import {
  longestText,
  longestTitle,
  mostSteps,
  taskPriorities,
  taskTeams,
  type NewTask,
  type TaskChanges,
  type TaskDetails,
  type TaskProject,
  type TaskTeam,
} from "../../shared/tasks"
import { officeToday } from "../../shared/today"

const priorityItems = taskPriorities.map((value) => ({
  value,
  label: taskPriorityLabels[value],
}))

const never = "never"
const repeatItems = [
  { value: never, label: "Doesn't repeat" },
  ...taskRepeats.map((value) => ({ value, label: taskRepeatLabels[value] })),
]

/** Someone's employee ID, or a team such as "hr". IDs start with "NZ-". */
const teamOf = (doer: string | null): TaskTeam | null =>
  taskTeams.find((team) => team === doer) ?? null
const whoIs = (doer: string | null) => {
  const team = teamOf(doer)
  return { person: team ? null : doer, team }
}

const teamOptions = taskTeams.map((team) => ({
  value: team,
  label: taskTeamLabels[team],
}))
const personOption = ({ code, fullName }: PersonLink) => ({
  value: code,
  label: fullName,
  detail: code,
})

/** Everyone who can be given a task, and what else a form about one needs. */
function useFormData() {
  const me = useQuery(meQuery)
  const everyone = useQuery(employeesQuery)
  const projects = useQuery(projectsQuery)
  return {
    me: me.data,
    people: everyone.data?.filter(({ status }) => status !== "left"),
    /** Those that this person can add tasks to. */
    projects: projects.data?.filter(
      ({ isMember, closedAt }) => isMember && !closedAt
    ),
    error: me.error ?? everyone.error ?? projects.error,
    refetch: () =>
      Promise.all([me.refetch(), everyone.refetch(), projects.refetch()]),
  }
}

type ProjectChoice = Pick<TaskProject, "id" | "name">

function ProjectField({
  projects,
  chosen,
  onChange,
  error,
}: {
  projects: ProjectChoice[]
  chosen: string | null
  onChange: (id: string | null) => void
  error: Error | null
}) {
  if (projects.length === 0) return null
  return (
    <FormField
      id="projectId"
      label="Project (optional)"
      help="Everyone in the project sees the task."
      problem={fieldProblem(
        error,
        "projectId",
        "Choose a project that you work on and that isn't closed."
      )}
    >
      <SearchSelect
        id="projectId"
        placeholder="Search projects"
        options={projects.map(({ id, name }) => ({ value: id, label: name }))}
        defaultValue={chosen}
        onChange={onChange}
      />
    </FormField>
  )
}

/** Says when the day doesn't suit whoever does it. It can still be chosen. */
function DayWarning({ doer, date }: { doer: string | null; date: string }) {
  const { person } = whoIs(doer)
  const { data } = useQuery({
    ...taskDayQuery(person ?? "", date),
    enabled: date !== "",
  })
  if (!data?.dayOff && !data?.isAway) return null
  return (
    <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
      {data.isAway
        ? "This person is on leave on this day."
        : `${formatDate(date)} is a day off (${data.dayOff}).`}
    </p>
  )
}

/** What a new task and a changed one have in common. */
function TaskFields({
  task,
  people,
  doer,
  children,
  error,
  followers,
  setFollowers,
}: {
  task?: TaskDetails
  people: PersonLink[]
  doer: string | null
  /** Who does it, for a new task. */
  children?: ReactNode
  error: Error | null
  followers: PersonLink[]
  setFollowers: (people: PersonLink[]) => void
}) {
  const today = officeToday()
  const [dueOn, setDueOn] = useState(task?.dueOn ?? "")
  const [repeats, setRepeats] = useState<string>(task?.repeats ?? never)
  const isRepeating = repeats !== never

  return (
    <>
      <FormField
        id="title"
        label="Task"
        problem={fieldProblem(error, "title", "Enter what has to be done.")}
      >
        <Input
          id="title"
          name="title"
          placeholder="Such as: order new chairs"
          defaultValue={task?.title}
          maxLength={longestTitle}
          autoComplete="off"
          required
        />
      </FormField>
      <FormField
        id="details"
        label="Details (optional)"
        help="You can paste links to files, such as in OneDrive or SharePoint."
      >
        <Textarea
          id="details"
          name="details"
          placeholder="Such as: six chairs for the meeting room, at most 40,000 taka"
          defaultValue={task?.details ?? undefined}
          maxLength={longestText}
        />
      </FormField>
      {children}
      <FormField
        id="dueOn"
        label={isRepeating ? "Due" : "Due (optional)"}
        problem={fieldProblem(error, "dueOn", "Enter a date.")}
      >
        <Input
          id="dueOn"
          name="dueOn"
          type="date"
          value={dueOn}
          onChange={(event) => setDueOn(event.target.value)}
          required={isRepeating}
          // A task that is late can keep its day.
          min={task?.dueOn && task.dueOn < today ? task.dueOn : today}
        />
        <DayWarning doer={doer} date={dueOn} />
      </FormField>
      <FormField
        id="repeats"
        label="Repeats"
        help={
          isRepeating
            ? "Once it is done, the next one comes, counted from the due date."
            : undefined
        }
      >
        <Select
          name="repeats"
          items={repeatItems}
          value={repeats}
          onValueChange={(value) => value && setRepeats(value)}
        >
          <SelectTrigger id="repeats" className="w-full">
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            {repeatItems.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField
        id="priority"
        label="Priority"
        help="Urgent usually sends an email at once, so keep it for what can't wait."
      >
        <Select
          name="priority"
          items={priorityItems}
          defaultValue={task?.priority ?? "normal"}
        >
          <SelectTrigger id="priority" className="w-full">
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            {priorityItems.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField
        id="followers"
        label="Followers (optional)"
        help="They can read it, comment on it, and hear when it is done."
        problem={fieldProblem(
          error,
          "followers",
          "Choose people who work here now, at most 50."
        )}
      >
        <PeopleSelect
          id="followers"
          people={people.filter(({ code }) => code !== doer)}
          selected={followers}
          onChange={setFollowers}
        />
      </FormField>
    </>
  )
}

/** The one choice that differs between an own task and one for others. */
function CheckOrShare({
  isOwn,
  isOn,
  setIsOn,
}: {
  isOwn: boolean
  isOn: boolean
  setIsOn: (isOn: boolean) => void
}) {
  return isOwn ? (
    <CheckField
      id="isShared"
      label="Show this to my manager"
      help="Otherwise only you and the followers see it."
      checked={isOn}
      onChange={setIsOn}
    />
  ) : (
    <CheckField
      id="needsCheck"
      label="I want to check this"
      help="It comes back to you before it counts as done."
      checked={isOn}
      onChange={setIsOn}
    />
  )
}

const readPriority = (form: FormData) =>
  taskPriorities.find((one) => one === readText(form, "priority")) ?? "normal"

const readRepeats = (form: FormData) =>
  taskRepeats.find((one) => one === readText(form, "repeats")) ?? null

export function NewTaskFormPage() {
  const { list } = useTasksPlace()
  const { me, people, projects, error, refetch } = useFormData()

  return (
    <Modal title="New task" parent={list}>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : me && people && projects ? (
        <NewTaskForm me={me} people={people} projects={projects} />
      ) : (
        <Loading>
          <FormSkeleton fields={5} />
        </Loading>
      )}
    </Modal>
  )
}

function NewTaskForm({
  me,
  people,
  projects,
}: {
  me: Me
  people: EmployeeSummary[]
  projects: ProjectChoice[]
}) {
  const leave = useLeave()
  const place = useTasksPlace()
  const { list, ownList, isTeam } = place
  const [address] = useSearchParams()
  const own = me.employee?.code ?? null
  // Opened from what is given to others, it is for someone else.
  const isForOthers = isTeam || address.get("list") === "given"
  const [doer, setDoer] = useState(
    address.get("person") ?? (isForOthers ? null : own)
  )
  const [projectId, setProjectId] = useState(
    // One that is closed, or that they only read, takes no tasks from them.
    projects.find(({ id }) => id === place.projectId)?.id ?? null
  )
  const [followers, setFollowers] = useState<PersonLink[]>([])
  const [needsCheck, setNeedsCheck] = useState(false)
  const [isShared, setIsShared] = useState(false)
  const { mutate, error, isPending, reset } = useAddTask()
  const { data: reports } = useQuery({ ...teamTasksQuery, enabled: isTeam })
  const isOwn = doer !== null && doer === own

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const task: NewTask = {
      title: readText(form, "title"),
      details: readText(form, "details").trim() || null,
      ...whoIs(doer),
      dueOn: readText(form, "dueOn") || null,
      priority: readPriority(form),
      repeats: readRepeats(form),
      needsCheck: needsCheck && !isOwn,
      isPrivate: isOwn && !isShared && !projectId,
      steps: readText(form, "steps")
        .split("\n")
        .map((step) => step.trim())
        .filter(Boolean),
      followers: followers.map(({ code }) => code),
      projectId,
    }
    // Back to where the new task is.
    const team = teamOf(doer)
    const isForMe =
      isOwn ||
      (team === "hr" && me.roles.includes("hr")) ||
      (team === "it" && me.handlesOffice)
    const isInTeam = reports?.people.some(({ code }) => code === doer)
    const isHere = place.projectId
      ? place.projectId === projectId
      : isTeam && isInTeam
    const to = isHere ? list : ownList(isForMe ? null : "given")
    mutate(task, { onSuccess: () => leave(to) })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="New task">
        <TaskFields
          people={people}
          doer={doer}
          error={error}
          followers={followers}
          setFollowers={setFollowers}
        >
          <FormField
            id="person"
            label="Responsible"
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
              options={[...people.map(personOption), ...teamOptions]}
              defaultValue={doer}
              onChange={setDoer}
              required
            />
          </FormField>
        </TaskFields>
        <FormField
          id="steps"
          label="Steps (optional)"
          help="One on each line. They can be ticked one by one."
          problem={
            error instanceof Refused &&
            // It names the step, such as "steps.0".
            error.fields.some((field) => field.startsWith("steps"))
              ? `Enter at most ${mostSteps} steps of ${longestTitle} letters.`
              : null
          }
        >
          <Textarea
            id="steps"
            name="steps"
            placeholder="Such as: ask for two prices"
          />
        </FormField>
        <ProjectField
          projects={projects}
          chosen={projectId}
          onChange={setProjectId}
          error={error}
        />
        {/* A project shows its tasks to everyone in it. */}
        {doer !== null && !(isOwn && projectId) && (
          <CheckOrShare
            isOwn={isOwn}
            isOn={isOwn ? isShared : needsCheck}
            setIsOn={isOwn ? setIsShared : setNeedsCheck}
          />
        )}
      </FormSection>
      <FormFooter
        label={isOwn ? "Add task" : "Give task"}
        error={error}
        isPending={isPending}
        cancelTo={list}
      />
    </Form>
  )
}

export function EditTaskFormPage() {
  const { id = "" } = useParams()
  const { pathOf } = useTasksPlace()
  const { people, projects, ...data } = useFormData()
  const task = useQuery(taskQuery(id))
  // Kept here, because whoever takes a task out of their project may not see
  // it anymore.
  const change = useChangeTask(id)
  const isSaving = change.isPending || change.isSuccess
  const error =
    data.error ??
    (isSaving ? null : task.error) ??
    (task.data && !task.data.canEdit && !isSaving
      ? new Refused({ error: "not_allowed" })
      : null)

  return (
    <Modal title="Edit task" parent={pathOf(id)}>
      {error ? (
        <LoadProblem
          error={error}
          retry={() => Promise.all([data.refetch(), task.refetch()])}
        />
      ) : people && projects && task.data ? (
        <EditTaskForm
          change={change}
          people={people}
          projects={projects}
          task={task.data}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={5} />
        </Loading>
      )}
    </Modal>
  )
}

function EditTaskForm({
  change: { mutate, error, isPending, reset },
  people,
  projects,
  task,
}: {
  change: ReturnType<typeof useChangeTask>
  people: EmployeeSummary[]
  projects: ProjectChoice[]
  task: TaskDetails
}) {
  const leave = useLeave()
  const { pathOf, list, projectId: openProject } = useTasksPlace()
  const backTo = pathOf(task.id)
  const [followers, setFollowers] = useState(task.followers)
  // The owner of a project also changes tasks between two other people.
  const isOwn = task.assignee !== null && task.assignee.code === task.giver.code
  const [projectId, setProjectId] = useState(task.project?.id ?? null)
  // It can stay in a project that was closed, or that this person isn't in.
  const choices =
    task.project && !projects.some(({ id }) => id === task.project?.id)
      ? [task.project, ...projects]
      : projects
  const [isOn, setIsOn] = useState(isOwn ? !task.isPrivate : task.needsCheck)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const codes = (list: PersonLink[]) =>
      list
        .map(({ code }) => code)
        .sort()
        .join()
    const wanted: TaskChanges = {
      title: readText(form, "title").trim(),
      details: readText(form, "details").trim() || null,
      dueOn: readText(form, "dueOn") || null,
      priority: readPriority(form),
      repeats: readRepeats(form),
      projectId,
      ...(isOwn ? { isPrivate: !isOn && !projectId } : { needsCheck: isOn }),
    }
    const now: TaskChanges = {
      ...task,
      projectId: task.project?.id ?? null,
      followers: undefined,
    }
    const changes: TaskChanges = Object.fromEntries(
      Object.entries(wanted).filter(
        ([field, value]) => value !== now[field as keyof typeof wanted]
      )
    )
    if (codes(followers) !== codes(task.followers)) {
      changes.followers = followers.map(({ code }) => code)
    }
    if (Object.keys(changes).length === 0) return leave(backTo)
    // Outside its project, the task isn't under this address anymore.
    const to = openProject && openProject !== projectId ? list : backTo
    mutate({ type: "edit", changes }, { onSuccess: () => leave(to) })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="Edit task">
        <TaskFields
          task={task}
          people={people}
          doer={task.assignee?.code ?? task.team}
          error={error}
          followers={followers}
          setFollowers={setFollowers}
        />
        <ProjectField
          projects={choices}
          chosen={projectId}
          onChange={setProjectId}
          error={error}
        />
        {/* Everyone in HR or IT sees what was given to them, and everyone in a
            project what is in it. */}
        {!(isOwn && (task.team || projectId)) && (
          <CheckOrShare isOwn={isOwn} isOn={isOn} setIsOn={setIsOn} />
        )}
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

/** The giver chooses anyone, and a manager someone in their own team. */
export function AssignTaskPage() {
  const { id = "" } = useParams()
  const { pathOf } = useTasksPlace()
  const { me, people, ...data } = useFormData()
  const task = useQuery(taskQuery(id))
  // Kept here, because a manager who takes the task can't give it on anymore.
  const change = useChangeTask(id)
  const isSaving = change.isPending || change.isSuccess
  const range = task.data?.canAssign
  const team = useQuery({ ...teamTasksQuery, enabled: range === "team" })
  const error =
    data.error ??
    task.error ??
    team.error ??
    (task.data && !range && !isSaving
      ? new Refused({ error: "not_allowed" })
      : null)
  const choices =
    range === "anyone"
      ? people
      : team.data && [
          ...team.data.people,
          ...(me?.employee ? [me.employee] : []),
        ]

  return (
    <Modal title="Give to someone else" parent={pathOf(id)} kind="dialog">
      {error ? (
        <LoadProblem
          error={error}
          retry={() =>
            Promise.all([data.refetch(), task.refetch(), team.refetch()])
          }
        />
      ) : task.data && choices ? (
        <AssignForm
          change={change}
          task={task.data}
          people={choices}
          withTeams={range === "anyone"}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={1} />
        </Loading>
      )}
    </Modal>
  )
}

function AssignForm({
  change: { mutate, error, isPending, reset },
  task,
  people,
  withTeams,
}: {
  change: ReturnType<typeof useChangeTask>
  task: TaskDetails
  people: PersonLink[]
  withTeams: boolean
}) {
  const leave = useLeave()
  const { pathOf } = useTasksPlace()
  const backTo = pathOf(task.id)
  const now = task.assignee?.code ?? task.team

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const doer = readText(new FormData(event.currentTarget), "person")
    mutate(
      { type: "assign", ...whoIs(doer) },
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
      <FormSection title="Give to someone else">
        <FormField
          id="person"
          label="Responsible"
          help="The task starts again as to do. Whoever had it keeps following it."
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
            options={[
              ...people.map(personOption),
              ...(withTeams ? teamOptions : []),
            ].filter(({ value }) => value !== now)}
            required
          />
        </FormField>
      </FormSection>
      <FormFooter
        label="Give task"
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}
