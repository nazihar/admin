import { useState, type FormEvent } from "react"

import { FormSection } from "@/components/form-section"
import { SearchSelect } from "@/components/search-select"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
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
import { departments, designations, samplePeople } from "@/lib/sample-people"
import {
  employeeCodePrefix,
  formatEmployeeCode,
  parseEmployeeNumber,
  suggestEmployeeNumber,
} from "../../shared/employee-code"

const employmentTypes = ["Permanent", "Contract", "Part-time", "Intern"]

const asOption = (name: string) => ({ value: name, label: name })

const usedNumbers = samplePeople.map((person) => person.number)
const suggestedNumber = formatEmployeeCode(
  suggestEmployeeNumber(usedNumbers)
).slice(employeeCodePrefix.length)

function problemWithNumber(text: string): string | null {
  const number = parseEmployeeNumber(text)
  if (number === null) return "Enter a number, such as 0009."
  if (usedNumbers.includes(number)) {
    return `${formatEmployeeCode(number)} is already used.`
  }
  return null
}

export function NewEmployeePage() {
  const [checked, setChecked] = useState(false)
  const [number, setNumber] = useState(suggestedNumber)
  const numberProblem = problemWithNumber(number)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setChecked(numberProblem === null)
  }

  return (
    <form
      className="flex max-w-3xl flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => setChecked(false)}
    >
      <FormSection title="Person">
        <Field data-invalid={numberProblem !== null}>
          <FieldLabel htmlFor="number">Employee ID</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>{employeeCodePrefix}</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="number"
              name="number"
              inputMode="numeric"
              autoComplete="off"
              placeholder={suggestedNumber}
              value={number}
              onChange={(event) => setNumber(event.target.value)}
              aria-invalid={numberProblem !== null}
              aria-describedby="number-help"
              required
            />
          </InputGroup>
          {numberProblem ? (
            <FieldError id="number-help">{numberProblem}</FieldError>
          ) : (
            <FieldDescription id="number-help">
              Suggested: {suggestedNumber}. You can type any unused number.
            </FieldDescription>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="name">Full name</FieldLabel>
          <Input
            id="name"
            name="name"
            placeholder="As written on the NID"
            autoComplete="off"
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="email">Company email</FieldLabel>
          <Input
            id="email"
            name="email"
            type="email"
            placeholder="name@company.com"
            autoComplete="off"
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="mobile">Primary mobile</FieldLabel>
          <Input
            id="mobile"
            name="mobile"
            type="tel"
            placeholder="01XXX XXXXXX"
            autoComplete="off"
            required
          />
        </Field>
      </FormSection>

      <FormSection title="Job">
        <Field>
          <FieldLabel htmlFor="department">Department</FieldLabel>
          <SearchSelect
            id="department"
            options={departments.map(asOption)}
            placeholder="Search departments"
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="designation">Designation</FieldLabel>
          <SearchSelect
            id="designation"
            options={designations.map(asOption)}
            placeholder="Search designations"
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="manager">Reporting manager</FieldLabel>
          <SearchSelect
            id="manager"
            options={samplePeople.map((person) => ({
              value: person.id,
              label: person.name,
            }))}
            people
            placeholder="Search people"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="employment-type">Employment type</FieldLabel>
          <Select name="employment-type" required>
            <SelectTrigger id="employment-type" className="w-full">
              <SelectValue placeholder="Choose a type" />
            </SelectTrigger>
            <SelectContent>
              {employmentTypes.map((type) => (
                <SelectItem key={type} value={type}>
                  {type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="joining-date">Joining date</FieldLabel>
          <Input id="joining-date" name="joining-date" type="date" required />
        </Field>
      </FormSection>

      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
        <p role="status" className="text-sm text-muted-foreground">
          {checked && "This is a sample, so nothing was saved."}
        </p>
        <Button type="submit">Add employee</Button>
      </div>
    </form>
  )
}
