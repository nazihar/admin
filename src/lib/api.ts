import {
  infiniteQueryOptions,
  QueryCache,
  QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"

import type { Background, NewConsent } from "../../shared/background"
import type {
  EditablePart,
  EmergencyContact,
  JobChange,
  StatusChange,
} from "../../shared/editing"
import type {
  EmployeeRecord,
  EmployeeSummary,
  Me,
  NewEmployee,
  NewEmployeeOptions,
  PersonLink,
} from "../../shared/employees"
import type { ActivityPage } from "../../shared/activity"
import type { CustomField } from "../../shared/custom-fields"
import type { ExportedPerson, ExportExtra } from "../../shared/export"
import type { Home } from "../../shared/home"
import type {
  AttendanceMonth,
  AttendanceReportPart,
  AttendanceTeam,
} from "../../shared/attendance"
import type {
  AttendanceSettings,
  Shift,
  ShiftTimes,
} from "../../shared/attendance-settings"
import type { DeviceConnection } from "../../shared/attendance-device"
import type { ImportResult } from "../../shared/import-result"
import type { EmployeeLeave } from "../../shared/leave"
import type { LeaveMonth } from "../../shared/leave-calendar"
import type { LeaveDates } from "../../shared/leave-days"
import type {
  LeaveBalanceSheet,
  LeaveImportResult,
} from "../../shared/leave-import"
import type {
  Holiday,
  LeaveSettings,
  LeaveType,
} from "../../shared/leave-settings"
import type {
  EquipmentDetails,
  EquipmentSummary,
  EquipmentValues,
  RepairValues,
} from "../../shared/equipment"
import type {
  LetterDetails,
  LetterText,
  LetterTemplate,
} from "../../shared/letters"
import type { ListName, Lists } from "../../shared/lists"
import type {
  OfficialIdChanges,
  OfficialIdField,
} from "../../shared/official-ids"
import {
  mostPunches,
  type Punch,
  type PunchesAdded,
  type UnknownNumbers,
} from "../../shared/punches"
import type {
  NoticeDetails,
  NoticeSummary,
  NoticeValues,
} from "../../shared/notices"
import type {
  NewOfficeRequest,
  OfficeDetails,
  OfficeSummary,
} from "../../shared/office-requests"
import type { Photos } from "../../shared/photos"
import type {
  RequestDetails,
  RequestLists,
  RequestSummary,
  WorkPlace,
} from "../../shared/requests"
import type { SuggestSection } from "../../shared/suggestions"
import type {
  Checklist,
  ChecklistKind,
  Checklists,
  TaskDetails,
  TaskValues,
  UsualTask,
  UsualTaskValues,
  WaitingTask,
} from "../../shared/checklists"
import type { Usage } from "../../shared/limits"
import type { UserEntry } from "../../shared/users"
import { managesEquipment, seesEquipment, type Role } from "../../shared/access"
import type { RefusalBody, RefusalCode } from "../../shared/refusals"

/** The server refused, and said why. */
export class Refused extends Error {
  readonly code: RefusalCode
  readonly fields: string[]

  constructor({ error, fields = [] }: RefusalBody) {
    super(error)
    this.name = "Refused"
    this.code = error
    this.fields = fields
  }
}

export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown
): Promise<T> {
  return answerOf<T>(
    await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  )
}

/** Sends the picture itself, or removes the one that is there. */
const sendPhoto = async (path: string, photo: Blob | null) =>
  answerOf<void>(
    await fetch(`/api${path}`, {
      method: photo ? "PUT" : "DELETE",
      headers: photo ? { "Content-Type": "image/jpeg" } : {},
      body: photo,
    })
  )

async function answerOf<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T
  if (response.ok) return (await response.json()) as T
  if (response.status >= 500) throw new Error("The server had a problem")
  throw new Refused((await response.json()) as RefusalBody)
}

