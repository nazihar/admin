import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import {
  AnswerBar,
  AnswerButtons,
  ChooseRequest,
  RefuseFromList,
} from "@/components/answer-requests"
import { ResetFilters } from "@/components/empty-state"
import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { RequestFilter } from "@/components/request-filter"
import { RequestRowCard } from "@/components/request-row-card"
import { StatusBadge } from "@/components/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { useAnswers } from "@/hooks/use-answers"
import { Refused, requestsQuery } from "@/lib/api"
import { titleOf, wordsOf } from "@/lib/request-words"
import { requestStatus } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { RequestLists, RequestSummary } from "../../shared/requests"

/** Other people's requests, for whoever answers them. */
export function ApprovalsPage() {
  const { data: lists, error, refetch } = useQuery(requestsQuery)
  const problem =
    error ??
    (lists && !lists.decides ? new Refused({ error: "not_allowed" }) : null)

  if (problem) {
    return (
      <>
        <PageHeader page="Approvals" />
        <LoadProblem error={problem} retry={refetch} />
      </>
    )
  }
  return <ApprovalsTable lists={lists} />
}

/** What waits for this person comes first, and what is decided comes last. */
function ApprovalsTable({ lists }: { lists: RequestLists | undefined }) {
  const [chosenStatuses, setChosenStatuses] = useState<string[]>([])
  const isShown = (request: RequestSummary) =>
    chosenStatuses.length === 0 ||
    chosenStatuses.includes(requestStatus(request))
  const everything = lists && [
    ...lists.toDecide,
    ...lists.waitingForOthers,
    ...lists.decided,
  ]
  const toDecide = lists?.toDecide ?? []
  // Only what is in sight can be chosen.
  const answers = useAnswers(toDecide.filter(isShown))
  const { quick, chosen, chooseAll } = answers

  const actionsFor = (request: RequestSummary) =>
    quick.includes(request) ? (
      <AnswerButtons answers={answers} request={request} />
    ) : toDecide.includes(request) ? (
      <Link
        to={`/approvals/${request.id}`}
        aria-label={`Review ${request.employee.fullName}, ${titleOf(request)}`}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
      >
        Review
      </Link>
    ) : null

  const choice: Column<RequestSummary> = {
    title: "Choose",
    head: (
      <Checkbox
        aria-label="Choose all"
        checked={chosen.length === quick.length}
        onCheckedChange={chooseAll}
      />
    ),
    cell: (request) => <ChooseRequest answers={answers} request={request} />,
  }
  const columns: Column<RequestSummary>[] = [
    ...(quick.length > 1 ? [choice] : []),
    {
      title: "Employee",
      isLink: true,
      cell: ({ employee }) => (
        <PersonName name={employee.fullName} code={employee.code} />
      ),
    },
    {
      title: "Request",
      isLong: true,
      cell: (request) => (
        <>
          <div>{titleOf(request)}</div>
          <div className="text-muted-foreground">{wordsOf(request)}</div>
        </>
      ),
    },
    {
      title: "Status",
      from: "medium",
      cell: (request) => <StatusBadge status={requestStatus(request)} />,
    },
    {
      title: "Actions",
      cell: (request) => (
        // Above the link that covers the row. Under each other in a narrow table.
        <div className="relative z-10 flex w-fit flex-col gap-2 @4xl:flex-row">
          {actionsFor(request)}
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        page="Approvals"
        about={
          <ListCount
            count={lists?.toDecide.length}
            one="request waits for you"
            many="requests wait for you"
          />
        }
      />
      <RequestFilter
        requests={everything ?? []}
        selected={chosenStatuses}
        onChange={setChosenStatuses}
      />
      <AnswerBar answers={answers} chooseAllClassName="md:hidden" />
      <DataTable
        label="Approvals"
        columns={columns}
        rows={everything?.filter(isShown)}
        keyOf={({ id }) => id}
        linkTo={({ id }) => `/approvals/${id}`}
        card={(request) => (
          <RequestRowCard
            request={request}
            to={`/approvals/${request.id}`}
            title={
              <PersonName
                name={request.employee.fullName}
                code={request.employee.code}
              />
            }
            description={`${titleOf(request)}, ${wordsOf(request)}`}
            before={<ChooseRequest answers={answers} request={request} />}
            actions={actionsFor(request)}
          />
        )}
        empty={
          everything?.length === 0
            ? {
                title: "No requests yet",
                help: "Requests that need your answer will appear here.",
              }
            : {
                title: "Nothing matches",
                action: <ResetFilters onReset={() => setChosenStatuses([])} />,
              }
        }
      />
      <RefuseFromList answers={answers} />
    </>
  )
}
