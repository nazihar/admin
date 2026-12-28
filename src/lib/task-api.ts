import {
  queryOptions,
  useMutation,
  useMutationState,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"

import { ownName, reloadAfter, request, withOlder } from "@/lib/api"
import { putBack, showAtOnce, type Undo } from "@/lib/at-once"
import {
  changeLists,
  moved,
  movedBack,
  movedDetails,
  movesAtOnce,
  newComment,
  stepBack,
  stillWaits,
  withStep,
  type LoadedTasks,
  type StepChange,
} from "@/lib/task-at-once"
import type {
  NewTask,
  TaskChanges,
  TaskDay,
  TaskDetails,
  TaskEmails,
  OwnTasks,
  TaskStatus,
  TaskSummary,
  TaskTeam,
  TeamTasks,
} from "../../shared/tasks"
import { isClosed } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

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
  | StepChange

/** Only a new step has an answer: its number. */
function send(
  id: string,
  change: TaskChange
): Promise<{ id: number } | undefined> {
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

const changeKey = (id: string) => [...taskQuery(id).queryKey, "change"]

/** The lists of tasks that are loaded, each under its own name. */
const listQueries = ["lists", "team", "waiting", "project"]

/** Changes a task in every list that is loaded, and answers how to undo it. */
async function showInLists(
  queryClient: QueryClient,
  id: string,
  change: (task: TaskSummary) => TaskSummary,
  /** Whether it stays under the bell and on the home page after that. */
  stays: (task: TaskSummary) => boolean
): Promise<Undo> {
  const lists = queryClient.getQueryCache().findAll({
    queryKey: [tasksKey],
    predicate: ({ queryKey }) => listQueries.includes(String(queryKey[1])),
  })
  const undo = await Promise.all(
    lists.map(({ queryKey }) =>
      showAtOnce<LoadedTasks>(
        queryClient,
        queryKey,
        (loaded) =>
          changeLists(loaded, (tasks) => {
            const changed = tasks.map((task) =>
              task.id === id ? change(task) : task
            )
            return queryKey[1] === "waiting"
              ? changed.filter((task) => task.id !== id || stays(task))
              : changed
          }),
        (now, before) =>
          changeLists(now, (tasks, old) => putBack(tasks, old, id), before)
      )
    )
  )
  return () => undo.forEach((one) => one())
}

/** Shows a small change at once. The others wait for the server. */
async function showChange(
  queryClient: QueryClient,
  id: string,
  change: TaskChange,
  /** For a comment or a step that has no number yet. */
  newId: number
): Promise<Undo | undefined> {
  const { queryKey } = taskQuery(id)
  const show = (
    next: (task: TaskDetails) => TaskDetails,
    undo: (now: TaskDetails, before: TaskDetails) => TaskDetails
  ) => showAtOnce(queryClient, queryKey, next, undo)

  switch (change.type) {
    case "comments": {
      const event = newComment(newId, ownName(queryClient), change.message)
      return show(
        (task) => ({ ...task, events: [...task.events, event] }),
        (now, { events }) => ({
          ...now,
          events: putBack(now.events, events, newId),
        })
      )
    }
    case "addStep":
    case "tickStep":
    case "removeStep": {
      const step = change.type === "addStep" ? newId : change.step
      return show(
        (task) => withStep(task, change, newId),
        (now, before) => stepBack(now, before, step)
      )
    }
    case "seen":
      // The open task keeps its news, because that is what asks for this.
      return showInLists(
        queryClient,
        id,
        (task) => ({ ...task, news: null }),
        (task) => stillWaits(task, officeToday())
      )
    case "status": {
      const { status } = change
      const undo = await Promise.all([
        show(
          (task) =>
            movesAtOnce(task, status) ? movedDetails(task, status) : task,
          movedBack
        ),
        showInLists(
          queryClient,
          id,
          (task) => (movesAtOnce(task, status) ? moved(task, status) : task),
          (task) => !isClosed(task.status)
        ),
      ])
      return () => undo.forEach((one) => one())
    }
  }
}

export function useChangeTask(id: string) {
  const queryClient = useQueryClient()
  const { queryKey } = taskQuery(id)
  const mutationKey = changeKey(id)
  return useMutation({
    mutationKey,
    // One after the other, so the last change is also the last one saved.
    scope: { id: mutationKey.join() },
    mutationFn: (change: TaskChange) => send(id, change),
    onMutate: async (change) => {
      const newId = -Date.now()
      return { newId, undo: await showChange(queryClient, id, change, newId) }
    },
    onSuccess: (saved, { type }, { newId }) => {
      if (type !== "addStep" || !saved) return
      // From now on, it can be ticked and removed.
      queryClient.setQueryData(
        queryKey,
        (task) =>
          task && {
            ...task,
            steps: task.steps.map((step) =>
              step.id === newId ? { ...step, id: saved.id } : step
            ),
          }
      )
    },
    onError: (_error, _change, shown) => shown?.undo?.(),
    onSettled: (_, error, { type }) => {
      const mayBeGone = type === "unfollow" || type === "hand-back"
      if (error || !mayBeGone) {
        // The last change loads it for all of them.
        if (queryClient.isMutating({ mutationKey }) > 1) return
        return reloadAfter(queryClient, error, { queryKey: [tasksKey] })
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

/**
 * Why the last move of a task failed, if it was to this status. The button for
 * it can be gone meanwhile, and come back together with the task.
 */
export function useFailedMove(id: string, status: TaskStatus): Error | null {
  const last = useMutationState({
    filters: {
      mutationKey: changeKey(id),
      predicate: ({ state }) =>
        (state.variables as TaskChange | undefined)?.type === "status",
    },
    select: ({ state: { variables, error } }) => ({
      status: (variables as { status: TaskStatus }).status,
      error,
    }),
  }).at(-1)
  return last?.status === status ? last.error : null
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