export function createQueryClient() {
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      // Asking again who is signed in leads to the sign-in page.
      onError: (error, { queryKey }) => {
        if (
          error instanceof Refused &&
          error.code === "not_signed_in" &&
          queryKey[0] !== "me"
        ) {
          void queryClient.invalidateQueries({ queryKey: ["me"] })
        }
      },
    }),
    defaultOptions: {
      queries: {
        // Screens don't refresh by themselves, so the database can sleep.
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: (failures, error) => !(error instanceof Refused) && failures < 1,
      },
    },
  })
  return queryClient
}

export const useSignIn = () =>
  useSessionChange((login: { email: string; password: string }) =>
    request<void>("/sign-in", "POST", login)
  )

export const useSendCode = () =>
  useMutation({
    mutationFn: (email: string) =>
      request<void>("/sign-in/code", "POST", { email }),
  })

type NewPassword = { email: string; code: string; password: string }

/** Also signs the person in. */
export const useSetPassword = () =>
  useSessionChange((login: NewPassword) =>
    request<void>("/sign-in/password", "POST", login)
  )

export const useSignOut = () =>
  useSessionChange(() => request<void>("/sign-out", "POST"))

/** Nothing of one person's data may stay for the next. */
function useSessionChange<T>(change: (input: T) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: change,
    onSuccess: () => queryClient.clear(),
  })
}

/** Which photo each person has. Loading it also gives a pass to open them. */
export const photosQuery = queryOptions({
  queryKey: ["photos"],
  queryFn: () => request<Photos>("/photos"),
  staleTime: 6 * 60 * 60 * 1000,
})

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: () => request<Me>("/me"),
  staleTime: 5 * 60_000,
})

/** Only for choosing what to show. The server decides what is allowed. */
export function useIsHr() {
  return useQuery(meQuery).data?.roles.includes("hr") ?? false
}

export function useSeesEquipment() {
  const { data: me } = useQuery(meQuery)
  return me !== undefined && seesEquipment(me)
}

export function useManagesEquipment() {
  const { data: me } = useQuery(meQuery)
  return me !== undefined && managesEquipment(me)
}

export const homeQuery = queryOptions({
  queryKey: ["home"],
  queryFn: () => request<Home>("/home"),
})

export const employeesQuery = queryOptions({
  queryKey: ["employees"],
  queryFn: () => request<EmployeeSummary[]>("/employees"),
})

export const employeeQuery = (code: string) =>
  queryOptions({
    queryKey: ["employee", code],
    queryFn: () =>
      request<EmployeeRecord>(`/employees/${encodeURIComponent(code)}`),
  })

export const newEmployeeOptionsQuery = queryOptions({
  queryKey: ["new-employee-options"],
  queryFn: () => request<NewEmployeeOptions>("/employees/new"),
  // Always ask again, because the suggested number changes.
  staleTime: 0,
  gcTime: 0,
})

export function useAddEmployee() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (employee: NewEmployee) =>
      request<{ code: string }>("/employees", "POST", employee),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

export const exportEmployees = (include: ExportExtra[]) =>
  request<ExportedPerson[]>("/employees/export", "POST", { include })

/** Checks the people from a file, and with "save" also adds them. */
export const importEmployees = (list: {
  people: unknown[]
  save: boolean
  giveLogins?: boolean
}) => request<ImportResult>("/employees/import", "POST", list)

export const requestsQuery = queryOptions({
  queryKey: ["requests"],
  queryFn: () => request<RequestLists>("/requests"),
})

export const requestQuery = (id: string) =>
  queryOptions({
    queryKey: ["request", id],
    queryFn: () =>
      request<RequestDetails>(`/requests/${encodeURIComponent(id)}`),
    // Decide on what the record says now, not a minute ago.
    staleTime: 0,
  })

/** With the ID of a request that waits, the new values take its place. */
export function useSuggestChange(section: SuggestSection, replaces?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (changes: Record<string, unknown>) =>
      request<{ id: string }>(
        `/requests/${section}${replaces ? `?replaces=${replaces}` : ""}`,
        "POST",
        changes
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: requestsQuery.queryKey }),
  })
}

