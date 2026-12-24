import { FormField } from "@/components/form-field"
import { SearchSelect } from "@/components/search-select"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { fieldProblem } from "@/lib/api"
import type { ChecklistTask } from "../../shared/checklists"
import type { EmployeeSummary } from "../../shared/employees"

/** What has to be done, for usual tasks and tasks on a checklist. */
export function TaskTextFields({
  task,
  error,
}: {
  task: Pick<ChecklistTask, "title" | "details"> | undefined
  error: Error | null
}) {
  return (
    <>
      <div className="sm:col-span-2">
        <FormField
          id="title"
          label="Task"
          problem={fieldProblem(error, "title", "Enter what has to be done.")}
        >
          <Input
            id="title"
            name="title"
            placeholder="Such as: Prepare a computer and email account"
            defaultValue={task?.title}
            maxLength={150}
            autoComplete="off"
            required
          />
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField
          id="details"
          label="Details"
          problem={fieldProblem(
            error,
            "details",
            "Enter at most 1,000 letters."
          )}
        >
          <Textarea
            id="details"
            name="details"
            placeholder="Such as: Ask the manager which programs they need"
            defaultValue={task?.details ?? undefined}
            maxLength={1000}
          />
        </FormField>
      </div>
    </>
  )
}

/** Everyone who works here now. */
export function TaskPersonField({
  people,
  code,
  error,
  problem = "Choose someone who works here now.",
}: {
  people: EmployeeSummary[]
  code: string | null | undefined
  error: Error | null
  problem?: string
}) {
  return (
    <FormField
      id="person"
      label="Person"
      problem={fieldProblem(error, "person", problem)}
    >
      <SearchSelect
        id="person"
        placeholder="Search employees"
        people
        options={people
          .filter(({ status }) => status !== "left")
          .map(({ code, fullName }) => ({
            value: code,
            label: fullName,
            detail: code,
          }))}
        defaultValue={code}
        required
      />
    </FormField>
  )
}
