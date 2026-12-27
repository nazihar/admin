import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import { request } from "@/lib/api"
import { tasksKey } from "@/lib/task-api"
import type {
  NewTemplate,
  ProjectStart,
  TemplateChanges,
  TemplateDetails,
  Templates,
  TemplateTaskValues,
} from "../../shared/templates"

// Kept with the tasks, because a project can start from a template.

export const templatesQuery = queryOptions({
  queryKey: [tasksKey, "templates"],
  queryFn: () => request<Templates>("/templates"),
})

const pathOf = (id: string) => `/templates/${encodeURIComponent(id)}`

export const templateQuery = (id: string) =>
  queryOptions({
    queryKey: [tasksKey, "template", id],
    queryFn: () => request<TemplateDetails>(pathOf(id)),
  })

export function useAddTemplate() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (template: NewTemplate) =>
      request<{ id: string }>("/templates", "POST", template),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: templatesQuery.queryKey }),
  })
}

type TemplateChange =
  | { type: "edit"; changes: TemplateChanges }
  | { type: "addTask"; values: TemplateTaskValues }
  | { type: "changeTask"; taskId: string; values: TemplateTaskValues }
  | { type: "removeTask"; taskId: string }

export function useChangeTemplate(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: TemplateChange) => {
      switch (change.type) {
        case "edit":
          return request<void>(pathOf(id), "PATCH", change.changes)
        case "addTask":
          return request<void>(`${pathOf(id)}/tasks`, "POST", change.values)
        case "changeTask":
          return request<void>(
            `${pathOf(id)}/tasks/${change.taskId}`,
            "PUT",
            change.values
          )
        case "removeTask":
          return request<void>(`${pathOf(id)}/tasks/${change.taskId}`, "DELETE")
      }
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: templatesQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: templateQuery(id).queryKey }),
      ]),
  })
}

export function useRemoveTemplate(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => request<void>(pathOf(id), "DELETE"),
    // The removed one itself isn't asked for again.
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: templatesQuery.queryKey }),
  })
}

export function useStartProject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      templateId,
      ...start
    }: ProjectStart & { templateId: string }) =>
      request<{ id: string }>(`${pathOf(templateId)}/start`, "POST", start),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [tasksKey] }),
  })
}