/** For the signed-in person, or for someone else when HR gives their code. */
export function useRequestLeave(code?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (leave: LeaveDates & { typeId: string; note: string | null }) =>
      request<{ id: string }>(
        code ? `${recordPath(code)}/leave-requests` : "/leave-requests",
        "POST",
        leave
      ),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

const recordPath = (code: string) => `/employees/${encodeURIComponent(code)}`

export type NewCorrection = {
  date: string
  note: string
} & (
  | { kind: "times"; startedAt: string; endedAt: string }
  | { kind: WorkPlace; endsOn?: string }
)

/** The same as for leave. */
export function useRequestCorrection(code?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (correction: NewCorrection) =>
      request<{ id: string }>(
        code
          ? `${recordPath(code)}/attendance-corrections`
          : "/attendance-corrections",
        "POST",
        correction
      ),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

type RequestAnswer =
  | { type: "withdraw" | "cancel" }
  | { type: "shorten"; endsOn: string }
  | { type: "decide"; approve: true; evenIfRecordChanged: boolean }
  | { type: "decide"; approve: false; reason: string }

/** The kind says which of the two sorts of requests it is, if it is known. */
export type RequestLink = { id: string; kind?: RequestSummary["kind"] }

const requestPath = ({ id, kind }: RequestLink) =>
  `/${kind === "office" ? "office-requests" : "requests"}/${encodeURIComponent(id)}`

export function useAnswerRequest(which: RequestLink) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ type, ...details }: RequestAnswer) => {
      const action = type === "decide" ? "decision" : type
      const isEmpty = type === "withdraw" || type === "cancel"
      await request(
        `${requestPath(which)}/${action}`,
        "POST",
        isEmpty ? undefined : details
      )
    },
    // Also after a refusal, which often means someone else answered first.
    onSettled: () => queryClient.invalidateQueries(),
  })
}

/** Approves one after the other, and says which ones were not saved. */
export function useApproveRequests() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (requests: RequestSummary[]) => {
      const failed: { request: RequestSummary; error: Error }[] = []
      for (const each of requests) {
        try {
          await request(`${requestPath(each)}/decision`, "POST", {
            approve: true,
          })
        } catch (error) {
          failed.push({ request: each, error: error as Error })
        }
      }
      return failed
    },
    onSettled: () => queryClient.invalidateQueries(),
  })
}

export const officeRequestsQuery = queryOptions({
  queryKey: ["office-requests"],
  queryFn: () => request<OfficeSummary[]>("/office-requests"),
})

export const officeRequestQuery = (id: string) =>
  queryOptions({
    queryKey: ["office-requests", id],
    queryFn: () =>
      request<OfficeDetails>(`/office-requests/${encodeURIComponent(id)}`),
  })

export function useSendOfficeRequest() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (values: NewOfficeRequest) =>
      request<{ id: string }>("/office-requests", "POST", values),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

type OfficeMove =
  | { type: "start" | "seen" }
  | { type: "done"; message: string | null }
  | { type: "messages" | "reopen"; message: string }
  | { type: "give"; equipmentId: string; date: string }

export function useMoveOfficeRequest(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ type, ...details }: OfficeMove) =>
      request<void>(
        `/office-requests/${encodeURIComponent(id)}/${type}`,
        "POST",
        type === "start" || type === "seen" ? undefined : details
      ),
    // Also after a refusal, which often means someone else answered first.
    onSettled: () => queryClient.invalidateQueries(),
  })
}

export const usersQuery = queryOptions({
  queryKey: ["users"],
  queryFn: () => request<UserEntry[]>("/users"),
})

export const usageQuery = queryOptions({
  queryKey: ["usage"],
  queryFn: () => request<Usage>("/usage"),
})

export type ActivityFilters = {
  kinds: string[]
  /** Employee IDs of who did it, or of whose record it was. */
  people: string[]
  /** Dates such as 2026-01-31, or empty. */
  from: string
  to: string
}

export const activityPeopleQuery = queryOptions({
  queryKey: ["activity-people"],
  queryFn: () => request<PersonLink[]>("/activity/people"),
})

