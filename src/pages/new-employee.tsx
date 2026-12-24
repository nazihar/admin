import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { departments } from "@/lib/sample-people"

const employmentTypes = ["Permanent", "Contract", "Intern"]

function ChoiceField({
  id,
  label,
  options,
}: {
  id: string
  label: string
  options: string[]
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select name={id} required>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder="Choose one" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

export function NewEmployeePage() {
  const [checked, setChecked] = useState(false)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setChecked(true)
  }

  return (
    <form
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={handleSubmit}
      onChange={() => setChecked(false)}
    >
      <FieldSet>
        <FieldLegend>Person</FieldLegend>
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="name">Full name</FieldLabel>
            <Input id="name" name="name" autoComplete="off" required />
          </Field>
          <Field>
            <FieldLabel htmlFor="email">Company email</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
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
              autoComplete="off"
              required
            />
          </Field>
        </FieldGroup>
      </FieldSet>

      <FieldSet>
        <FieldLegend>Job</FieldLegend>
        <FieldDescription>
          The employee ID is given automatically.
        </FieldDescription>
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <ChoiceField
            id="department"
            label="Department"
            options={departments}
          />
          <Field>
            <FieldLabel htmlFor="designation">Designation</FieldLabel>
            <Input id="designation" name="designation" required />
          </Field>
          <ChoiceField
            id="employment-type"
            label="Employment type"
            options={employmentTypes}
          />
          <Field>
            <FieldLabel htmlFor="joining-date">Joining date</FieldLabel>
            <Input id="joining-date" name="joining-date" type="date" required />
          </Field>
        </FieldGroup>
      </FieldSet>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button type="submit">Add employee</Button>
        <p role="status" className="text-sm text-muted-foreground">
          {checked && "This is a sample, so nothing was saved."}
        </p>
      </div>
    </form>
  )
}
