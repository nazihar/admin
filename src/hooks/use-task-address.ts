import { useParams } from "react-router"

/** A task opens over its checklist for HR, and over the home page otherwise. */
export function useTaskAddress() {
  const { id = "", taskId } = useParams()
  return taskId
    ? {
        id: taskId,
        path: `/checklists/${id}/tasks/${taskId}`,
        parent: `/checklists/${id}`,
      }
    : { id, path: `/checklist-tasks/${id}`, parent: "/" }
}