export const activityQuery = (filters: ActivityFilters) =>
  infiniteQueryOptions({
    queryKey: ["activity", filters],
    queryFn: ({ pageParam }) => {
      const { kinds, people, from, to } = filters
      const query = new URLSearchParams([
        ...kinds.map((kind) => ["kind", kind]),
        ...people.map((code) => ["person", code]),
      ])
      if (from) query.set("from", from)
      if (to) query.set("to", to)
      if (pageParam) query.set("before", String(pageParam))
      return request<ActivityPage>(`/activity?${query}`)
    },
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.before,
    // A log should show what just happened.
    staleTime: 0,
  })

type UserChange =
  | { type: "giveLogin" }
  | { type: "changeEmail"; email: string }
  | { type: "change"; disabled?: boolean; roles?: Role[] }

export function useChangeUser(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (change: UserChange) => {
      if (change.type === "giveLogin") {
        await request(`/users/${id}`, "POST")
      } else if (change.type === "changeEmail") {
        await request(`/users/${id}/email`, "PUT", { email: change.email })
      } else {
        const { disabled, roles } = change
        await request(`/users/${id}`, "PATCH", { disabled, roles })
      }
    },
    // A changed email also shows on the record.
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

export const customFieldsQuery = queryOptions({
  queryKey: ["custom-fields"],
  queryFn: () => request<CustomField[]>("/custom-fields"),
})

/** Without an ID, it adds a new field. */
export function useSaveCustomField(id: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (field: Partial<CustomField>) =>
      id
        ? request<void>(`/custom-fields/${id}`, "PATCH", field)
        : request<void>("/custom-fields", "POST", field),
    // The field also shows on every record.
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

/** Without a year, the balances are this year's. */
export const employeeLeaveQuery = (code: string, year?: number) =>
  queryOptions({
    queryKey: ["leave", code, ...(year ? [year] : [])],
    queryFn: () =>
      request<EmployeeLeave>(
        `/employees/${encodeURIComponent(code)}/leave${year ? `?year=${year}` : ""}`
      ),
  })

export function useCorrectLeave(code: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (balance: { typeId: string; left: number; note: string }) =>
      request<void>(
        `/employees/${encodeURIComponent(code)}/leave`,
        "POST",
        balance
      ),
    // The page with everyone's balances shows it too.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["leave"] }),
  })
}

export const leaveMonthQuery = (month: string) =>
  queryOptions({
    queryKey: ["leave", "month", month],
    queryFn: () => request<LeaveMonth>(`/leave-calendar?month=${month}`),
  })

export const holidaysQuery = queryOptions({
  queryKey: ["leave", "holidays"],
  queryFn: () => request<Holiday[]>("/holidays"),
})

export const getBalanceSheet = () =>
  request<LeaveBalanceSheet>("/leave-balances")

export const balanceSheetQuery = queryOptions({
  queryKey: ["leave", "balances"],
  queryFn: getBalanceSheet,
  // Almost any change to leave or a record can change a balance.
  staleTime: 0,
})

/** Checks the balances from a file, and with "save" also saves them. */
export const importBalances = (list: { people: unknown[]; save: boolean }) =>
  request<LeaveImportResult>("/leave-balances", "POST", list)

export const leaveSettingsQuery = queryOptions({
  queryKey: ["leave-settings"],
  queryFn: () => request<LeaveSettings>("/leave-settings"),
})

type LeaveSettingsChange =
  | { type: "addType"; values: Omit<LeaveType, "id" | "active"> }
  | { type: "changeType"; id: string; values: Omit<LeaveType, "id" | "grant"> }
  | {
      type: "addHoliday"
      values: { name: string; startsOn: string; endsOn: string }
    }
  | { type: "removeHoliday"; date: string }
  | {
      type: "changeWeek"
      values: Pick<LeaveSettings, "weekend" | "startsOn">
    }

export function useChangeLeaveSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: LeaveSettingsChange) => {
      switch (change.type) {
        case "addType":
          return request<void>("/leave-types", "POST", change.values)
        case "changeType":
          return request<void>(
            `/leave-types/${change.id}`,
            "PATCH",
            change.values
          )
        case "addHoliday":
          return request<void>("/holidays", "POST", change.values)
        case "removeHoliday":
          return request<void>(`/holidays/${change.date}`, "DELETE")
        case "changeWeek":
          return request<void>("/working-week", "PATCH", change.values)
      }
    },
    // Balances depend on these settings.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: leaveSettingsQuery.queryKey,
        }),
        queryClient.invalidateQueries({ queryKey: ["leave"] }),
      ]),
  })
}

