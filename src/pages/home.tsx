import { useQuery } from "@tanstack/react-query"
import {
  BriefcaseIcon,
  CalendarClockIcon,
  ChevronRightIcon,
  FileSignatureIcon,
  InboxIcon,
  MegaphoneIcon,
  ShieldCheckIcon,
  SquareCheckBigIcon,
  UserPenIcon,
  UsersIcon,
  WrenchIcon,
} from "lucide-react"
import { Link } from "react-router"

import {
  FixToday,
  needsFix,
  OwnDay,
  TeamToday,
} from "@/components/home-attendance"
import {
  CountLine,
  SmallCard,
  SmallLink,
  type HomeCount,
} from "@/components/home-parts"
import { InstallOffer } from "@/components/install-offer"
import { LoadProblem } from "@/components/load-problem"
import { NewRequestLink } from "@/components/new-request-link"
import { PageHeader } from "@/components/page-header"
import { PersonAvatar } from "@/components/person"
import { ListSkeleton, Loading } from "@/components/skeletons"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { UrgentCard } from "@/components/urgent-card"
import {
  employeeLeaveQuery,
  homeAttendanceQuery,
  homeQuery,
  meQuery,
  requestsQuery,
  useIsHr,
} from "@/lib/api"
import { formatDays, formatShortDate } from "@/lib/format"
import { homeListPath, homeLists, shownOnHome } from "@/lib/home-lists"
import { waitingMemosQuery } from "@/lib/memo-api"
import { needsMe } from "@/lib/memo-words"
import { expectedPeopleQuery } from "@/lib/project-api"
import { alertTones, badgeTones } from "@/lib/status"
import { waitingTasksQuery } from "@/lib/task-api"
import { findUrgent } from "@/lib/urgent"
import type { Home, HomeAttendance } from "../../shared/home"
import type { NoticeSummary } from "../../shared/notices"
import { officeToday } from "../../shared/today"

export function HomePage() {
  const { data: me } = useQuery(meQuery)

  return (
    <>
      <PageHeader
        page="Home"
        about={<OwnDay />}
        mainOnPhone="plus"
        main={
          me?.employee && (
            <>
              <FixToday className="hidden md:inline-flex" />
              <NewRequestLink />
            </>
          )
        }
      />
      <InstallOffer />
      <FixToday className="h-11 w-full md:hidden" />
      <HomeCards />
    </>
  )
}

const cardRow = "grid gap-4 @4xl:auto-cols-fr @4xl:grid-flow-col"

