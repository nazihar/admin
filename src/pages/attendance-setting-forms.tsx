import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { Modal, useLeave } from "@/components/modal"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { SearchSelect } from "@/components/search-select"
import { Input } from "@/components/ui/input"
import {
  attendanceSettingsQuery,
  fieldProblem,
  Refused,
  useChangeAttendanceSettings,
} from "@/lib/api"
import { readText } from "@/lib/record-form"
import { shiftOptions } from "@/lib/shifts"
import {
  timesOn,
  type AttendanceSettings,
  type Shift,
  type ShiftTimes,
} from "../../shared/attendance-settings"
import { officeToday } from "../../shared/today"

const settingsPath = "/settings/attendance"
const shiftPath = (id: string) => `${settingsPath}/shifts/${id}`

/** Loads the settings that a form starts with. */
function FormPage({
  title,
  parent = settingsPath,
  children,
}: {
  title: string
  parent?: string
  children: (settings: AttendanceSettings) => ReactNode
}) {
  const { data, error, refetch } = useQuery(attendanceSettingsQuery)

  return (
    <Modal title={title} parent={parent}>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        children(data)
      ) : (
        <Loading>
          <FormSkeleton fields={4} />
        </Loading>
      )}
    </Modal>
  )
}

/** For the forms about the shift in the address. */
function ShiftFormPage({
  title,
  children,
}: {
  title: string
  children: (shift: Shift) => ReactNode
}) {
  const { id = "" } = useParams()
  return (
    <FormPage title={title} parent={shiftPath(id)}>
      {({ shifts }) => {
        const shift = shifts.find((shift) => shift.id === id)
        return shift ? (
          children(shift)
        ) : (
          <LoadProblem
            error={new Refused({ error: "not_found" })}
            retry={() => window.location.reload()}
          />
        )
      }}
    </FormPage>
  )
}

function useSettingsForm(backTo: string) {
  const leave = useLeave()
  const { mutate, error, isPending, reset } = useChangeAttendanceSettings()

  return {
    error,
    save: (change: Parameters<typeof mutate>[0]) =>
      mutate(change, { onSuccess: () => leave(backTo) }),
    formProps: {
      className: "flex flex-col gap-4",
      onChange: () => {
        if (error) reset()
      },
    },
    footerProps: { error, isPending, cancelTo: backTo },
  }
}

function NameField({ error, value }: { error: Error | null; value?: string }) {
  return (
    <FormField
      id="name"
      label="Name"
      problem={fieldProblem(
        error,
        "name",
        "Enter a name that no other shift has."
      )}
    >
      <Input
        id="name"
        name="name"
        placeholder="Such as Morning shift"
        defaultValue={value}
        maxLength={100}
        autoComplete="off"
        required
      />
    </FormField>
  )
}

function TimesFields({
  error,
  times,
}: {
  error: Error | null
  times?: ShiftTimes
}) {
  return (
    <>
      <FormField id="startsAt" label="Starts at">
        <Input
          id="startsAt"
          name="startsAt"
          type="time"
          defaultValue={times?.startsAt}
          required
        />
      </FormField>
      <FormField
        id="endsAt"
        label="Ends at"
        problem={fieldProblem(
          error,
          "endsAt",
          "Choose a time after the start, on the same day."
        )}
      >
        <Input
          id="endsAt"
          name="endsAt"
          type="time"
          defaultValue={times?.endsAt}
          required
        />
      </FormField>
      <FormField
        id="graceMinutes"
        label="Late after, in minutes"
        help="Coming within this time after the start is not late."
        problem={fieldProblem(
          error,
          "graceMinutes",
          "Enter a number from 0 to 240."
        )}
      >
        <Input
          id="graceMinutes"
          name="graceMinutes"
          type="number"
          min={0}
          max={240}
          placeholder="Such as 10"
          defaultValue={times?.graceMinutes}
          required
        />
      </FormField>
      <FormField
        id="fullDayHours"
        label="Hours for a full day"
        help="Someone who is there for less time gets half a day."
        problem={fieldProblem(
          error,
          "fullDayHours",
          "Enter a number from 0 to 24."
        )}
      >
        <Input
          id="fullDayHours"
          name="fullDayHours"
          type="number"
          min={0}
          max={24}
          step={0.5}
          placeholder="Such as 6"
          defaultValue={times?.fullDayHours}
          required
        />
      </FormField>
    </>
  )
}

