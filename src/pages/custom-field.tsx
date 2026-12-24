import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useNavigate, useParams } from "react-router"

import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import {
  customFieldsQuery,
  fieldProblem,
  Refused,
  useSaveCustomField,
} from "@/lib/api"
import { customFieldKindLabels } from "@/lib/labels"
import {
  customFieldKinds,
  type CustomField,
  type CustomFieldKind,
} from "../../shared/custom-fields"

const kindItems = customFieldKinds.map((value) => ({
  value,
  label: customFieldKindLabels[value],
}))

export function CustomFieldPage() {
  const { id } = useParams()
  const { data: fields, error, refetch } = useQuery(customFieldsQuery)
  const field = fields?.find((known) => known.id === id)

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/settings" />}>
              Settings
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>
              {id ? (field?.name ?? "Custom field") : "New custom field"}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : !fields ? (
        <Skeleton className="h-64" aria-label="Loading" />
      ) : id && !field ? (
        <LoadProblem
          error={new Refused({ error: "not_found" })}
          retry={refetch}
        />
      ) : (
        <CustomFieldForm field={field} />
      )}
    </div>
  )
}

function CustomFieldForm({ field }: { field?: CustomField }) {
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useSaveCustomField(field?.id)
  const [kind, setKind] = useState<CustomFieldKind | null>(field?.kind ?? null)
  const [employeeCanSee, setEmployeeCanSee] = useState(
    field?.employeeCanSee ?? false
  )
  const [active, setActive] = useState(field?.active ?? true)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!kind) return
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? "")
    const shared = {
      name: text("name"),
      choices: text("choices")
        .split("\n")
        .map((choice) => choice.trim())
        .filter(Boolean),
      employeeCanSee,
    }
    mutate(field ? { ...shared, active } : { ...shared, kind }, {
      onSuccess: () => void navigate("/settings"),
    })
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="Custom field">
        <FormField
          id="name"
          label="Name"
          problem={fieldProblem(
            error,
            "name",
            "Enter a name that no other custom field has."
          )}
        >
          <Input
            id="name"
            name="name"
            placeholder="Such as Shirt size"
            defaultValue={field?.name}
            maxLength={100}
            autoComplete="off"
            required
          />
        </FormField>
        <FormField
          id="kind"
          label="Kind of answer"
          help={field && "This can't change after the field is added."}
        >
          <Select
            items={kindItems}
            value={kind}
            onValueChange={setKind}
            disabled={field !== undefined}
            required
          >
            <SelectTrigger id="kind" className="w-full">
              <SelectValue placeholder="Choose a kind" />
            </SelectTrigger>
            <SelectContent>
              {kindItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        {kind === "choice" && (
          <div className="sm:col-span-2">
            <FormField
              id="choices"
              label="Choices"
              help="One on each line. Records keep an answer that you remove here."
              problem={fieldProblem(
                error,
                "choices",
                "Enter 1 to 50 choices, each on its own line."
              )}
            >
              <Textarea
                id="choices"
                name="choices"
                placeholder={"Small\nMedium\nLarge"}
                defaultValue={field?.choices.join("\n")}
                required
              />
            </FormField>
          </div>
        )}
        <Field orientation="horizontal" className="sm:col-span-2">
          <Checkbox
            id="employeeCanSee"
            checked={employeeCanSee}
            onCheckedChange={setEmployeeCanSee}
          />
          <FieldContent>
            <FieldLabel htmlFor="employeeCanSee">
              Employees see their own answer
            </FieldLabel>
            <FieldDescription>Otherwise only HR sees it.</FieldDescription>
          </FieldContent>
        </Field>
        {field && (
          <Field orientation="horizontal" className="sm:col-span-2">
            <Checkbox
              id="active"
              checked={active}
              onCheckedChange={setActive}
            />
            <FieldContent>
              <FieldLabel htmlFor="active">In use</FieldLabel>
              <FieldDescription>
                Without this, the field is hidden from records that have no
                answer yet.
              </FieldDescription>
            </FieldContent>
          </Field>
        )}
      </FormSection>
      <FormFooter
        label={field ? "Save changes" : "Add custom field"}
        error={error}
        isPending={isPending || !kind}
        cancelTo="/settings"
      />
    </form>
  )
}
