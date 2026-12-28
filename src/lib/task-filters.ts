import {
  choices,
  emptyOf,
  hasFilters,
  startOf,
  text,
  type FiltersOf,
} from "@/lib/address-filters"
import { openStatuses, taskDues } from "@/lib/task-words"
import { isClosed, taskPriorities, taskStatuses } from "../../shared/tasks"

/** At first only what is still open. Reset also shows what is finished. */
export const taskRules = {
  search: text("search"),
  statuses: choices("status", { known: taskStatuses, start: openStatuses }),
  dues: choices("due", { known: taskDues }),
  priorities: choices("priority", { known: taskPriorities }),
  people: choices("people"),
}
type Filters = FiltersOf<typeof taskRules>

export const showsFinished = ({ statuses }: Filters) =>
  statuses.length === 0 ||
  taskStatuses.some((one) => isClosed(one) && statuses.includes(one))

/** Whether someone looks for something among finished tasks too. */
export const looksBack = (filters: Filters) =>
  showsFinished(filters) && hasFilters(taskRules, { ...filters, statuses: [] })

export const openTasks = startOf(taskRules)
export const allTasks = emptyOf(taskRules)
