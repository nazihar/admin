import { openStatuses, taskDues, type TaskFilters } from "@/lib/task-words"
import { taskPriorities, taskStatuses } from "../../shared/tasks"

/** At first only what is still open. Reset also shows what is finished. */
export const openTasks: TaskFilters = {
  search: "",
  statuses: openStatuses,
  dues: [],
  priorities: [],
  people: [],
}
export const allTasks: TaskFilters = { ...openTasks, statuses: [] }

const readList = (
  address: URLSearchParams,
  name: string,
  known: readonly string[]
) =>
  (address.get(name)?.split(",") ?? []).filter((value) => known.includes(value))
const writeList = (values: string[]) => values.join(",") || null

/** The filters in an address, without what isn't a filter. */
export const readFilters = (address: URLSearchParams): TaskFilters => ({
  search: address.get("search") ?? "",
  statuses: address.has("status")
    ? readList(address, "status", taskStatuses)
    : openStatuses,
  dues: readList(address, "due", taskDues),
  priorities: readList(address, "priority", taskPriorities),
  people: address.get("people")?.split(",") ?? [],
})

export const writeFilters = (filters: TaskFilters) => {
  const { search, statuses, dues, priorities, people } = filters
  return {
    search: search || null,
    status:
      statuses.toSorted().join() === openStatuses.toSorted().join()
        ? null
        : (writeList(statuses) ?? "all"),
    due: writeList(dues),
    priority: writeList(priorities),
    people: writeList(people),
  }
}
