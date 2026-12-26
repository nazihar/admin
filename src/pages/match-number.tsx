import type { FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate, useParams } from "react-router"

import { FormSkeleton, Loading } from "@/components/skeletons"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { SearchSelect } from "@/components/search-select"
import { SettingsBreadcrumb } from "@/components/settings-breadcrumb"
import { unknownNumbersQuery, useMatchNumber } from "@/lib/api"
import { readText } from "@/lib/record-form"
import type { UnknownNumbers } from "../../shared/punches"

/** HR says whose number it is that the device wrote. */
export function MatchNumberPage() {
  const { number = "" } = useParams()
  const { data, error, refetch } = useQuery(unknownNumbersQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsBreadcrumb page={`Number ${number}`} parent="attendance" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <MatchForm deviceNumber={number} people={data.people} />
      ) : (
        <Loading>
          <FormSkeleton fields={1} />
        </Loading>
      )}
    </div>
  )
}

function MatchForm({
  deviceNumber,
  people,
}: { deviceNumber: string } & Pick<UnknownNumbers, "people">) {
  const navigate = useNavigate()
  const { mutate, error, isPending } = useMatchNumber()
  const backTo = "/settings/attendance/punches"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = readText(new FormData(event.currentTarget), "person")
    mutate({ code, deviceNumber }, { onSuccess: () => void navigate(backTo) })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <FormSection title={`Number ${deviceNumber}`}>
        <div className="sm:col-span-2">
          <FormField
            id="person"
            label="Whose number is this?"
            help="Only people without a number are listed. Their punches move to them."
          >
            <SearchSelect
              id="person"
              placeholder="Search employees"
              people
              options={people.map(({ code, fullName }) => ({
                value: code,
                label: fullName,
                detail: code,
              }))}
              required
            />
          </FormField>
        </div>
      </FormSection>
      <FormFooter
        label="Save number"
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}
