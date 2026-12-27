import { useState, type ReactNode } from "react"
import { Accessibility } from "@dnd-kit/dom"
import {
  DragDropProvider,
  PointerSensor,
  useDraggable,
  useDroppable,
} from "@dnd-kit/react"
import { EllipsisVerticalIcon } from "lucide-react"
import { Link } from "react-router"

import { EmptyState } from "@/components/empty-state"
import { Loading } from "@/components/skeletons"
import { MoveDialog } from "@/components/task-actions"
import { OtherPerson, type Other } from "@/components/task-list"
import { dueWords, TaskTitle } from "@/components/task-parts"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useKept } from "@/hooks/use-kept"
import { useMediaQuery } from "@/hooks/use-media-query"
import { statuses, taskStatus } from "@/lib/status"
import { useMoveTask, useOpenMoves } from "@/lib/task-api"
import { stepTo } from "@/lib/task-steps"
import { isOverdue, taskProblem } from "@/lib/task-words"
import { cn } from "@/lib/utils"
import type { TaskStatus, TaskSummary } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

/** What was cancelled is only in the list. */
const columns = ["todo", "in_progress", "to_check", "done"] as const
/** Finished tasks add up, so only the last ones are here. */
const mostDone = 20

type Move = (task: TaskSummary, status: TaskStatus) => void
type BoardProps = {
  /** The tasks that the filters leave. Left out while they load. */
  tasks: TaskSummary[] | undefined
  other: Other
  linkTo: (task: TaskSummary) => string
}

/**
 * Tasks in a column for each status. On a computer they can be dragged. The
 * menu of a task does the same, for the keyboard and for a phone, which shows
 * one status at a time.
 */
export function TaskBoard({ tasks, other, linkTo }: BoardProps) {
  const isPhone = useMediaQuery("(max-width: 767px)")
  const [error, setError] = useState<Error | null>(null)
  const { mutate } = useMoveTask(setError)
  const openMoves = useOpenMoves()
  const [asked, setAsked] = useState<{
    task: TaskSummary
    status: TaskStatus
    isOpen: boolean
  } | null>(null)

  if (!tasks) {
    return (
      <Loading>
        <div className="grid gap-4 md:grid-cols-4">
          {columns.map((status) => (
            <Skeleton key={status} className="h-64 rounded-lg" />
          ))}
        </div>
      </Loading>
    )
  }

  const move: Move = (task, status) => {
    setError(null)
    if (stepTo(task, status).ask) setAsked({ task, status, isOpen: true })
    else mutate({ id: task.id, status })
  }
  // It stays where it was dropped while the server hears about it.
  const statusOf = (task: TaskSummary) =>
    openMoves.findLast(({ id }) => id === task.id)?.status ?? task.status
  const tasksIn = (status: TaskStatus) => {
    const found = tasks.filter((task) => statusOf(task) === status)
    return status === "done"
      ? found.toSorted((one, other) =>
          (other.closedAt ?? "9").localeCompare(one.closedAt ?? "9")
        )
      : found
  }
  const parts = { tasksIn, other, linkTo, move }

  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {taskProblem(error)}
        </p>
      )}
      {isPhone ? <OneColumn {...parts} /> : <AllColumns {...parts} />}
      {asked && (
        <MoveDialog
          {...asked}
          // Each question starts with an empty message.
          key={`${asked.task.id} ${asked.status}`}
          close={() => setAsked({ ...asked, isOpen: false })}
        />
      )}
    </>
  )
}

type PartProps = {
  tasksIn: (status: TaskStatus) => TaskSummary[]
  other: Other
  linkTo: (task: TaskSummary) => string
  move: Move
}

function AllColumns({ tasksIn, other, linkTo, move }: PartProps) {
  const all = columns.flatMap(tasksIn)
  const find = (id: unknown) => all.find((task) => task.id === id)
  const canMove = (id: unknown, status: TaskStatus) =>
    find(id)?.moves.includes(status) ?? false

  return (
    <DragDropProvider
      sensors={[
        PointerSensor.configure({
          // The whole card is a link. Only its menu keeps to itself.
          preventActivation: ({ target }) =>
            target instanceof Element && target.closest("button") !== null,
        }),
      ]}
      // It would make each card a button, and the menu is there instead.
      plugins={(defaults) => defaults.filter((one) => one !== Accessibility)}
      onDragEnd={({ canceled, operation: { source, target } }) => {
        const task = find(source?.id)
        const status = columns.find((one) => one === target?.id)
        if (canceled || !task || !status) return
        if (task.moves.includes(status)) move(task, status)
      }}
    >
      {/* A narrow window scrolls the columns, not the page. */}
      <div className="overflow-x-auto">
        <div className="grid min-w-3xl grid-cols-4 gap-3">
          {columns.map((status) => (
            <Column
              key={status}
              status={status}
              tasks={tasksIn(status)}
              accept={(id) => canMove(id, status)}
            >
              {(task) => (
                <DragCard key={task.id} task={task}>
                  <BoardCard
                    task={task}
                    other={other}
                    to={linkTo(task)}
                    move={move}
                  />
                </DragCard>
              )}
            </Column>
          ))}
        </div>
      </div>
    </DragDropProvider>
  )
}

