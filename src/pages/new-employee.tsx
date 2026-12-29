import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router"

import { DateInput } from "@/components/date-input"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { PageHeader } from "@/components/page-header"
import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { JobFields, readJobFields } from "@/components/job-fields"
import { LoadProblem } from "@/components/load-problem"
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
import {
  employeesQuery,
  newEmployeeOptionsQuery,
  fieldProblem,
  Refused,
  useAddEmployee,
} from "@/lib/api"
import { statuses } from "@/lib/status"
import {
  employeeCodePrefix,
  formatEmployeeCode,
  parseEmployeeNumber,
} from "../../shared/employee-code"
import type {
  EmployeeSummary,
  NewEmployee as Values,
  NewEmployeeOptions,
} from "../../shared/employees"
import type { RefusalCode } from "../../shared/refusals"

const statusItems = (["probation", "confirmed"] as const).map((value) => ({
  value,
  label: statuses[value].label,
}))

const emailProblems: Partial<Record<RefusalCode, string>> = {
  email_taken: "Someone else already has this email.",
  login_exists:
    "This email already has a login. Untick Give a login, then ask an admin to check it in Users.",
}

const parents = [{ to: "/employees", label: "Employees" }]

export function NewEmployeePage() {
  return (
    <>
      <PageHeader parents={parents} page="New employee" />
      <NewEmployee />
    </>
  )
}

function NewEmployee() {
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
    return (
      <Loading>
        <FormSkeleton title="Person" />
        <FormSkeleton title="Job" fields={7} />
      </Loading>
    )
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
  const [giveLogin, setGiveLogin] = useState(true)

  const refused = (field: keyof Values, problem: string) =>
    fieldProblem(error, field, problem)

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
        ...readJobFields(form),
        status: text("status") as Values["status"],
        giveLogin,
      },
      { onSuccess: ({ code }) => void navigate(`/employees/${code}`) }
    )
  }

  return (
    <Form
      className="flex flex-col gap-4"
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
            emailProblems[error instanceof Refused ? error.code : "invalid"] ??
              "Enter a full email address."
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
        <JobFields options={options} everyone={everyone} error={error} />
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
          <DateInput id="joiningDate" name="joiningDate" required />
        </FormField>
      </FormSection>

      <FormSection title="Login">
        <CheckField
          id="giveLogin"
          label="Give a login"
          help="They sign in with the company email and choose their own password. Untick this if the email doesn't work yet. An admin can give the login later in Users."
          checked={giveLogin}
          onChange={(checked) => {
            setGiveLogin(checked)
            reset()
          }}
        />
      </FormSection>

      <FormFooter
        label="Add employee"
        error={error}
        isPending={isPending}
        cancelTo="/employees"
      />
    </Form>
  )
}
