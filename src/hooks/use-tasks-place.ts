import { useLocation, useParams } from "react-router"

/** What stays in the address behind a task: the open tab, view and filters. */
const kept = [
  "list",
  "view",
  "search",
  "status",
  "due",
  "priority",
  "people",
  "day",
  "column",
]

/**
 * A task's page knows the list it was opened from: a person's own tasks, those
 * of their team, or a project.
 */
export function useTasksPlace() {
  const { pathname, search } = useLocation()
  const { projectId } = useParams()
  const isTeam = pathname.startsWith("/tasks/team")
  const base = projectId
    ? `/projects/${projectId}`
    : isTeam
      ? "/tasks/team"
      : "/tasks"
  const tasks = projectId ? `${base}/tasks` : base
  const now = new URLSearchParams(search)
  const withKept = (path: string, changes: Record<string, string | null>) => {
    const next = new URLSearchParams()
    for (const [name, value] of Object.entries({
      ...Object.fromEntries(kept.map((name) => [name, now.get(name)])),
      ...changes,
    })) {
      if (value) next.set(name, value)
    }
    return next.size > 0 ? `${path}?${next}` : path
  }

  return {
    isTeam,
    /** Left out outside a project. */
    projectId,
    /** The page itself. */
    list: withKept(base, {}),
    /** One of the tabs of a person's own tasks. */
    ownList: (list: "given" | null) =>
      base === "/tasks"
        ? withKept(base, { list })
        : `/tasks${list ? `?list=${list}` : ""}`,
    /** The form for a new task, for someone if they are given. */
    newTask: (person?: string) =>
      withKept(`${tasks}/new`, { person: person ?? null }),
    /** The address of a task, or of a form about it. */
    pathOf: (id: string, form?: "edit" | "assign") =>
      withKept(`${tasks}/${id}${form ? `/${form}` : ""}`, {}),
  }
}