function Column({
  status,
  tasks,
  accept,
  children,
}: {
  status: TaskStatus
  tasks: TaskSummary[]
  accept: (id: unknown) => boolean
  children: (task: TaskSummary) => ReactNode
}) {
  const { ref, isDropTarget } = useDroppable({
    id: status,
    accept: ({ id }) => accept(id),
  })
  const { label } = statuses[taskStatus[status]]

  return (
    <section
      ref={ref}
      aria-label={label}
      className={cn(
        "flex min-h-64 min-w-0 flex-col gap-2 rounded-lg border bg-muted/50 p-2 transition-colors",
        isDropTarget && "border-ring bg-muted"
      )}
    >
      <h2 className="flex items-center gap-2 text-sm">
        <StatusBadge status={taskStatus[status]} />
        <span className="text-muted-foreground tabular-nums">
          {tasks.length}
        </span>
      </h2>
      <Cards status={status} tasks={tasks}>
        {children}
      </Cards>
    </section>
  )
}

function Cards({
  status,
  tasks,
  children,
}: {
  status: TaskStatus
  tasks: TaskSummary[]
  children: (task: TaskSummary) => ReactNode
}) {
  const shown = status === "done" ? tasks.slice(0, mostDone) : tasks
  return (
    <>
      <ItemGroup
        aria-label={statuses[taskStatus[status]].label}
        className="gap-2"
      >
        {shown.map(children)}
      </ItemGroup>
      {tasks.length > shown.length && (
        <p className="text-xs text-muted-foreground">
          The last {mostDone}. The list has all of them.
        </p>
      )}
    </>
  )
}

function DragCard({
  task,
  children,
}: {
  task: TaskSummary
  children: ReactNode
}) {
  const { ref } = useDraggable({
    id: task.id,
    disabled: task.moves.length === 0,
  })
  return (
    <div
      ref={ref}
      className={cn("rounded-lg", task.moves.length > 0 && "cursor-grab")}
    >
      {children}
    </div>
  )
}

function BoardCard({
  task,
  other,
  to,
  move,
}: {
  task: TaskSummary
  other: Other
  to: string
  move: Move
}) {
  return (
    <Item
      variant="outline"
      size="sm"
      role="listitem"
      className="relative flex-nowrap items-start bg-card has-[a:hover]:bg-muted"
    >
      <ItemContent className="min-w-0">
        <ItemTitle className="line-clamp-none">
          {/* The link is stretched over the whole card. */}
          <Link
            to={to}
            draggable={false}
            className="cursor-[inherit] outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            <TaskTitle task={task} />
          </Link>
        </ItemTitle>
        <ItemDescription
          className={cn(
            "line-clamp-none",
            isOverdue(task, officeToday()) && "text-destructive"
          )}
        >
          {task.dueOn ? `Due ${dueWords(task)}` : "No date"}
        </ItemDescription>
        <div className="mt-1 text-sm">
          <OtherPerson task={task} other={other} />
        </div>
      </ItemContent>
      {task.moves.length > 0 && (
        <ItemActions className="relative z-10">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Move: ${task.title}`}
                />
              }
            >
              <EllipsisVerticalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {task.moves.map((status) => {
                const { icon: Icon } = stepTo(task, status)
                return (
                  <DropdownMenuItem
                    key={status}
                    variant={status === "cancelled" ? "destructive" : "default"}
                    onClick={() => move(task, status)}
                  >
                    <Icon />
                    {status === "cancelled"
                      ? "Cancel task"
                      : statuses[taskStatus[status]].label}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </ItemActions>
      )}
    </Item>
  )
}

function OneColumn({ tasksIn, other, linkTo, move }: PartProps) {
  const [status, setStatus] = useKept(
    (address) =>
      columns.find((one) => one === address.get("column")) ?? columns[0],
    (column) => ({ column: column === columns[0] ? null : column })
  )
  const tasks = tasksIn(status)

  return (
    <Tabs value={status} onValueChange={setStatus} className="gap-3">
      <TabsList aria-label="Status" className="w-full">
        {columns.map((one) => (
          <TabsTrigger key={one} value={one}>
            {statuses[taskStatus[one]].label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={status} className="flex flex-col gap-2">
        {tasks.length === 0 ? (
          <EmptyState title="No tasks here" />
        ) : (
          <Cards status={status} tasks={tasks}>
            {(task) => (
              <BoardCard
                key={task.id}
                task={task}
                other={other}
                to={linkTo(task)}
                move={move}
              />
            )}
          </Cards>
        )}
      </TabsContent>
    </Tabs>
  )
}