function HomeCards() {
  const { data: me } = useQuery(meQuery)
  const isHr = useIsHr()
  const home = useQuery(homeQuery)
  const requests = useQuery(requestsQuery)
  const tasks = useQuery(waitingTasksQuery)
  const memos = useQuery(waitingMemosQuery)
  // Home is still of use without it, so it never shows a problem.
  const { data: attendance, isPending: isAsking } =
    useQuery(homeAttendanceQuery)
  const expected = useQuery({ ...expectedPeopleQuery, enabled: isHr })

  const queries = [home, requests, tasks, memos, ...(isHr ? [expected] : [])]
  const error = queries.find((query) => query.error)?.error
  if (error) {
    return (
      <LoadProblem
        error={error}
        retry={() => Promise.all(queries.map((query) => query.refetch()))}
      />
    )
  }
  if (
    !me ||
    !home.data ||
    !requests.data ||
    !tasks.data ||
    !memos.data ||
    isAsking ||
    (isHr && !expected.data)
  ) {
    return (
      <Loading>
        <ListSkeleton rows={2} withAvatar />
        <div className={cardRow}>
          <ListSkeleton title="Notices" rows={2} />
          <ListSkeleton title="Away today" rows={2} withAvatar />
          <ListSkeleton rows={2} />
        </div>
      </Loading>
    )
  }

  const { toDecide } = requests.data
  const { notices, myMissing, officeWork = [] } = home.data
  const urgent = findUrgent(
    {
      ownCode: me.employee?.code,
      isHr,
      home: home.data,
      attendance,
      requests: toDecide,
      tasks: tasks.data,
      memos: memos.data,
    },
    officeToday()
  )
  const waiting: HomeCount[] = [
    {
      icon: InboxIcon,
      label: "Requests to approve",
      count: toDecide.length,
      to: "/approvals",
    },
    {
      icon: FileSignatureIcon,
      label: "Memos to sign or change",
      count: memos.data.filter(needsMe).length,
      to: "/memos",
    },
    {
      icon: SquareCheckBigIcon,
      label: "Tasks due or with news",
      count: tasks.data.length,
      to: "/tasks",
    },
    {
      icon: WrenchIcon,
      label: "Office requests",
      count: officeWork.length,
      to: "/office-requests",
    },
    {
      icon: UserPenIcon,
      label: "Missing from your record",
      count: myMissing.length,
      to: `/employees/${me.employee?.code}`,
    },
  ].filter(({ count }) => count > 0)
  const newest = notices.find(({ isNew }) => isNew)

  return (
    <>
      {newest && <NewNotice notice={newest} />}
      <UrgentCard
        rows={urgent}
        empty={
          waiting.length > 0
            ? "Nothing urgent today"
            : needsFix(attendance)
              ? "Nothing else is waiting for you today"
              : "Nothing is waiting for you today"
        }
      />
      {waiting.length > 0 && <WaitingForYou counts={waiting} />}
      <div className={cardRow}>
        <Notices
          notices={notices.filter((notice) => notice !== newest)}
          empty={newest ? "No other notices" : "No notices now"}
        />
        <AwayToday
          team={attendance?.team ?? null}
          away={home.data.awayToday}
          seesTeam={isHr || me.isManager}
        />
        {isHr || me.isManager || me.handlesOffice ? (
          <ComingUp home={home.data} joining={expected.data?.length ?? 0} />
        ) : (
          me.employee && <YourLeave code={me.employee.code} />
        )}
      </div>
    </>
  )
}

/** The newest one that this person hasn't read. Then it goes to the others. */
const NewNotice = ({ notice }: { notice: NoticeSummary }) => (
  <Item
    variant="outline"
    className={alertTones.blue}
    render={<Link to={`/notices/${notice.id}`} />}
  >
    <ItemMedia variant="icon">
      <MegaphoneIcon />
    </ItemMedia>
    <ItemContent className="min-w-0">
      <ItemTitle className="line-clamp-none">{notice.title}</ItemTitle>
    </ItemContent>
    <ItemActions>
      <Badge className={badgeTones.blue}>New notice</Badge>
      <ChevronRightIcon className="size-4" />
    </ItemActions>
  </Item>
)

/** How much of each kind there is. Each kind is answered on its own page. */
const WaitingForYou = ({ counts }: { counts: HomeCount[] }) => (
  <Card role="group" aria-label="Waiting for you" className="gap-0 pb-0">
    <CardHeader className="border-b">
      <CardTitle>Waiting for you</CardTitle>
    </CardHeader>
    <CardContent className="px-0">
      <div
        role="list"
        className="divide-y @4xl:flex @4xl:divide-x @4xl:divide-y-0"
      >
        {counts.map((entry) => (
          <div key={entry.to} role="listitem" className="min-w-0 @4xl:flex-1">
            <CountLine {...entry} isTile={counts.length > 1} />
          </div>
        ))}
      </div>
    </CardContent>
  </Card>
)

/** What HR tells everyone. HR also writes a new one from here. */
function Notices({
  notices,
  empty,
}: {
  notices: NoticeSummary[]
  empty: string
}) {
  const isHr = useIsHr()

  return (
    <SmallCard
      title="Notices"
      empty={empty}
      action={
        <>
          <SmallLink to="/notices" label="All notices">
            View all
          </SmallLink>
          {isHr && (
            <SmallLink to="/notices/new" label="New notice">
              New
            </SmallLink>
          )}
        </>
      }
    >
      {notices.slice(0, shownOnHome).map(({ id, title, writtenAt, isNew }) => (
        <Item
          key={id}
          className="flex-nowrap rounded-none border-0 px-4"
          render={<Link to={`/notices/${id}`} />}
        >
          <ItemMedia variant="icon" className="text-muted-foreground">
            <MegaphoneIcon />
          </ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="font-normal">{title}</ItemTitle>
          </ItemContent>
          {isNew ? (
            <StatusBadge status="new" />
          ) : (
            <span className="whitespace-nowrap text-muted-foreground">
              {formatShortDate(officeToday(new Date(writtenAt)))}
            </span>
          )}
        </Item>
      ))}
    </SmallCard>
  )
}

