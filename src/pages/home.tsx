import { useQuery } from "@tanstack/react-query"
import { TriangleAlertIcon } from "lucide-react"
import { Link } from "react-router"

import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import { PageHeader } from "@/components/page-header"
import { AwayItem } from "@/components/away-item"
import { CardColumns } from "@/components/card-columns"
import { HomeListCard, ViewAll } from "@/components/home-card"
import {
  IncompleteItem,
  MissingDetails,
  UpcomingItem,
} from "@/components/home-items"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { NewRequestLink } from "@/components/new-request-link"
import { NoticeItem } from "@/components/notice-item"
import { OfficeRequestItem } from "@/components/office-request-item"
import { OwnRequestItem } from "@/components/request-item"
import { ExpectedPeople } from "@/components/expected-people"
import { WaitingMemoItem } from "@/components/waiting-memo-item"
import { WaitingTaskItem } from "@/components/waiting-task-item"
import { WarrantyItem } from "@/components/warranty-item"
import { WaitingRequests } from "@/components/waiting-requests"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"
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
} from "@/lib/api"
import { formatDay, formatDays } from "@/lib/format"
import { shownOnHome } from "@/lib/home-lists"
import { waitingMemosQuery } from "@/lib/memo-api"
import { ownActions } from "@/lib/request-words"
import { waitingTasksQuery } from "@/lib/task-api"
import { cn } from "@/lib/utils"
import { limitLabels, percent } from "../../shared/limits"
import type { TaskSummary } from "../../shared/tasks"
import type { Home } from "../../shared/home"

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

  const tasks = useQuery(waitingTasksQuery)
  const memos = useQuery(waitingMemosQuery)

  const error = home.error ?? requests.error ?? tasks.error ?? memos.error
  if (error) {
    return (
      <LoadProblem
        error={error}
        retry={() =>
          Promise.all(
            [home, requests, tasks, memos].map((query) => query.refetch())
          )
        }
      />
    )
  }
  if (!me || !home.data || !requests.data || !tasks.data || !memos.data) {
    return (
      <Loading>
        <CardColumns>
          <DetailsSkeleton title="Your leave" rows={2} />
          <ListSkeleton title="Away today" withAvatar />
        </CardColumns>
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
    <>
      {missedBackup && (
        <Alert variant="destructive">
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
        <Alert variant="destructive">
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
      <CardColumns>
        {notices.length > 0 && <Notices notices={notices} />}
        {/* What others wait for comes first. */}
        {me.employee && toDecide.length === 0 && (
          <YourLeave code={me.employee.code} />
        )}
        {decides && <WaitingRequests requests={toDecide} />}
        {me.employee && toDecide.length > 0 && (
          <YourLeave code={me.employee.code} />
        )}
        {memos.data.length > 0 && (
          <ListCard title="Memos" empty="" action={<ViewAll to="/memos" />}>
            {memos.data.slice(0, shownOnHome).map((memo) => (
              <WaitingMemoItem key={memo.id} memo={memo} />
            ))}
          </ListCard>
        )}
        {officeWork.length > 0 && (
          <ListCard
            title="Office requests"
            empty=""
            action={<ViewAll to="/office-requests" count={officeWork.length} />}
          >
            {officeWork.slice(0, shownOnHome).map((request) => (
              <OfficeRequestItem key={request.id} request={request} />
            ))}
          </ListCard>
        )}
        {tasks.data.length > 0 && <TasksToSee tasks={tasks.data} />}
        <ExpectedPeople />
        {waiting.length > 0 && (
          <ListCard
            title="Your requests"
            empty=""
            action={<ViewAll to="/requests" />}
          >
            {waiting.slice(0, shownOnHome).map((request) => (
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
              <MissingDetails missing={myMissing} />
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
              {awayToday.length > shownOnHome
                ? `View all ${awayToday.length}`
                : "Calendar"}
            </Link>
          }
        >
          {awayToday.slice(0, shownOnHome).map((away) => (
            <AwayItem key={away.requestId} away={away} />
          ))}
        </ListCard>
        {endingWarranties.length > 0 && (
          <HomeListCard list="warranties" rows={endingWarranties}>
            {(warranty) => (
              <WarrantyItem key={warranty.id} warranty={warranty} />
            )}
          </HomeListCard>
        )}
        {(incomplete || upcoming.length > 0) && (
          <HomeListCard
            list="dates"
            empty="Nothing in the next 30 days"
            rows={upcoming}
          >
            {(entry) => (
              <UpcomingItem
                key={`${entry.kind} ${entry.date} ${entry.employee.code}`}
                entry={entry}
              />
            )}
          </HomeListCard>
        )}
        {/* Without any, it is only the way to older ones or to write one. */}
        {notices.length === 0 && <Notices notices={notices} />}
        {incomplete && (
          <HomeListCard
            list="missing"
            empty="Every record is complete"
            rows={incomplete}
          >
            {(record) => (
              <IncompleteItem key={record.employee.code} record={record} />
            )}
          </HomeListCard>
        )}
      </CardColumns>
    </>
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
      {notices.slice(0, shownOnHome).map((notice) => (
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
    <ListCard title="Your tasks" empty="" action={<ViewAll to="/tasks" />}>
      {tasks.slice(0, shownOnHome).map((task) => (
        <WaitingTaskItem key={task.id} task={task} />
      ))}
    </ListCard>
  )
}
