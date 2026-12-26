import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate, useParams } from "react-router"

import { FormSkeleton, Loading } from "@/components/skeletons"
import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { SettingsBreadcrumb } from "@/components/settings-breadcrumb"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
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
import {
  fieldProblem,
  leaveSettingsQuery,
  Refused,
  useChangeLeaveSettings,
} from "@/lib/api"
import { weekdays } from "@/lib/format"
import { leaveGrantLabels } from "@/lib/labels"
import { readText } from "@/lib/record-form"
import {
  leaveGrants,
  type LeaveGrant,
  type LeaveSettings,
  type LeaveType,
} from "../../shared/leave-settings"

const settingsPath = "/settings/leave"
const grantItems = leaveGrants.map((value) => ({
  value,
  label: leaveGrantLabels[value],
}))

/** Loads the settings that a form starts with. */
function FormPage({
  title,
  children,
}: {
  title: (settings: LeaveSettings | undefined) => string
  children: (settings: LeaveSettings) => ReactNode
}) {
  const { data, error, refetch } = useQuery(leaveSettingsQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsBreadcrumb page={title(data)} parent="leave" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        children(data)
      ) : (
        <Loading>
          <FormSkeleton fields={4} />
        </Loading>
      )}
    </div>
  )
}

function useSettingsForm() {
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useChangeLeaveSettings()

  return {
    error,
    save: (change: Parameters<typeof mutate>[0]) =>
      mutate(change, { onSuccess: () => void navigate(settingsPath) }),
    formProps: {
      className: "flex flex-col gap-4",
      onChange: () => {
        if (error) reset()
      },
    },
    footerProps: { error, isPending, cancelTo: settingsPath },
  }
}

export function LeaveTypePage() {
  const { id } = useParams()
  const find = (settings?: LeaveSettings) =>
    settings?.types.find((type) => type.id === id)

  return (
    <FormPage
      title={(settings) =>
        id ? (find(settings)?.name ?? "Leave type") : "New leave type"
      }
    >
      {(settings) => {
        const type = find(settings)
        return id && !type ? (
          <LoadProblem
            error={new Refused({ error: "not_found" })}
            retry={() => window.location.reload()}
          />
        ) : (
          <LeaveTypeForm type={type} />
        )
      }}
    </FormPage>
  )
}

function LeaveTypeForm({ type }: { type?: LeaveType }) {
  const { error, save, formProps, footerProps } = useSettingsForm()
  const [grant, setGrant] = useState<LeaveGrant | null>(type?.grant ?? null)
  const [countsDaysOff, setCountsDaysOff] = useState(
    type?.countsDaysOff ?? false
  )
  const [partFirstYear, setPartFirstYear] = useState(
    type?.partFirstYear ?? false
  )
  const [active, setActive] = useState(type?.active ?? true)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!grant) return
    const form = new FormData(event.currentTarget)
    const number = (name: string) => Number(readText(form, name)) || null
    const values = {
      name: readText(form, "name"),
      daysPerYear: number("daysPerYear"),
      workDaysPerDay: number("workDaysPerDay"),
      mostDays: number("mostDays"),
      countsDaysOff,
      partFirstYear: grant === "yearly" && partFirstYear,
      instructions: readText(form, "instructions").trim() || null,
    }
    save(
      type
        ? { type: "changeType", id: type.id, values: { ...values, active } }
        : { type: "addType", values: { ...values, grant } }
    )
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Leave type">
        <FormField
          id="name"
          label="Name"
          problem={fieldProblem(
            error,
            "name",
            "Enter a name that no other leave type has."
          )}
        >
          <Input
            id="name"
            name="name"
            placeholder="Such as Study leave"
            defaultValue={type?.name}
            maxLength={100}
            autoComplete="off"
            required
          />
        </FormField>
        <FormField
          id="grant"
          label="How people get days"
          help={type && "This can't change after the type is added."}
        >
          <Select
            items={grantItems}
            value={grant}
            onValueChange={setGrant}
            disabled={type !== undefined}
            required
          >
            <SelectTrigger id="grant" className="w-full">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              {grantItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        {grant === "yearly" && (
          <DaysField
            name="daysPerYear"
            label="Days each year"
            placeholder="Such as 10"
            help="Unused days end with the calendar year."
            value={type?.daysPerYear}
            error={error}
          />
        )}
        {grant === "earned" && (
          <>
            <DaysField
              name="workDaysPerDay"
              label="Worked days for one day of leave"
              placeholder="Such as 18"
              help="Added on each work anniversary, for the year before it."
              value={type?.workDaysPerDay}
              error={error}
              step={1}
            />
            <DaysField
              name="mostDays"
              label="Most days a person can save up"
              placeholder="Such as 60"
              help="Unused days carry over until this many are saved."
              value={type?.mostDays}
              error={error}
            />
          </>
        )}
        <div className="sm:col-span-2">
          <FormField
            id="instructions"
            label="Note for the person asking"
            problem={fieldProblem(
              error,
              "instructions",
              "Enter at most 300 letters."
            )}
          >
            <Input
              id="instructions"
              name="instructions"
              placeholder="Such as: Give HR a doctor's certificate."
              defaultValue={type?.instructions ?? undefined}
              maxLength={300}
              autoComplete="off"
            />
          </FormField>
        </div>
        <CheckField
          id="countsDaysOff"
          label="Weekends and holidays count"
          help="Those inside the leave also use up days."
          checked={countsDaysOff}
          onChange={setCountsDaysOff}
        />
        {grant === "yearly" && (
          <CheckField
            id="partFirstYear"
            label="New people get a part of the year"
            help="In the year they join, they get days for the months left."
            checked={partFirstYear}
            onChange={setPartFirstYear}
          />
        )}
        {type && (
          <CheckField
            id="active"
            label="In use"
            help="Without this, nobody can ask for it. Past leave stays."
            checked={active}
            onChange={setActive}
          />
        )}
      </FormSection>
      <FormFooter
        label={type ? "Save changes" : "Add leave type"}
        {...footerProps}
      />
    </Form>
  )
}