export const usualTasksQuery = queryOptions({
  queryKey: ["usual-tasks"],
  queryFn: () => request<UsualTask[]>("/usual-tasks"),
})

/** Without an ID, it adds a new task. */
export function useSaveUsualTask(id: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (task: Partial<UsualTaskValues>) =>
      id
        ? request<void>(`/usual-tasks/${id}`, "PATCH", task)
        : request<void>("/usual-tasks", "POST", task),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: usualTasksQuery.queryKey }),
  })
}

export const checklistsQuery = queryOptions({
  queryKey: ["checklists"],
  queryFn: () => request<Checklists>("/checklists"),
})

export const checklistQuery = (id: string) =>
  queryOptions({
    queryKey: ["checklists", id],
    queryFn: () => request<Checklist>(`/checklists/${encodeURIComponent(id)}`),
  })

/** The tasks that wait for the person who is signed in. */
export const waitingChecklistTasksQuery = queryOptions({
  queryKey: ["checklist-tasks"],
  queryFn: () => request<WaitingTask[]>("/checklist-tasks"),
})

export const checklistTaskQuery = (id: string) =>
  queryOptions({
    queryKey: ["checklist-tasks", id],
    queryFn: () =>
      request<TaskDetails>(`/checklist-tasks/${encodeURIComponent(id)}`),
  })

function useChecklistMutation<T, R>(save: (change: T) => Promise<R>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: save,
    // Also after a refusal, which often means someone else was first.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: checklistsQuery.queryKey }),
        queryClient.invalidateQueries({
          queryKey: waitingChecklistTasksQuery.queryKey,
        }),
      ]),
  })
}

type NewChecklist = { person: string; kind: ChecklistKind; date: string }

export const useStartChecklist = () =>
  useChecklistMutation((checklist: NewChecklist) =>
    request<{ id: string }>("/checklists", "POST", checklist)
  )

type ChecklistChange =
  | { type: "move"; date: string }
  | { type: "cancel" }
  | { type: "addTask"; values: TaskValues }

export const useChangeChecklist = (id: string) =>
  useChecklistMutation((change: ChecklistChange) => {
    switch (change.type) {
      case "move":
        return request<void>(`/checklists/${id}`, "PATCH", {
          date: change.date,
        })
      case "cancel":
        return request<void>(`/checklists/${id}/cancel`, "POST")
      case "addTask":
        return request<void>(`/checklists/${id}/tasks`, "POST", change.values)
    }
  })

type TaskChange =
  | { type: "done" | "reopen" | "remove" }
  | { type: "change"; values: TaskValues }

export const useChangeChecklistTask = (id: string) =>
  useChecklistMutation((change: TaskChange) =>
    change.type === "change"
      ? request<void>(`/checklist-tasks/${id}`, "PATCH", change.values)
      : request<void>(`/checklist-tasks/${id}/${change.type}`, "POST")
  )

export function useRemoveChecklistTask(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => request<void>(`/checklist-tasks/${id}`, "DELETE"),
    // The removed task itself isn't asked for again.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: checklistsQuery.queryKey }),
        queryClient.invalidateQueries({
          queryKey: waitingChecklistTasksQuery.queryKey,
          exact: true,
        }),
      ]),
  })
}

export const equipmentListQuery = queryOptions({
  queryKey: ["equipment"],
  queryFn: () => request<EquipmentSummary[]>("/equipment"),
})

export const equipmentQuery = (id: string) =>
  queryOptions({
    queryKey: ["equipment", id],
    queryFn: () =>
      request<EquipmentDetails>(`/equipment/${encodeURIComponent(id)}`),
  })

