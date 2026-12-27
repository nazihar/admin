import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import { request } from "@/lib/api"
import { tasksKey } from "@/lib/task-api"
import type {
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
  { type: "edit"; changes: ProjectChanges } | { type: "close" | "reopen" }

export function useChangeProject(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: ProjectChange) =>
      change.type === "edit"
        ? request<void>(pathOf(id), "PATCH", change.changes)
        : request<void>(`${pathOf(id)}/${change.type}`, "POST"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [tasksKey] }),
  })
}