function DaysField({
  name,
  label,
  placeholder,
  help,
  value,
  error,
  step = 0.5,
}: {
  name: string
  label: string
  placeholder: string
  help: string
  value: number | null | undefined
  error: Error | null
  step?: number
}) {
  return (
    <FormField
      id={name}
      label={label}
      help={help}
      problem={fieldProblem(error, name, `Enter a number from ${step} to 366.`)}
    >
      <Input
        id={name}
        name={name}
        type="number"
        min={step}
        max={366}
        step={step}
        placeholder={placeholder}
        defaultValue={value ?? undefined}
        required
      />
    </FormField>
  )
}

export function HolidayPage() {
  return (
    <FormPage title={() => "New holiday"}>{() => <HolidayForm />}</FormPage>
  )
}

function HolidayForm() {
  const { error, save, formProps, footerProps } = useSettingsForm()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const startsOn = readText(form, "startsOn")
    save({
      type: "addHoliday",
      values: {
        name: readText(form, "name"),
        startsOn,
        endsOn: readText(form, "endsOn") || startsOn,
      },
    })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Holiday">
        <div className="sm:col-span-2">
          <FormField
            id="name"
            label="Name"
            problem={fieldProblem(error, "name", "Enter a name.")}
          >
            <Input
              id="name"
              name="name"
              placeholder="Such as Independence Day"
              maxLength={100}
              autoComplete="off"
              required
            />
          </FormField>
        </div>
        <FormField
          id="startsOn"
          label="First day"
          help="People who are on leave then get the day back."
          problem={fieldProblem(
            error,
            "startsOn",
            "One of these days is already a holiday."
          )}
        >
          <Input id="startsOn" name="startsOn" type="date" required />
        </FormField>
        <FormField
          id="endsOn"
          label="Last day"
          help="Leave empty for a single day."
          problem={fieldProblem(
            error,
            "endsOn",
            "Choose a day up to 13 days after the first."
          )}
        >
          <Input id="endsOn" name="endsOn" type="date" />
        </FormField>
      </FormSection>
      <FormFooter label="Add holiday" {...footerProps} />
    </Form>
  )
}

export function WorkingWeekPage() {
  return (
    <FormPage title={() => "Working week"}>
      {(settings) => <WorkingWeekForm {...settings} />}
    </FormPage>
  )
}

function WorkingWeekForm({ weekend, startsOn }: LeaveSettings) {
  const { error, save, formProps, footerProps } = useSettingsForm()
  const [days, setDays] = useState(weekend)
  const isWholeWeek = days.length === weekdays.length

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isWholeWeek) return
    const form = new FormData(event.currentTarget)
    save({
      type: "changeWeek",
      values: { weekend: days, startsOn: readText(form, "startsOn") },
    })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Working week">
        <FieldSet className="sm:col-span-2">
          <FieldLegend variant="label">Weekend</FieldLegend>
          <FieldGroup className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {weekdays.map((name, day) => (
              <Field key={name} orientation="horizontal">
                <Checkbox
                  id={name}
                  checked={days.includes(day)}
                  onCheckedChange={(checked) =>
                    setDays(
                      checked
                        ? [...days, day]
                        : days.filter((known) => known !== day)
                    )
                  }
                />
                <FieldLabel htmlFor={name} className="font-normal">
                  {name}
                </FieldLabel>
              </Field>
            ))}
          </FieldGroup>
          {isWholeWeek ? (
            <FieldError>Leave at least one day as a working day.</FieldError>
          ) : (
            <FieldDescription>
              Leave that is already approved keeps its number of days.
            </FieldDescription>
          )}
        </FieldSet>
        <FormField
          id="startsOn"
          label="Leave is counted from"
          help="Days earned before this are opening balances that HR enters."
          problem={fieldProblem(error, "startsOn", "Enter a date.")}
        >
          <Input
            id="startsOn"
            name="startsOn"
            type="date"
            defaultValue={startsOn}
            required
          />
        </FormField>
      </FormSection>
      <FormFooter label="Save changes" {...footerProps} />
    </Form>
  )
}