/** Without an ID, it adds new equipment. */
export function useSaveEquipment(id: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (values: EquipmentValues) => {
      if (!id) return request<{ id: string }>("/equipment", "POST", values)
      await request<void>(`/equipment/${id}`, "PATCH", values)
      return { id }
    },
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

/** Without a repair's ID, it adds a new one. */
export function useSaveRepair(id: string, repairId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (values: RepairValues) =>
      repairId
        ? request<void>(`/equipment/${id}/repairs/${repairId}`, "PUT", values)
        : request<void>(`/equipment/${id}/repairs`, "POST", values),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: equipmentListQuery.queryKey }),
  })
}

type EquipmentMove =
  | { type: "give"; values: { person: string; date: string } }
  | { type: "return"; values: { date: string; note: string | null } }

export function useMoveEquipment(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ type, values }: EquipmentMove) =>
      request<void>(`/equipment/${id}/${type}`, "POST", values),
    // It also shows on records and checklists.
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

export const noticesQuery = queryOptions({
  queryKey: ["notices"],
  queryFn: () => request<NoticeSummary[]>("/notices"),
})

export const noticeQuery = (id: string) =>
  queryOptions({
    queryKey: ["notices", id],
    queryFn: () => request<NoticeDetails>(`/notices/${encodeURIComponent(id)}`),
  })

/** Without an ID, it adds a new notice. */
export function useSaveNotice(id: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (values: Partial<NoticeValues>) =>
      id
        ? request<void>(`/notices/${id}`, "PATCH", values)
        : request<void>("/notices", "POST", values),
    onSuccess: () => refreshNotices(queryClient),
  })
}

const refreshNotices = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: noticesQuery.queryKey }),
    queryClient.invalidateQueries({ queryKey: homeQuery.queryKey }),
  ])

export function useRemoveNotice(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => request<void>(`/notices/${id}`, "DELETE"),
    // The removed notice itself isn't asked for again.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: noticesQuery.queryKey,
          exact: true,
        }),
        queryClient.invalidateQueries({ queryKey: homeQuery.queryKey }),
      ]),
  })
}

/** Changes what is loaded already, because nothing else is different. */
export function useReadNotice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request<void>(`/notices/${id}/read`, "POST"),
    onSuccess: async (_, id) => {
      // An answer from before it was read must not arrive after this.
      await Promise.allSettled(
        [homeQuery, noticesQuery].map(
          ({ queryKey }) =>
            queryClient.getQueryCache().find({ queryKey, exact: true })?.promise
        )
      )
      const read = <T extends NoticeSummary>(notice: T): T =>
        notice.id === id ? { ...notice, isNew: false } : notice
      queryClient.setQueryData(
        noticeQuery(id).queryKey,
        (notice) => notice && read(notice)
      )
      queryClient.setQueryData(noticesQuery.queryKey, (notices) =>
        notices?.map(read)
      )
      queryClient.setQueryData(
        homeQuery.queryKey,
        (home) => home && { ...home, notices: home.notices.map(read) }
      )
    },
  })
}

export const letterTemplatesQuery = queryOptions({
  queryKey: ["letter-templates"],
  queryFn: () => request<LetterTemplate[]>("/letter-templates"),
})

/** Without an ID, it adds a new template. */
export function useSaveLetterTemplate(id: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (template: Partial<LetterTemplate>) =>
      id
        ? request<void>(`/letter-templates/${id}`, "PATCH", template)
        : request<void>("/letter-templates", "POST", template),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: letterTemplatesQuery.queryKey,
      }),
  })
}

export const letterQuery = (id: string) =>
  queryOptions({
    queryKey: ["letters", id],
    queryFn: () => request<LetterDetails>(`/letters/${encodeURIComponent(id)}`),
  })

const lettersPath = (code: string) =>
  `/employees/${encodeURIComponent(code)}/letters`

/** Fills in a template for one person. Nothing is saved yet. */
export const useDraftLetter = (code: string) =>
  useMutation({
    mutationFn: (templateId: string) =>
      request<LetterText>(`${lettersPath(code)}/draft`, "POST", { templateId }),
  })

export function useSaveLetter(code: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (letter: LetterText) =>
      request<{ id: string }>(lettersPath(code), "POST", letter),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: employeeQuery(code).queryKey }),
  })
}

export function useRemoveLetter(id: string, code: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => request<void>(`/letters/${id}`, "DELETE"),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: employeeQuery(code).queryKey }),
  })
}

