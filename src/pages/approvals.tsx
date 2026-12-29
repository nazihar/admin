import { Link } from "react-router"

import {
  AnswerBar,
  AnswerButtons,
  ChooseRequest,
  AnswerDialogs,
} from "@/components/answer-requests"
import { ExportButton } from "@/components/export-button"
import { ResetFilters } from "@/components/empty-state"
import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import {
  findRequests,
  RequestFilter,
  requestRules,
} from "@/components/request-filter"
import { RequestRowCard } from "@/components/request-row-card"
import { StatusBadge } from "@/components/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { useAnswers } from "@/hooks/use-answers"
import { useFilters } from "@/hooks/use-filters"
import { useOlder } from "@/hooks/use-older"
import { Refused, allRequestsQuery, exportRequests, useIsHr } from "@/lib/api"
import { downloadRequests } from "@/lib/request-file"
import { approvalPathOf, titleOf, wordsOf } from "@/lib/request-words"
import { requestStatus } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { RequestLists, RequestSummary } from "../../shared/requests"

/** Other people's requests, for whoever answers them. */
export function ApprovalsPage() {
  const kept = useFilters(requestRules)
  const {
    data: lists,
    error,
    refetch,
    older,
  } = useOlder(
    allRequestsQuery,
    kept.isFiltered,
    ({ hasOlder }) => hasOlder.decided
  )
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
  return <ApprovalsTable lists={lists} kept={kept} older={older} />
}

/** What waits for this person comes first, and what is decided comes last. */
function ApprovalsTable({
  lists,
  kept,
  older,
}: {
  lists: RequestLists | undefined
  kept: ReturnType<typeof useFilters<typeof requestRules>>
  older: ReturnType<typeof useOlder>["older"]
}) {
  const everything = lists && [
    ...lists.toDecide,
    ...lists.waitingForOthers,
    ...lists.decided,
  ]
  const shown = everything && findRequests(everything, kept.filters)
  const isHr = useIsHr()
  const toDecide = lists?.toDecide ?? []
  // Only what is in sight can be chosen.
  const answers = useAnswers(findRequests(toDecide, kept.filters))
  const { quick, chosen, chooseAll } = answers

  const actionsFor = (request: RequestSummary) =>
    quick.includes(request) ? (
      <AnswerButtons answers={answers} request={request} />
    ) : toDecide.includes(request) ? (
      <Link
        to={approvalPathOf(request)}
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
      isActions: true,
      cell: actionsFor,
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
        actions={
          isHr && (
            <ExportButton
              disabled={!shown?.length || older.isLoading}
              save={async () =>
                downloadRequests(
                  await exportRequests(
                    kept.isFiltered ? shown!.map(({ id }) => id) : null
                  ),
                  false
                )
              }
            />
          )
        }
      />
      <RequestFilter
        requests={everything ?? []}
        kept={kept}
        placeholder="Person or request"
      />
      <AnswerBar answers={answers} chooseAllClassName="md:hidden" />
      <DataTable
        label="Approvals"
        older={older}
        columns={columns}
        rows={shown}
        keyOf={({ id }) => id}
        linkTo={approvalPathOf}
        card={(request) => (
          <RequestRowCard
            request={request}
            to={approvalPathOf(request)}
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
                action: <ResetFilters onReset={kept.reset} />,
              }
        }
      />
      <AnswerDialogs answers={answers} />
    </>
  )
}