function AwayToday({
  away,
  team,
  seesTeam,
}: {
  away: Home["awayToday"]
  /** Who came, for whoever may know it. It takes the place of one row. */
  team: HomeAttendance["team"]
  seesTeam: boolean
}) {
  const isLast = (endsOn: string) => endsOn === officeToday()
  const most = team ? shownOnHome - 1 : shownOnHome

  return (
    <SmallCard
      title={team ? "Today" : "Away today"}
      empty="Nobody is on leave today"
      action={
        <SmallLink to={seesTeam ? "/leave/team/calendar" : "/away"}>
          {away.length > most ? `View all ${away.length}` : "Calendar"}
        </SmallLink>
      }
    >
      {team && <TeamToday team={team} />}
      {team && away.length === 0 && (
        <p className="px-4 py-2.5 text-muted-foreground">Nobody is on leave</p>
      )}
      {away.slice(0, most).map(({ requestId, employee, endsOn }) => (
        <Item
          key={requestId}
          className="flex-nowrap rounded-none border-0 px-4 py-2"
        >
          <PersonAvatar
            name={employee.fullName}
            code={employee.code}
            size="sm"
          />
          <ItemContent className="min-w-0">
            <ItemTitle className="font-normal">{employee.fullName}</ItemTitle>
          </ItemContent>
          <span className="whitespace-nowrap text-muted-foreground">
            {isLast(endsOn)
              ? team
                ? "Leave today"
                : "Today"
              : `${team ? "Leave, until" : "Until"} ${formatShortDate(endsOn)}`}
          </span>
        </Item>
      ))}
    </SmallCard>
  )
}

/** For whoever looks after others or the equipment. Lists open in a drawer. */
function ComingUp({ home, joining }: { home: Home; joining: number }) {
  const { upcoming, incomplete = [], endingWarranties = [] } = home
  const counts: HomeCount[] = [
    {
      icon: UsersIcon,
      label: homeLists.joining,
      count: joining,
      to: homeListPath("joining"),
    },
    {
      icon: CalendarClockIcon,
      label: homeLists.dates,
      count: upcoming.length,
      to: homeListPath("dates"),
    },
    {
      icon: BriefcaseIcon,
      label: homeLists.missing,
      count: incomplete.length,
      to: homeListPath("missing"),
    },
    {
      icon: ShieldCheckIcon,
      label: homeLists.warranties,
      count: endingWarranties.length,
      to: homeListPath("warranties"),
    },
  ].filter(({ count }) => count > 0)

  return (
    <SmallCard title="Coming up" empty="Nothing in the next 30 days">
      {counts.map((entry) => (
        <CountLine key={entry.to} {...entry} />
      ))}
    </SmallCard>
  )
}

/** How many days are left. */
function YourLeave({ code }: { code: string }) {
  const { data, error, refetch } = useQuery(employeeLeaveQuery(code))
  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!data) {
    return (
      <Loading>
        <ListSkeleton title="Your leave" rows={2} />
      </Loading>
    )
  }

  return (
    <SmallCard
      title="Your leave"
      empty="No leave types yet"
      action={<SmallLink to="/leave">My leave</SmallLink>}
    >
      {data.balances
        .filter(({ type, left }) => type.active && left !== null)
        .map(({ type, left }) => (
          <Item key={type.id} className="rounded-none border-0 px-4">
            <ItemContent>
              <ItemTitle className="font-normal">{type.name}</ItemTitle>
            </ItemContent>
            <span className="font-medium">{formatDays(left ?? 0)} left</span>
          </Item>
        ))}
    </SmallCard>
  )
}