/** Only for a record that was added by mistake. */
export function useDeleteRecord(code: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => request<void>(recordPath(code), "DELETE"),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: employeeQuery(code).queryKey })
      return queryClient.invalidateQueries({ refetchType: "none" })
    },
  })
}

export const attendanceMonthQuery = (code: string, month: string) =>
  queryOptions({
    queryKey: ["attendance", code, month],
    queryFn: () =>
      request<AttendanceMonth>(
        `/employees/${encodeURIComponent(code)}/attendance?month=${month}`
      ),
  })

export const attendanceTeamQuery = (date: string) =>
  queryOptions({
    queryKey: ["attendance", "team", date],
    queryFn: () => request<AttendanceTeam>(`/attendance?date=${date}`),
  })

/** The same correction for many people at once. */
export function useCorrectTeam() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: { codes: string[]; correction: NewCorrection }) =>
      request<void>("/attendance/corrections", "POST", change),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

/** Everyone's month. It comes in parts, which are fetched one by one. */
export const attendanceReportQuery = (month: string) =>
  queryOptions({
    queryKey: ["attendance", "report", month],
    queryFn: async () => {
      const people: AttendanceReportPart["people"] = []
      let after: number | null = null
      do {
        const part: AttendanceReportPart = await request(
          "/attendance/report",
          "POST",
          { month, after }
        )
        people.push(...part.people)
        after = part.next
      } while (after !== null)
      return people
    },
  })

export const attendanceSettingsQuery = queryOptions({
  queryKey: ["attendance-settings"],
  queryFn: () => request<AttendanceSettings>("/attendance-settings"),
})

type AttendanceSettingsChange =
  | {
      type: "addShift"
      values: Omit<ShiftTimes, "effectiveFrom"> & { name: string }
    }
  | { type: "changeShift"; id: string; values: Pick<Shift, "name" | "active"> }
  | { type: "setTimes"; id: string; values: ShiftTimes }
  | { type: "cancelTimes"; id: string; effectiveFrom: string }
  | {
      type: "changeOffice"
      values: Pick<AttendanceSettings, "usualShiftId" | "startsOn">
    }

export function useChangeAttendanceSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (change: AttendanceSettingsChange) => {
      switch (change.type) {
        case "addShift":
          await request("/shifts", "POST", change.values)
          break
        case "changeShift":
          await request(`/shifts/${change.id}`, "PATCH", change.values)
          break
        case "setTimes":
          await request(`/shifts/${change.id}/times`, "PUT", change.values)
          break
        case "cancelTimes":
          await request(
            `/shifts/${change.id}/times/${change.effectiveFrom}`,
            "DELETE"
          )
          break
        case "changeOffice":
          await request("/attendance-settings", "PATCH", change.values)
      }
    },
    // Records show the shifts too.
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

export const unknownNumbersQuery = queryOptions({
  queryKey: ["punches", "unknown"],
  queryFn: () => request<UnknownNumbers>("/punches/unknown"),
})

export const deviceQuery = queryOptions({
  queryKey: ["attendance-device"],
  queryFn: () => request<DeviceConnection>("/attendance-device"),
})

export function useReplaceDeviceAddress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (oldKey: string | null) =>
      request<void>("/attendance-device/address", "POST", { oldKey }),
    onSuccess: () => queryClient.invalidateQueries(deviceQuery),
  })
}

/** Sends a long list in parts, one after the other. Answers how many are new. */
export async function importPunches(
  punches: Punch[],
  onProgress: (sent: number) => void
): Promise<number> {
  let added = 0
  for (let start = 0; start < punches.length; start += mostPunches) {
    const part = punches.slice(start, start + mostPunches)
    const answer = await request<PunchesAdded>("/punches", "POST", {
      punches: part,
    })
    added += answer.added
    onProgress(start + part.length)
  }
  return added
}

export function useMatchNumber() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (match: { code: string; deviceNumber: string }) =>
      request<void>(
        `/employees/${encodeURIComponent(match.code)}/attendance-setup`,
        "PUT",
        { deviceNumber: match.deviceNumber }
      ),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

