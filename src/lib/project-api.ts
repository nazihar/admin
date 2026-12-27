import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import { request } from "@/lib/api"
import { tasksKey } from "@/lib/task-api"
import type {
  ExpectedPerson,
  NewProject,
  ProjectChanges,
  ProjectDetails,
  ProjectSummary,
} from "../../shared/projects"

// Kept with the tasks, because a change to one often shows in the other.

export const projectsQuery = queryOptions({
  queryKey: [tasksKey, "projects"],
  queryFn: () => request<ProjectSummary[]>("/projects"),
})

/** For HR: who joins or leaves soon, without a project for it. */
export const expectedPeopleQuery = queryOptions({
  queryKey: [tasksKey, "expected"],
  queryFn: () => request<ExpectedPerson[]>("/projects/expected"),
})

const pathOf = (id: string) => `/projects/${encodeURIComponent(id)}`

export const projectQuery = (id: string) =>
  queryOptions({
    queryKey: [tasksKey, "project", id],
    queryFn: () => request<ProjectDetails>(pathOf(id)),
  })

export function useAddProject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (project: NewProject) =>
      request<{ id: string }>("/projects", "POST", project),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [tasksKey] }),
  })
}

export type ProjectChange =
  | { type: "edit"; changes: ProjectChanges }
  | { type: "move"; date: string }
  | { type: "close" | "reopen" }

export function useChangeProject(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ type, ...change }: ProjectChange) =>
      "changes" in change
        ? request<void>(pathOf(id), "PATCH", change.changes)
        : request<void>(
            `${pathOf(id)}/${type}`,
            "POST",
            "date" in change ? change : undefined
          ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [tasksKey] }),
  })
}
