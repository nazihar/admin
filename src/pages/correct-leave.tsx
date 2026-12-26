import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate, useParams } from "react-router"

import { FormSkeleton, Loading } from "@/components/skeletons"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { RecordBreadcrumb } from "@/components/record-breadcrumb"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  employeeLeaveQuery,
  fieldProblem,
  Refused,
  useCorrectLeave,
} from "@/lib/api"
import { formatDays } from "@/lib/format"
import { readText } from "@/lib/record-form"
import type { EmployeeLeave } from "../../shared/leave"

/** HR sets what a balance should be. The difference is saved as an entry. */
export function CorrectLeavePage() {
  const { code = "" } = useParams()
  const { data, error, refetch } = useQuery(employeeLeaveQuery(code))

  return (
    <div className="flex flex-col gap-4">
      <RecordBreadcrumb code={code} page="Correct a leave balance" />
      {error || data?.canCorrect === false ? (
        <LoadProblem
          error={error ?? new Refused({ error: "not_allowed" })}
          retry={refetch}
        />
      ) : data ? (
        <CorrectionForm leave={data} />
      ) : (
        <Loading>
          <FormSkeleton fields={3} />
        </Loading>
      )}
    </div>
  )
}

function CorrectionForm({ leave }: { leave: EmployeeLeave }) {
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useCorrectLeave(leave.code)
  const leavePath = `/employees/${leave.code}/leave`
  const balances = leave.balances.filter(({ left }) => left !== null)
  const [typeId, setTypeId] = useState<string | null>(null)
  const chosen = balances.find(({ type }) => type.id === typeId)
  const isUnchanged =
    error instanceof Refused && error.code === "nothing_changed"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!typeId) return
    const form = new FormData(event.currentTarget)
    mutate(
      {
        typeId,
        left: Number(readText(form, "left")),
        note: readText(form, "note"),
      },
      { onSuccess: () => void navigate(leavePath) }
    )
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="Leave balance">
        <FormField id="type" label="Leave type">
          <Select
            items={balances.map(({ type }) => ({
              value: type.id,
              label: type.name,
            }))}
            value={typeId}
            onValueChange={setTypeId}
            required
          >
            <SelectTrigger id="type" className="w-full">
              <SelectValue placeholder="Choose a type" />
            </SelectTrigger>
            <SelectContent>
              {balances.map(({ type }) => (
                <SelectItem key={type.id} value={type.id}>
                  {type.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          id="left"
          label="Days left should be"
          help={chosen && `Now ${formatDays(chosen.left ?? 0)}`}
          problem={
            isUnchanged
              ? "The balance is already this number."
              : fieldProblem(error, "left", "Enter a number from 0 to 366.")
          }
        >
          <Input
            id="left"
            name="left"
            type="number"
            min={0}
            max={366}
            step={0.5}
            placeholder="Such as 7.5"
            required
          />
        </FormField>
        <div className="sm:col-span-2">
          <FormField
            id="note"
            label="Reason"
            help="The employee sees this."
            problem={fieldProblem(error, "note", "Enter a reason.")}
          >
            <Input
              id="note"
              name="note"
              placeholder="Such as: Balance from before this tool"
              maxLength={300}
              autoComplete="off"
              required
            />
          </FormField>
        </div>
      </FormSection>
      <FormFooter
        label="Save balance"
        error={isUnchanged ? null : error}
        isPending={isPending}
        cancelTo={leavePath}
      />
    </Form>
  )
}
