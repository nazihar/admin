import { FormField } from "@/components/form-field"
import { SearchSelect } from "@/components/search-select"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { fieldProblem } from "@/lib/api"
import { employmentTypeLabels } from "@/lib/labels"
import type { JobChange } from "../../shared/editing"
import type {
  Choice,
  EmployeeSummary,
  NewEmployeeOptions,
} from "../../shared/employees"
import { employmentTypes } from "../../shared/employment"

type Job = Omit<JobChange, "effectiveFrom">

const typeItems = employmentTypes.map((value) => ({
  value,
  label: employmentTypeLabels[value],
}))

const asOption = ({ id, name }: Choice) => ({ value: id, label: name })

/** The job part of the forms for a new employee and for a job change. */
export function JobFields({
  options,
  everyone,
  error,
  employeeId,
  current,
}: {
  options: NewEmployeeOptions
  everyone: EmployeeSummary[]
  error: Error | null
  /** Left out of the managers, because nobody reports to themselves. */
  employeeId?: string
  current?: Partial<Job>
}) {
  const problem = (field: keyof Job, words: string) =>
    fieldProblem(error, field, words)

  return (
    <>
      <FormField
        id="departmentId"
        label="Department"
        problem={problem("departmentId", "Choose a department.")}
      >
        <SearchSelect
          id="departmentId"
          defaultValue={current?.departmentId}
          options={options.departments.map(asOption)}
          placeholder="Search departments"
          required
        />
      </FormField>
      <FormField
        id="designationId"
        label="Designation"
        problem={problem("designationId", "Choose a designation.")}
      >
        <SearchSelect
          id="designationId"
          defaultValue={current?.designationId}
          options={options.designations.map(asOption)}
          placeholder="Search designations"
          required
        />
      </FormField>
      <FormField
        id="managerId"
        label="Reporting manager"
        problem={problem("managerId", "Choose someone from the list.")}
      >
        <SearchSelect
          id="managerId"
          defaultValue={current?.managerId}
          options={everyone
            .filter(
              (person) =>
                person.id !== employeeId &&
                (person.status !== "left" || person.id === current?.managerId)
            )
            .map((person) => ({
              value: person.id,
              label: person.fullName,
              detail: person.code,
            }))}
          people
          placeholder="Search people"
        />
      </FormField>
      <FormField
        id="locationId"
        label="Work location"
        problem={problem("locationId", "Choose a location from the list.")}
      >
        <SearchSelect
          id="locationId"
          defaultValue={current?.locationId}
          options={options.locations.map(asOption)}
          placeholder="Search locations"
        />
      </FormField>
      <FormField id="employmentType" label="Employment type">
        <Select
          name="employmentType"
          items={typeItems}
          defaultValue={current?.employmentType}
          required
        >
          <SelectTrigger id="employmentType" className="w-full">
            <SelectValue placeholder="Choose a type" />
          </SelectTrigger>
          <SelectContent>
            {typeItems.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
    </>
  )
}

/** Reads the fields above from a submitted form. */
export function readJobFields(form: FormData): Job {
  const text = (name: keyof Job) => String(form.get(name) ?? "")
  return {
    departmentId: text("departmentId"),
    designationId: text("designationId"),
    managerId: text("managerId") || null,
    locationId: text("locationId") || null,
    employmentType: text("employmentType") as Job["employmentType"],
  }
}
