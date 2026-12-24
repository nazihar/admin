import {
  QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"

import type {
  EmployeeRecord,
  EmployeeSummary,
  Me,
  NewEmployee,
  NewEmployeeOptions,
} from "../../shared/employees"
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

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    `/api${path}`,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
  )
  if (response.ok) return (await response.json()) as T
  if (response.status >= 500) throw new Error("The server had a problem")
  throw new Refused((await response.json()) as RefusalBody)
}

export function createQueryClient() {
  return new QueryClient({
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
}

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: () => request<Me>("/me"),
  staleTime: 5 * 60_000,
})

/** Only for choosing what to show. The server decides what is allowed. */
export function useIsHr() {
  return useQuery(meQuery).data?.roles.includes("hr") ?? false
}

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
      request<{ code: string }>("/employees", employee),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: employeesQuery.queryKey }),
  })
}
