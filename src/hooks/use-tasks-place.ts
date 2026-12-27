import { useLocation } from "react-router"

/**
 * A task opens over the list it was chosen from: a person's own tasks, with
 * the tab that is open, or those of their team.
 */
export function useTasksPlace() {
  const { pathname, search } = useLocation()
  const isTeam = pathname.startsWith("/tasks/team")
  const base = isTeam ? "/tasks/team" : "/tasks"
  const list = new URLSearchParams(search).get("list")
  const tab = !isTeam && list ? `?list=${list}` : ""
  return {
    isTeam,
    /** The list itself. */
    list: base + tab,
    /** The address of a task, or of a form about it. */
    pathOf: (id: string, form?: "edit" | "assign") =>
      `${base}/${id}${form ? `/${form}` : ""}${tab}`,
  }
}
