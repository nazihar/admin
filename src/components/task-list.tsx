import { SearchIcon, XIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ResetFilters, type EmptyWords } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { TakeButton, TaskSteps } from "@/components/task-actions"
import {
  dueWords,
  TaskDoer,
  TaskStatusBadges,
  TaskTitle,
} from "@/components/task-parts"
import type { TaskView } from "@/components/task-views"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemTitle,
} from "@/components/ui/item"
import { badgeTones, statuses, taskStatus } from "@/lib/status"
import { hasMainStep } from "@/lib/task-steps"
import { allTasks } from "@/lib/task-filters"
import {
  dueOf,
  findTasks,
  sortTasks,
  taskDues,
  type TaskFilters,
} from "@/lib/task-words"
import type { PersonLink } from "../../shared/employees"
import {
  taskPriorities,
  taskStatuses,
  type TaskSummary,
} from "../../shared/tasks"
import { officeToday } from "../../shared/today"

/** What a view of the tasks shows. */
export function tasksInView(
  tasks: TaskSummary[],
  filters: TaskFilters,
  view: TaskView
): TaskSummary[] {
  const today = officeToday()
  if (view !== "board") return findTasks(tasks, filters, today)
  // A board has a column for every status but this one.
  return findTasks(tasks, { ...filters, statuses: [] }, today).filter(
    ({ status }) => status !== "cancelled"
  )
}

type FilterProps = {
  tasks: TaskSummary[]
  filters: TaskFilters
  onChange: (filters: TaskFilters) => void
}

export function TaskFilterBar({
  tasks,
  filters,
  onChange,
  view,
  people,
}: FilterProps & {
  view: TaskView
  /** Who can be chosen, where the tasks are of more than one person. */
  people?: PersonLink[]
}) {
  const today = officeToday()
  // A board shows every status already, each in its own column.
  const hasStatus = view !== "board"
  const change = (changes: Partial<TaskFilters>) =>
    onChange({ ...filters, ...changes })
  // Each count ignores its own filter, so it shows what choosing it would add.
  const without = (field: "statuses" | "dues" | "priorities" | "people") =>
    tasksInView(tasks, { ...filters, [field]: [] }, view)
  const withAnyStatus = without("statuses")
  const withAnyDue = without("dues")
  const withAnyPriority = without("priorities")
  const withAnyPerson = without("people")

  return (
    <div className="flex flex-wrap items-center gap-2">
      <InputGroup className="basis-full sm:max-w-52 sm:basis-auto">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label="Search tasks"
          placeholder="Task or person"
          value={filters.search}
          onChange={(event) => change({ search: event.target.value })}
        />
      </InputGroup>
      {people && (
        <FacetedFilter
          title="Person"
          options={people.map(({ code, fullName }) => ({
            value: code,
            label: fullName,
            count: withAnyPerson.filter(
              ({ assignee }) => assignee?.code === code
            ).length,
          }))}
          selected={filters.people}
          onChange={(people) => change({ people })}
        />
      )}
      {hasStatus && (
        <FacetedFilter
          title="Status"
          options={taskStatuses.map((status) => {
            const { label, tone } = statuses[taskStatus[status]]
            return {
              value: status,
              label,
              badgeClassName: badgeTones[tone],
              count: withAnyStatus.filter((task) => task.status === status)
                .length,
            }
          })}
          selected={filters.statuses}
          onChange={(statuses) => change({ statuses })}
        />
      )}
      <FacetedFilter
        title="Due"
        options={taskDues.map((due) => ({
          value: due,
          label: due,
          count: withAnyDue.filter((task) => dueOf(task, today) === due).length,
        }))}
        selected={filters.dues}
        onChange={(dues) => change({ dues })}
      />
      <FacetedFilter
        title="Priority"
        options={taskPriorities.map((priority) => ({
          value: priority,
          label: statuses[priority].label,
          badgeClassName: badgeTones[statuses[priority].tone],
          count: withAnyPriority.filter((task) => task.priority === priority)
            .length,
        }))}
        selected={filters.priorities}
        onChange={(priorities) => change({ priorities })}
      />
      {(hasStatus ? filters.statuses.length : 0) +
        filters.dues.length +
        filters.priorities.length +
        filters.people.length >
        0 && (
        <Button
          variant="ghost"
          onClick={() =>
            change({
              // What a board leaves out still counts in the list.
              ...(hasStatus && { statuses: [] }),
              dues: [],
              priorities: [],
              people: [],
            })
          }
        >
          Reset
          <XIcon />
        </Button>
      )}
    </div>
  )
}