const readTimes = (form: FormData) => ({
  startsAt: readText(form, "startsAt"),
  endsAt: readText(form, "endsAt"),
  graceMinutes: Number(readText(form, "graceMinutes")),
  fullDayHours: Number(readText(form, "fullDayHours")),
})

export function NewShiftPage() {
  return <FormPage title="New shift">{() => <NewShiftForm />}</FormPage>
}

function NewShiftForm() {
  const { error, save, formProps, footerProps } = useSettingsForm(settingsPath)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    save({
      type: "addShift",
      values: { name: readText(form, "name"), ...readTimes(form) },
    })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Shift">
        <NameField error={error} />
      </FormSection>
      <FormSection title="Working hours">
        <TimesFields error={error} />
      </FormSection>
      <FormFooter label="Add shift" {...footerProps} />
    </Form>
  )
}

export function EditShiftPage() {
  return (
    <ShiftFormPage title="Edit shift">
      {(shift) => <EditShiftForm shift={shift} />}
    </ShiftFormPage>
  )
}

function EditShiftForm({ shift }: { shift: Shift }) {
  const { error, save, formProps, footerProps } = useSettingsForm(
    shiftPath(shift.id)
  )
  const [active, setActive] = useState(shift.active)
  const isUsual = error instanceof Refused && error.fields.includes("active")

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = { name: readText(form, "name"), active }
    save({ type: "changeShift", id: shift.id, values })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Shift">
        <NameField error={error} value={shift.name} />
        <CheckField
          id="active"
          label="In use"
          help="Without this, nobody new can get it. People who have it keep it."
          checked={active}
          onChange={setActive}
        />
      </FormSection>
      {isUsual && (
        <p role="alert" className="text-sm text-destructive">
          This is the usual shift. Choose another usual shift first.
        </p>
      )}
      <FormFooter
        label="Save changes"
        {...footerProps}
        error={isUsual ? null : error}
      />
    </Form>
  )
}

export function ShiftTimesPage() {
  return (
    <ShiftFormPage title="Change working hours">
      {(shift) => <ShiftTimesForm shift={shift} />}
    </ShiftFormPage>
  )
}

function ShiftTimesForm({ shift }: { shift: Shift }) {
  const { error, save, formProps, footerProps } = useSettingsForm(
    shiftPath(shift.id)
  )

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const effectiveFrom = readText(form, "effectiveFrom")
    const values = { effectiveFrom, ...readTimes(form) }
    save({ type: "setTimes", id: shift.id, values })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title={shift.name}>
        <div className="sm:col-span-2">
          <FormField
            id="effectiveFrom"
            label="From"
            help="Can be in the future. For Ramadan, add one entry for its first day and one for the day after it."
            problem={fieldProblem(error, "effectiveFrom", "Choose a date.")}
          >
            <Input
              id="effectiveFrom"
              name="effectiveFrom"
              type="date"
              required
            />
          </FormField>
        </div>
        <TimesFields error={error} times={timesOn(shift, officeToday())} />
      </FormSection>
      <FormFooter label="Save working hours" {...footerProps} />
    </Form>
  )
}

export function AttendanceOfficePage() {
  return (
    <FormPage title="Whole office">
      {(settings) => <OfficeForm {...settings} />}
    </FormPage>
  )
}

function OfficeForm({ shifts, usualShiftId, startsOn }: AttendanceSettings) {
  const { error, save, formProps, footerProps } = useSettingsForm(settingsPath)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    save({
      type: "changeOffice",
      values: {
        usualShiftId: readText(form, "usualShiftId"),
        startsOn: readText(form, "startsOn"),
      },
    })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Whole office">
        <FormField
          id="usualShiftId"
          label="Usual shift"
          help="For everyone without a shift of their own, also on past days."
          problem={fieldProblem(error, "usualShiftId", "Choose a shift.")}
        >
          <SearchSelect
            id="usualShiftId"
            placeholder="Search shifts"
            options={shiftOptions(shifts)}
            defaultValue={usualShiftId}
            required
          />
        </FormField>
        <FormField
          id="startsOn"
          label="Attendance is counted from"
          help="Nobody is marked absent before this day. After choosing an earlier one, restart the attendance device, so it sends its older punches."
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
