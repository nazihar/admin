import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { TriangleAlertIcon } from "lucide-react"
import { Link } from "react-router"

import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import { PageHeader } from "@/components/page-header"
import { AwayItem } from "@/components/away-item"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { NewRequestLink } from "@/components/new-request-link"
import { NoticeItem } from "@/components/notice-item"
import { OfficeRequestItem } from "@/components/office-request-item"
import { PersonItem } from "@/components/person-item"
import { OwnRequestItem } from "@/components/request-item"
import { StatusBadge } from "@/components/status-badge"
import { WaitingChecklistTaskItem } from "@/components/task-item"
import { WaitingTaskItem } from "@/components/waiting-task-item"
import { WarrantyItem } from "@/components/warranty-item"
import { WaitingRequests } from "@/components/waiting-requests"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  employeeLeaveQuery,
  homeQuery,
  meQuery,
  requestsQuery,
  useIsHr,
  waitingChecklistTasksQuery,
} from "@/lib/api"
import { formatDate, formatDay, formatDays } from "@/lib/format"
import { recordDetailLabels } from "@/lib/labels"
import { ownActions } from "@/lib/request-words"
import { waitingTasksQuery } from "@/lib/task-api"
import { cn } from "@/lib/utils"
import { limitLabels, percent } from "../../shared/limits"
import type { WaitingTask } from "../../shared/checklists"
import type { TaskSummary } from "../../shared/tasks"
import type { Home, RecordDetail, UpcomingDate } from "../../shared/home"
import { officeToday } from "../../shared/today"

const firstShown = 5

const upcomingLabels: Record<UpcomingDate["kind"], string> = {
  probation_ends: "Probation ends",
  contract_ends: "Contract ends",
  joins: "Joins",
  job_change: "Job change",
  status_change: "Status change",
}

const names = (missing: RecordDetail[]) =>
  missing.map((detail) => recordDetailLabels[detail]).join(", ")

export function HomePage() {
  const { data: me } = useQuery(meQuery)

  return (
    <>
      <PageHeader page="Home" actions={me?.employee && <NewRequestLink />} />
      <HomeCards />
    </>
  )
}

function HomeCards() {
  const { data: me } = useQuery(meQuery)
  const home = useQuery(homeQuery)
  const requests = useQuery(requestsQuery)

  const checklistTasks = useQuery(waitingChecklistTasksQuery)
  const tasks = useQuery(waitingTasksQuery)

  const error =
    home.error ?? requests.error ?? checklistTasks.error ?? tasks.error
  if (error) {
    return (
      <LoadProblem
        error={error}
        retry={() =>
          Promise.all([
            home.refetch(),
            requests.refetch(),
            checklistTasks.refetch(),
            tasks.refetch(),
          ])
        }
      />
    )
  }
  if (
    !me ||
    !home.data ||
    !requests.data ||
    !checklistTasks.data ||
    !tasks.data
  ) {
    return (
      <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
        <DetailsSkeleton title="Your leave" rows={2} />
        <ListSkeleton title="Away today" withAvatar />
      </Loading>
    )
  }

  const { decides, toDecide, mine } = requests.data
  const {
    notices,
    upcoming,
    awayToday,
    myMissing,
    incomplete,
    endingWarranties = [],
    officeWork = [],
    missedBackup,
    nearLimits,
  } = home.data
  const waiting = mine.filter((request) => ownActions(request).canWithdraw)

  return (
    <div className="grid grid-cols-1 items-start gap-4 @2xl:grid-cols-2">
      {missedBackup && (
        <Alert variant="destructive" className="lg:col-span-2">
          <TriangleAlertIcon />
          <AlertTitle>The nightly backup is missing</AlertTitle>
          <AlertDescription>
            {missedBackup.lastAt
              ? `The last one is from ${formatDay(missedBackup.lastAt)}.`
              : "There isn't one yet."}{" "}
            Open the Backup page under Actions on GitHub to see why.
          </AlertDescription>
        </Alert>
      )}
      {nearLimits && nearLimits.length > 0 && (
        <Alert variant="destructive" className="lg:col-span-2">
          <TriangleAlertIcon />
          <AlertTitle>A free plan is getting full</AlertTitle>
          <AlertDescription>
            {nearLimits
              .map(
                ({ name, share }) => `${limitLabels[name]}: ${percent(share)}`
              )
              .join(", ")}
            . <Link to="/usage">See the limits</Link>
          </AlertDescription>
        </Alert>
      )}
      {notices.length > 0 && <Notices notices={notices} />}
      {/* What others wait for comes first. */}
      {me.employee && toDecide.length === 0 && (
        <YourLeave code={me.employee.code} />
      )}
      {decides && <WaitingRequests requests={toDecide} />}
      {me.employee && toDecide.length > 0 && (
        <YourLeave code={me.employee.code} />
      )}
      {officeWork.length > 0 && (
        <ListCard
          title="Office requests"
          empty=""
          action={
            <Link
              to="/office-requests"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              See all
            </Link>
          }
        >
          {officeWork.map((request) => (
            <OfficeRequestItem key={request.id} request={request} />
          ))}
        </ListCard>
      )}
      {tasks.data.length > 0 && <TasksToSee tasks={tasks.data} />}
      {checklistTasks.data.length > 0 && (
        <ChecklistTasks tasks={checklistTasks.data} />
      )}
      {waiting.length > 0 && (
        <ListCard title="Your requests" empty="">
          {waiting.map((request) => (
            <OwnRequestItem key={request.id} request={request} />
          ))}
        </ListCard>
      )}
      {me.employee && myMissing.length > 0 && (
        <Card role="group" aria-label="Missing from your record">
          <CardHeader className="border-b">
            <CardTitle>Missing from your record</CardTitle>
            <CardAction>
              <Link
                to={`/employees/${me.employee.code}`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" })
                )}
              >
                Open your record
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {names(myMissing)}
          </CardContent>
        </Card>
      )}
      <ListCard
        title="Away today"
        empty="Nobody is on leave today"
        action={
          <Link
            to={
              me.isManager || me.roles.includes("hr")
                ? "/leave/team/calendar"
                : "/away"
            }
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Calendar
          </Link>
        }
      >
        {awayToday.map((away) => (
          <AwayItem key={away.requestId} away={away} />
        ))}
      </ListCard>
      {endingWarranties.length > 0 && (
        <ListCard title="Warranties that end soon" empty="">
          {endingWarranties.map((warranty) => (
            <WarrantyItem key={warranty.id} warranty={warranty} />
          ))}
        </ListCard>
      )}
      {(incomplete || upcoming.length > 0) && (
        <ListCard title="Upcoming dates" empty="Nothing in the next 30 days">
          {upcoming.map((entry) => (
            <UpcomingItem
              key={`${entry.kind} ${entry.date} ${entry.employee.code}`}
              entry={entry}
            />
          ))}
        </ListCard>
      )}
      {/* Without any, it is only the way to older ones or to write one. */}
      {notices.length === 0 && <Notices notices={notices} />}
      {incomplete && <IncompleteRecords people={incomplete} />}
    </div>
  )
}