/** The other person in a task: who gave it, or who does it. */
export type Other = "giver" | "doer"
const otherTitles: Record<Other, string> = {
  giver: "From",
  doer: "Responsible",
}

export const OtherPerson = ({
  task,
  other,
}: {
  task: TaskSummary
  other: Other
}) =>
  other === "doer" ? (
    <TaskDoer task={task} />
  ) : task.isGiver ? (
    "You"
  ) : (
    <PersonName {...task.giver} />
  )

function TaskButtons({ task }: { task: TaskSummary }) {
  return (
    <>
      {task.canTake && <TakeButton task={task} size="sm" />}
      <TaskSteps task={task} onlyMain />
    </>
  )
}

const hasButtons = (task: TaskSummary) => task.canTake || hasMainStep(task)

function columnsFor(other: Other): Column<TaskSummary>[] {
  return [
    {
      title: "Task",
      isLink: true,
      cell: (task) => <TaskTitle task={task} hasPriority={false} />,
    },
    {
      title: otherTitles[other],
      isShort: true,
      cell: (task) => <OtherPerson task={task} other={other} />,
    },
    { title: "Due", cell: dueWords },
    {
      title: "Priority",
      cell: ({ priority }) => <StatusBadge status={priority} />,
    },
    {
      title: "Status",
      cell: (task) => <TaskStatusBadges task={task} />,
    },
    {
      title: "Actions",
      cell: (task) =>
        hasButtons(task) && (
          // Above the link that covers the row.
          <div className="relative z-10 flex w-fit flex-col gap-2 @4xl:flex-row">
            <TaskButtons task={task} />
          </div>
        ),
    },
  ]
}

/** A list of tasks, in the order that `sortTasks` gives them. */
export function TaskTable({
  label,
  tasks,
  other,
  linkTo,
  empty,
  isFiltered,
  onReset,
}: {
  label: string
  /** Left out while they load. */
  tasks: TaskSummary[] | undefined
  other: Other
  linkTo: (task: TaskSummary) => string
  /** When there is nothing at all. */
  empty: EmptyWords
  /** Whether the filters hide something. */
  isFiltered: boolean
  onReset: (filters: TaskFilters) => void
}) {
  return (
    <DataTable
      label={label}
      columns={columnsFor(other)}
      rows={tasks && sortTasks(tasks)}
      keyOf={({ id }) => id}
      linkTo={linkTo}
      card={(task) => <TaskCard task={task} other={other} to={linkTo(task)} />}
      empty={
        isFiltered
          ? {
              title: "Nothing matches",
              action: <ResetFilters onReset={() => onReset(allTasks)} />,
            }
          : empty
      }
    />
  )
}

/** A task on a phone. */
export function TaskCard({
  task,
  other,
  to,
}: {
  task: TaskSummary
  other: Other
  to: string
}) {
  return (
    <Item
      variant="outline"
      size="sm"
      role="listitem"
      className="relative has-[a:hover]:bg-muted"
    >
      <ItemContent className="min-w-0">
        <ItemTitle className="line-clamp-none">
          {/* The link is stretched over the whole card. */}
          <Link
            to={to}
            className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            <TaskTitle task={task} />
          </Link>
        </ItemTitle>
        <ItemDescription className="line-clamp-none">
          {task.dueOn ? `Due ${dueWords(task)}` : "No date"}
        </ItemDescription>
        <div className="mt-1 text-sm">
          {other === "giver" && task.isGiver ? null : (
            <OtherPerson task={task} other={other} />
          )}
        </div>
      </ItemContent>
      <ItemFooter className="flex-wrap">
        <TaskStatusBadges task={task} />
        {hasButtons(task) && (
          <div className="relative z-10 ml-auto flex flex-wrap gap-2">
            <TaskButtons task={task} />
          </div>
        )}
      </ItemFooter>
    </Item>
  )
}
