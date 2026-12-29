import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"

import { DateInput } from "@/components/date-input"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { SearchSelect } from "@/components/search-select"
import { Input } from "@/components/ui/input"
import { attendanceSettingsQuery, fieldProblem } from "@/lib/api"
import { shiftOptions } from "@/lib/shifts"
import { readText, useRecordForm } from "@/lib/record-form"
import { entryOn } from "../../shared/attendance-settings"
import type { EmployeeRecord } from "../../shared/employees"
import { officeToday } from "../../shared/today"

/** The device number and the shift, which only HR sees and changes. */
export function AttendanceSetupForm({ record }: { record: EmployeeRecord }) {
  const { error, save, formProps, footerProps } = useRecordForm(record)
  const settings = useQuery(attendanceSettingsQuery)
  const setup = record.attendanceSetup
  const savedNumber = setup?.deviceNumber ?? ""
  const [number, setNumber] = useState(savedNumber)
  const [keepPunches, setKeepPunches] = useState(true)
  const [doesntPunch, setDoesntPunch] = useState<boolean | null>(null)
  const [needsDate, setNeedsDate] = useState(false)

  if (settings.error) {
    return <LoadProblem error={settings.error} retry={settings.refetch} />
  }
  if (!settings.data || !setup) {
    return (
      <Loading>
        <FormSkeleton title="Attendance device" fields={2} />
        <FormSkeleton title="Shift" fields={2} />
      </Loading>
    )
  }
  const { shifts, usualShiftId } = settings.data
  const today = officeToday()
  const { joiningDate } = record.job
  const firstDay = joiningDate > today ? joiningDate : today
  const currentShift = entryOn(setup.shifts, firstDay)?.shiftId ?? usualShiftId
  const didntPunch = !(entryOn(setup.deviceUse, firstDay)?.usesDevice ?? true)
  const isUseChanged = doesntPunch !== null && doesntPunch !== didntPunch
  // Someone who never used the device shouldn't be absent on earlier days.
  const { startsOn } = settings.data
  const useFrom =
    setup.deviceUse.length > 0
      ? firstDay
      : startsOn < joiningDate
        ? joiningDate
        : startsOn

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const id = readText(form, "shift")
    const effectiveFrom = readText(form, "effectiveFrom")
    if (id !== currentShift && !effectiveFrom) {
      setNeedsDate(true)
      return
    }
    save({
      type: "attendance",
      setup: {
        deviceNumber: number.trim() || null,
        keepPunches,
        ...(isUseChanged && {
          deviceUse: {
            usesDevice: !doesntPunch,
            effectiveFrom: readText(form, "deviceUseFrom"),
          },
        }),
        ...(effectiveFrom && { shift: { id, effectiveFrom } }),
      },
    })
  }

  return (
    <Form
      {...formProps}
      onChange={() => {
        formProps.onChange()
        setNeedsDate(false)
      }}
      onSubmit={handleSubmit}
    >
      <FormSection title="Attendance device">
        <FormField
          id="deviceNumber"
          label="Device number"
          help="The person's user ID on the attendance device."
          problem={fieldProblem(
            error,
            "deviceNumber",
            "Enter letters and digits that nobody else has."
          )}
        >
          <Input
            id="deviceNumber"
            name="deviceNumber"
            placeholder="Such as 12"
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            maxLength={24}
            autoComplete="off"
          />
        </FormField>
        {savedNumber !== "" && number.trim() !== savedNumber && (
          <CheckField
            id="keepPunches"
            label={`Punches with number ${savedNumber} stay with this person`}
            help="Clear this if the number was a mistake."
            checked={keepPunches}
            onChange={setKeepPunches}
          />
        )}
        <CheckField
          id="doesntPunch"
          label="Doesn't use the attendance device"
          help="Working days then count as present, unless they are on leave."
          checked={doesntPunch ?? didntPunch}
          onChange={setDoesntPunch}
        />
        {isUseChanged && (
          <FormField
            id="deviceUseFrom"
            label={doesntPunch ? "Doesn't use it from" : "Uses it from"}
            problem={fieldProblem(
              error,
              "deviceUseFrom",
              "Choose a date after they joined."
            )}
          >
            <DateInput
              id="deviceUseFrom"
              name="deviceUseFrom"
              min={joiningDate}
              defaultValue={useFrom}
              required
            />
          </FormField>
        )}
      </FormSection>
      <FormSection title="Shift">
        <FormField
          id="shift"
          label="Shift"
          problem={fieldProblem(error, "shift", "Choose a shift in use.")}
        >
          <SearchSelect
            id="shift"
            placeholder="Search shifts"
            options={shiftOptions(shifts, currentShift)}
            defaultValue={currentShift}
            required
          />
        </FormField>
        <FormField
          id="effectiveFrom"
          label="Has this shift from"
          help="Leave empty to keep the shift as it is."
          problem={
            needsDate
              ? "Choose the day the new shift starts."
              : fieldProblem(
                  error,
                  "effectiveFrom",
                  "Choose a date after they joined."
                )
          }
        >
          <DateInput
            id="effectiveFrom"
            name="effectiveFrom"
            min={joiningDate}
          />
        </FormField>
      </FormSection>
      <FormFooter label="Save changes" {...footerProps} />
    </Form>
  )
}
