import { officeToday } from "../../shared/today"
import type { ExportedRequest } from "../../shared/request-export"
import { download, makeExcel } from "./excel"
import { requestKindLabels } from "./labels"
import { titleOf, wordsOf } from "./request-words"
import { requestStatus, statuses } from "./status"

type Column = [
  header: string,
  width: number,
  value: (one: ExportedRequest) => string | number,
]

/** Written like this, Excel sorts the days. */
const dayOf = (moment: string | undefined) =>
  moment ? officeToday(new Date(moment)) : ""

const nameOf = (answer: ExportedRequest["answer"]) =>
  answer ? [answer.by.name, answer.by.code].filter(Boolean).join(", ") : ""

const kindColumn: Column = [
  "Kind",
  18,
  ({ request }) => requestKindLabels[request.kind],
]
const daysColumn: Column = [
  "Days of leave",
  14,
  ({ request }) => (request.kind === "leave" ? request.days : ""),
]

const columnsFor = (isOffice: boolean): Column[] => [
  ["Employee ID", 14, ({ request }) => request.employee.code],
  ["Full name", 28, ({ request }) => request.employee.fullName],
  ...(isOffice ? [] : [kindColumn]),
  ["Request", 24, ({ request }) => titleOf(request)],
  ["Details", 44, ({ request }) => wordsOf(request).replaceAll("\u00a0", " ")],
  ...(isOffice ? [] : [daysColumn]),
  ["Sent on", 12, ({ request }) => dayOf(request.sentAt)],
  ["Status", 20, ({ request }) => statuses[requestStatus(request)].label],
  ["Approved by manager", 28, ({ managerApproval }) => nameOf(managerApproval)],
  [
    "Manager approved on",
    20,
    ({ managerApproval }) => dayOf(managerApproval?.at),
  ],
  ["Answered by", 28, ({ answer }) => nameOf(answer)],
  ["Answered on", 14, ({ answer }) => dayOf(answer?.at)],
]

/** The sheet, without the columns that office requests never fill. */
export function requestSheet(requests: ExportedRequest[], isOffice: boolean) {
  const columns = columnsFor(isOffice)
  return {
    sheet: isOffice ? "Office requests" : "Requests",
    widths: columns.map(([, width]) => width),
    rows: [
      columns.map(([header]) => header),
      ...requests.map((one) => columns.map(([, , value]) => value(one))),
    ],
  }
}

export async function downloadRequests(
  requests: ExportedRequest[],
  isOffice: boolean
) {
  download(
    await makeExcel([requestSheet(requests, isOffice)]),
    `${isOffice ? "office-requests" : "requests"}-${officeToday()}.xlsx`
  )
}
