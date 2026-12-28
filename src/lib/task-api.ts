import {
  queryOptions,
  useMutation,
  useMutationState,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"

import { ownName, request, withOlder } from "@/lib/api"
import type {
  NewTask,
  TaskChanges,
  TaskDay,
  TaskDetails,
  TaskEmails,
  OwnTasks,
  TaskEvent,
  TaskStatus,
  TaskSummary,
  TaskTeam,
  TeamTasks,
} from "../../shared/tasks"

// Everything about tasks is kept under one name, so a change reloads all of it.
export const tasksKey = "tasks"

export const myTasksQuery = (isAll: boolean) =>
  queryOptions({
    queryKey: [tasksKey, "lists", isAll],
    queryFn: () => request<OwnTasks>(withOlder("/tasks", isAll)),
  })

/** For the bell and the home page: news, what is due, and what to check. */
export const waitingTasksQuery = queryOptions({
  queryKey: [tasksKey, "waiting"],
  queryFn: () => request<TaskSummary[]>("/tasks/waiting"),
})

export const teamTasksQuery = (isAll: boolean) =>
  queryOptions({
    queryKey: [tasksKey, "team", isAll],
    queryFn: () => request<TeamTasks>(withOlder("/tasks/team", isAll)),
  })

export const taskQuery = (id: string) =>
  queryOptions({
    queryKey: [tasksKey, "one", id],
    queryFn: () => request<TaskDetails>(`/tasks/${encodeURIComponent(id)}`),
  })

/** Whether a day suits someone. Without a person, only the day itself. */
export const taskDayQuery = (person: string, date: string) =>
  queryOptions({
    queryKey: ["task-day", person, date],
    queryFn: () =>
      request<TaskDay>(`/tasks/day?${new URLSearchParams({ person, date })}`),
  })

export const taskEmailsQuery = queryOptions({
  queryKey: ["task-emails"],
  queryFn: () => request<TaskEmails>("/tasks/emails"),
})

export function useChangeTaskEmails() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (wanted: TaskEmails) =>
      request<void>("/tasks/emails", "PUT", wanted),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: taskEmailsQuery.queryKey }),
  })
}

const reload = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: [tasksKey] })

export function useAddTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (task: NewTask) =>
      request<{ id: string }>("/tasks", "POST", task),
    onSuccess: () => reload(queryClient),
  })
}

export type TaskChange =
  | { type: "edit"; changes: TaskChanges }
  | { type: "seen"; event: number }
  | { type: "status"; status: TaskStatus; message: string | null }
  | { type: "assign"; person: string | null; team: TaskTeam | null }
  | { type: "take" | "unfollow" }
  | { type: "hand-back"; message: string }
  | { type: "comments"; message: string; mentions: string[] }
  | { type: "addStep"; title: string }
  | { type: "tickStep"; step: number; isDone: boolean }
  | { type: "removeStep"; step: number }

function send(id: string, change: TaskChange): Promise<void> {
  const path = `/tasks/${encodeURIComponent(id)}`
  switch (change.type) {
    case "edit":
      return request(path, "PATCH", change.changes)
    case "take":
    case "unfollow":
      return request(`${path}/${change.type}`, "POST")
    case "addStep":
      return request(`${path}/steps`, "POST", { title: change.title })
    case "tickStep":
      return request(`${path}/steps/${change.step}`, "PATCH", {
        isDone: change.isDone,
      })
    case "removeStep":
      return request(`${path}/steps/${change.step}`, "DELETE")
    default: {
      const { type, ...values } = change
      return request(`${path}/${type}`, "POST", values)
    }
  }
}

export function useChangeTask(id: string) {
  const queryClient = useQueryClient()
  const { queryKey } = taskQuery(id)
  const mutationKey = [...queryKey, "change"]
  return useMutation({
    mutationKey,
    mutationFn: (change: TaskChange) => send(id, change),
    // A comment shows at once.
    onMutate: async (change) => {
      if (change.type !== "comments") return
      // An answer from before the comment would hide it again.
      await queryClient.cancelQueries({ queryKey })
      const at = new Date()
      const event: TaskEvent = {
        id: -at.getTime(),
        kind: "comment",
        at: at.toISOString(),
        by: ownName(queryClient),
        message: change.message.trim(),
        changed: [],
        assignee: null,
        team: null,
      }
      queryClient.setQueryData(
        queryKey,
        (task) => task && { ...task, events: [...task.events, event] }
      )
    },
    // Also after a refusal, which often means someone else was first.
    onSettled: (_, error, { type }) => {
      const mayBeGone = type === "unfollow" || type === "hand-back"
      if (error || !mayBeGone) {
        // The last change loads it for all of them.
        if (queryClient.isMutating({ mutationKey }) > 1) return
        return reload(queryClient)
      }
      // They may not see this task anymore, so it isn't asked for again until
      // they open it.
      return Promise.all([
        queryClient.invalidateQueries({
          queryKey: taskQuery(id).queryKey,
          refetchType: "none",
        }),
        queryClient.invalidateQueries({
          queryKey: [tasksKey],
          predicate: ({ queryKey }) => queryKey[1] !== "one",
        }),
      ])
    },
  })
}

type TaskMove = { id: string; status: TaskStatus }
const moveKey = [tasksKey, "move"]

/** Moves any task of a board. */
export function useMoveTask(onError: (error: Error) => void) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: moveKey,
    mutationFn: ({ id, status }: TaskMove) =>
      send(id, { type: "status", status, message: null }),
    onError,
    onSettled: () => reload(queryClient),
  })
}

/** The moves that the server hasn't answered yet, with the last one at the end. */
export const useOpenMoves = () =>
  useMutationState({
    filters: { mutationKey: moveKey, status: "pending" },
    select: ({ state }) => state.variables as TaskMove,
  })
