import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router"

import { FormField } from "@/components/form-field"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { SearchSelect } from "@/components/search-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  employeesQuery,
  newEmployeeOptionsQuery,
  Refused,
  useAddEmployee,
} from "@/lib/api"
import { employmentTypeLabels } from "@/lib/labels"
import { statuses } from "@/lib/status"
import {
  employeeCodePrefix,
  formatEmployeeCode,
  parseEmployeeNumber,
} from "../../shared/employee-code"
import type {
  Choice,
  EmployeeSummary,
  NewEmployee,
  NewEmployeeOptions,
} from "../../shared/employees"
import { employmentTypes } from "../../shared/employment"

const typeItems = employmentTypes.map((value) => ({
  value,
  label: employmentTypeLabels[value],
}))
const statusItems = (["probation", "confirmed"] as const).map((value) => ({
  value,
  label: statuses[value].label,
}))

const asOption = ({ id, name }: Choice) => ({ value: id, label: name })

export function NewEmployeePage() {
  const options = useQuery(newEmployeeOptionsQuery)
  const everyone = useQuery(employeesQuery)

  const error = options.error ?? everyone.error
  if (error) {
    return (
      <LoadProblem
        error={error}
        retry={() => Promise.all([options.refetch(), everyone.refetch()])}
      />
    )
  }
  if (!options.data || !everyone.data) {
    return <Skeleton className="h-64 max-w-3xl" aria-label="Loading" />
  }
  return <NewEmployeeForm options={options.data} everyone={everyone.data} />
}

function NewEmployeeForm({
  options,
  everyone,
}: {
  options: NewEmployeeOptions
  everyone: EmployeeSummary[]
}) {
  const navigate = useNavigate()
  const { mutate, isPending, error, reset } = useAddEmployee()
  const [suggestedNumber] = useState(() =>
    formatEmployeeCode(options.nextNumber).slice(employeeCodePrefix.length)
  )
  const [number, setNumber] = useState(suggestedNumber)

  const refused = (field: keyof NewEmployee, problem: string) =>
    error instanceof Refused && error.fields.includes(field) ? problem : null

  function problemWithNumber() {
    const parsed = parseEmployeeNumber(number)
    if (parsed === null) return "Enter a number, such as 0009."
    const code = formatEmployeeCode(parsed)
    const isUsed =
      everyone.some((person) => person.code === code) ||
      refused("number", "used") !== null
    return isUsed ? `${code} is already used.` : null
  }
  const numberProblem = problemWithNumber()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsedNumber = parseEmployeeNumber(number)
    if (parsedNumber === null || numberProblem) return

    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? "")
    mutate(
      {
        number: parsedNumber,
        fullName: text("fullName"),
        companyEmail: text("companyEmail"),
        primaryMobile: text("primaryMobile"),
        joiningDate: text("joiningDate"),
        departmentId: text("departmentId"),
        designationId: text("designationId"),
        managerId: text("managerId") || null,
        locationId: text("locationId") || null,
        employmentType: text("employmentType") as NewEmployee["employmentType"],
        status: text("status") as NewEmployee["status"],
      },
      { onSuccess: ({ code }) => void navigate(`/employees/${code}`) }
    )
  }

  return (
    <form
      className="flex max-w-3xl flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => error && reset()}
    >
      <FormSection title="Person">
        <FormField
          id="number"
          label="Employee ID"
          help={`Suggested: ${suggestedNumber}. You can type any unused number.`}
          problem={numberProblem}
        >
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>{employeeCodePrefix}</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="number"
              inputMode="numeric"
              autoComplete="off"
              placeholder={suggestedNumber}
              value={number}
              onChange={(event) => setNumber(event.target.value)}
              aria-invalid={numberProblem !== null}
              required
            />
          </InputGroup>
        </FormField>
        <FormField
          id="fullName"
          label="Full name"
          problem={refused("fullName", "Enter the person's name.")}
        >
          <Input
            id="fullName"
            name="fullName"
            placeholder="As written on the NID"
            autoComplete="off"
            maxLength={200}
            required
          />
        </FormField>
        <FormField
          id="companyEmail"
          label="Company email"
          problem={refused(
            "companyEmail",
            error instanceof Refused && error.code === "email_taken"
              ? "Someone else already has this email."
              : "Enter a full email address."
          )}
        >
          <Input
            id="companyEmail"
            name="companyEmail"
            type="email"
            placeholder="name@company.com"
            autoComplete="off"
            required
          />
        </FormField>
        <FormField
          id="primaryMobile"
          label="Primary mobile"
          problem={refused(
            "primaryMobile",
            "Enter a phone number, such as 01000 000000."
          )}
        >
          <Input
            id="primaryMobile"
            name="primaryMobile"
            type="tel"
            placeholder="01XXX XXXXXX"
            autoComplete="off"
            required
          />
        </FormField>
      </FormSection>

      <FormSection title="Job">
        <FormField
          id="departmentId"
          label="Department"
          problem={refused("departmentId", "Choose a department.")}
        >
          <SearchSelect
            id="departmentId"
            options={options.departments.map(asOption)}
            placeholder="Search departments"
            required
          />
        </FormField>
        <FormField
          id="designationId"
          label="Designation"
          problem={refused("designationId", "Choose a designation.")}
        >
          <SearchSelect
            id="designationId"
            options={options.designations.map(asOption)}
            placeholder="Search designations"
            required
          />
        </FormField>
        <FormField
          id="managerId"
          label="Reporting manager"
          problem={refused("managerId", "Choose someone from the list.")}
        >
          <SearchSelect
            id="managerId"
            options={everyone
              .filter((person) => person.status !== "left")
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
          problem={refused("locationId", "Choose a location from the list.")}
        >
          <SearchSelect
            id="locationId"
            options={options.locations.map(asOption)}
            placeholder="Search locations"
          />
        </FormField>
        <FormField id="employmentType" label="Employment type">
          <Select name="employmentType" items={typeItems} required>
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
        <FormField id="status" label="Status">
          <Select name="status" items={statusItems} required>
            <SelectTrigger id="status" className="w-full">
              <SelectValue placeholder="Choose a status" />
            </SelectTrigger>
            <SelectContent>
              {statusItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          id="joiningDate"
          label="Joining date"
          problem={refused("joiningDate", "Enter a date.")}
        >
          <Input id="joiningDate" name="joiningDate" type="date" required />
        </FormField>
      </FormSection>

      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
        <p role="alert" className="text-sm text-destructive">
          {error &&
            (error instanceof Refused
              ? "Not saved. Check the marked fields."
              : "Not saved. Check your connection, then try again.")}
        </p>
        <Button type="submit" disabled={isPending}>
          Add employee
        </Button>
      </div>
    </form>
  )
}