export const listsQuery = queryOptions({
  queryKey: ["lists"],
  queryFn: () => request<Lists>("/lists"),
})

type ListChange =
  | { type: "add"; name: string }
  | { type: "change"; id: string; name?: string; active?: boolean }

export function useChangeList(list: ListName) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (change: ListChange) => {
      if (change.type === "add") {
        await request(`/lists/${list}`, "POST", { name: change.name })
      } else {
        const { id, name, active } = change
        await request(`/lists/${list}/${id}`, "PATCH", { name, active })
      }
    },
    // A new name also shows on every record that uses it.
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

/** The number stays only in the component that asked, never in the cache. */
export function useRevealOfficialId(code: string) {
  return useMutation({
    gcTime: 0,
    mutationFn: (field: OfficialIdField) =>
      request<{ value: string }>(
        `/employees/${encodeURIComponent(code)}/officialIds/${field}/reveal`,
        "POST"
      ),
  })
}

type AttendanceSetupChange = {
  deviceNumber: string | null
  keepPunches?: boolean
  shift?: { id: string; effectiveFrom: string }
  deviceUse?: { usesDevice: boolean; effectiveFrom: string }
}

type RecordChange =
  | { type: "part"; part: EditablePart; changes: Record<string, unknown> }
  | { type: "officialIds"; changes: OfficialIdChanges }
  | { type: "photo"; photo: Blob | null }
  | { type: "emergencyContacts"; contacts: EmergencyContact[] }
  | { type: "customFields"; answers: Record<string, unknown> }
  | { type: "background"; background: Background }
  | { type: "consent"; consent: NewConsent }
  | { type: "withdrawConsent"; id: string; withdrawnOn: string }
  | { type: "attendance"; setup: AttendanceSetupChange }
  | { type: "note"; note: string }
  | { type: "job"; change: JobChange }
  | { type: "status"; change: StatusChange }
  | { type: "cancel"; kind: "job" | "status"; effectiveFrom: string }

/** Every way to change a record. Answers with its code, which HR can change. */
export function useChangeRecord(code: string) {
  const queryClient = useQueryClient()
  const path = `/employees/${encodeURIComponent(code)}`

  return useMutation({
    mutationFn: async (change: RecordChange): Promise<{ code: string }> => {
      switch (change.type) {
        case "part":
          return request(`${path}/${change.part}`, "PATCH", change.changes)
        case "officialIds":
          await request(`${path}/officialIds`, "PATCH", change.changes)
          break
        case "photo":
          await sendPhoto(`${path}/photo`, change.photo)
          break
        case "emergencyContacts":
          await request(`${path}/emergency-contacts`, "PUT", change.contacts)
          break
        case "customFields":
          await request(`${path}/customFields`, "PATCH", change.answers)
          break
        case "background":
          await request(`${path}/background`, "PUT", change.background)
          break
        case "consent":
          await request(`${path}/consents`, "POST", change.consent)
          break
        case "withdrawConsent":
          await request(`${path}/consents/${change.id}/withdraw`, "POST", {
            withdrawnOn: change.withdrawnOn,
          })
          break
        case "attendance":
          await request(`${path}/attendance-setup`, "PUT", change.setup)
          break
        case "note":
          await request(`${path}/notes`, "POST", { note: change.note })
          break
        case "job":
          await request(`${path}/job`, "POST", change.change)
          break
        case "status":
          await request(`${path}/status`, "POST", change.change)
          break
        case "cancel":
          await request(
            `${path}/${change.kind}/${change.effectiveFrom}`,
            "DELETE"
          )
      }
      return { code }
    },
    // A name or manager also shows on other records, so all of them reload.
    // After a new number, there is nothing left to load under the old code.
    onSuccess: (saved) =>
      queryClient.invalidateQueries({
        predicate: ({ queryKey: [kind, id] }) =>
          saved.code === code || kind !== "employee" || id !== code,
      }),
  })
}

/** The words to show under a field, if the server refused that field. */
export function fieldProblem(
  error: Error | null,
  field: string,
  words: string
): string | null {
  return error instanceof Refused && error.fields.includes(field) ? words : null
}