/** What HR tells everyone. HR also writes a new one from here. */
function Notices({ notices }: { notices: Home["notices"] }) {
  const isHr = useIsHr()

  return (
    <ListCard
      title="Notices"
      empty="No notices now"
      action={
        <div className="flex flex-wrap justify-end gap-2">
          <Link
            to="/notices"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            All notices
          </Link>
          {isHr && (
            <Link
              to="/notices/new"
              className={cn(buttonVariants({ size: "sm" }))}
            >
              New notice
            </Link>
          )}
        </div>
      }
    >
      {notices.map((notice) => (
        <NoticeItem key={notice.id} notice={notice} />
      ))}
    </ListCard>
  )
}

/** How many days are left. */
function YourLeave({ code }: { code: string }) {
  const { data, error, refetch } = useQuery(employeeLeaveQuery(code))
  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!data) {
    return (
      <Loading>
        <DetailsSkeleton title="Your leave" rows={2} />
      </Loading>
    )
  }
  const balances = data.balances.filter(
    ({ type, left }) => type.active && left !== null
  )

  return (
    <Card role="group" aria-label="Your leave">
      <CardHeader className="border-b">
        <CardTitle>Your leave</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-3 gap-3 text-sm">
          {balances.map(({ type, left, waiting }) => (
            <div key={type.id}>
              <dt className="text-xs text-muted-foreground">{type.name}</dt>
              <dd className="font-medium">{formatDays(left ?? 0)} left</dd>
              {waiting > 0 && (
                <dd className="text-xs text-muted-foreground">
                  {formatDays(waiting)} waiting
                </dd>
              )}
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}

/** What is due, what has news, and what waits for a check. */
function TasksToSee({ tasks }: { tasks: TaskSummary[] }) {
  return (
    <ListCard
      title="Your tasks"
      empty=""
      action={
        <Link
          to="/tasks"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          See all
        </Link>
      }
    >
      {tasks.slice(0, firstShown).map((task) => (
        <WaitingTaskItem key={task.id} task={task} />
      ))}
    </ListCard>
  )
}

/** Tasks for someone who joins or leaves, the most urgent first. */
function ChecklistTasks({ tasks }: { tasks: WaitingTask[] }) {
  const [showsAll, setShowsAll] = useState(false)
  const shown = showsAll ? tasks : tasks.slice(0, firstShown)

  return (
    <ListCard
      title="Joining and leaving"
      empty="Nothing to do"
      action={
        tasks.length > firstShown && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowsAll(!showsAll)}
          >
            {showsAll ? "Show fewer" : `Show all ${tasks.length}`}
          </Button>
        )
      }
    >
      {shown.map((task) => (
        <WaitingChecklistTaskItem key={task.id} task={task} />
      ))}
    </ListCard>
  )
}

function UpcomingItem({ entry }: { entry: UpcomingDate }) {
  const { kind, date, employee } = entry
  const isPast = date < officeToday()

  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={`/employees/${employee.code}`}
      description={`${upcomingLabels[kind]}, ${formatDate(date)}`}
      badge={
        kind === "status_change" ? (
          <StatusBadge status={entry.status} />
        ) : (
          isPast && <Badge variant="destructive">Passed</Badge>
        )
      }
    />
  )
}

function IncompleteRecords({
  people,
}: {
  people: NonNullable<Home["incomplete"]>
}) {
  const [showsAll, setShowsAll] = useState(false)
  const shown = showsAll ? people : people.slice(0, firstShown)

  return (
    <ListCard
      title="Records with missing details"
      empty="Every record is complete"
      action={
        people.length > firstShown && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowsAll(!showsAll)}
          >
            {showsAll ? "Show fewer" : `Show all ${people.length}`}
          </Button>
        )
      }
    >
      {shown.map(({ employee, missing }) => (
        <PersonItem
          key={employee.code}
          name={employee.fullName}
          code={employee.code}
          to={`/employees/${employee.code}`}
          description={names(missing)}
        />
      ))}
    </ListCard>
  )
}
