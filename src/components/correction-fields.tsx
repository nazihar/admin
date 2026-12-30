import { useState, type ComponentProps } from "react"

import { DateInput } from "@/components/date-input"
import { FormField } from "@/components/form-field"
import { FormSection } from "@/components/form-section"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { fieldProblem } from "@/lib/api"
import { correctionLabels } from "@/lib/labels"
import type { CorrectionKind } from "../../shared/requests"
import { officeToday } from "../../shared/today"

/** What to write as the reason, for each kind. */
const reasonHints: Record<CorrectionKind, string> = {
  times: "Why the times need to change",
  home: "Why work from home is needed",
  visit: "Where the visit is, and what it is for",
}

const kindItems = Object.entries(correctionLabels).map(([value, label]) => ({
  value: value as CorrectionKind,
  label,
}))

const lengthItems = [
  { value: "whole", label: "Whole day" },
  { value: "part", label: "Part of the day" },
]

/** What changes on a day, and why. */
export function CorrectionFields({
  kind,
  onKindChange,
  error,
  firstDay,
  lastDay,
  dayHelp,
  dayProblem,
  dayInput,
  readers,
}: {
  kind: CorrectionKind
  /** Left out when the kind was chosen before. */
  onKindChange?: (kind: CorrectionKind) => void
  error: Error | null
  firstDay: string
  lastDay: string
  dayHelp: string
  /** Takes the place of the usual words about a wrong day. */
  dayProblem?: string
  dayInput: Pick<
    ComponentProps<typeof DateInput>,
    "defaultValue" | "value" | "onChange"
  >
  /** Who can read the reason besides HR. */
  readers: string
}) {
  const isElsewhere = kind !== "times"
  const [length, setLength] = useState("whole")
  const isPart = isElsewhere && length === "part"
  const canLast = isElsewhere && !isPart
  const [day, setDay] = useState(dayInput.value ?? dayInput.defaultValue)
  const canStayOpen = kind === "times" && day === officeToday()

  return (
    <FormSection title="Change">
      {onKindChange && (
        <FormField id="kind" label="What should change?">
          <Select
            items={kindItems}
            value={kind}
            onValueChange={(value) => value && onKindChange(value)}
          >
            <SelectTrigger id="kind" className="w-full">
              <SelectValue />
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
      )}
      {isElsewhere && (
        <FormField
          id="length"
          label="How much of the day?"
          help={
            isPart
              ? "Enter only the time outside the office. Punches count by themselves."
              : undefined
          }
        >
          <Select
            items={lengthItems}
            value={length}
            onValueChange={(value) => value && setLength(value)}
          >
            <SelectTrigger id="length" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {lengthItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      )}
      <FormField
        id="date"
        label={canLast ? "First day" : "Day"}
        help={dayHelp}
        problem={
          dayProblem ??
          fieldProblem(
            error,
            "date",
            "Choose a day when attendance was counted."
          )
        }
      >
        <DateInput
          id="date"
          name="date"
          min={firstDay}
          max={lastDay}
          {...dayInput}
          onChange={(event) => {
            setDay(event.target.value)
            dayInput.onChange?.(event)
          }}
          required
        />
      </FormField>
      {canLast ? (
        <FormField
          id="endsOn"
          label="Last day (optional)"
          help="Leave it empty for one day."
          problem={fieldProblem(
            error,
            "endsOn",
            "Choose a day after the first one, but not too far ahead."
          )}
        >
          <DateInput id="endsOn" name="endsOn" min={firstDay} max={lastDay} />
        </FormField>
      ) : (
        <>
          <FormField id="startedAt" label={isPart ? "From" : "Started at"}>
            <Input id="startedAt" name="startedAt" type="time" required />
          </FormField>
          <FormField
            id="endedAt"
            label={
              isPart
                ? "To"
                : canStayOpen
                  ? "Finished at (optional)"
                  : "Finished at"
            }
            help={
              canStayOpen
                ? "Leave it empty while the day isn't over. The last punch counts."
                : undefined
            }
            problem={fieldProblem(
              error,
              "endedAt",
              "Choose a time after the start."
            )}
          >
            <Input
              id="endedAt"
              name="endedAt"
              type="time"
              required={!canStayOpen}
            />
          </FormField>
        </>
      )}
      <div className="sm:col-span-2">
        <FormField
          id="note"
          label="Reason"
          help={`${readers} and HR can read this.`}
          problem={fieldProblem(error, "note", "Enter a reason.")}
        >
          <Input
            id="note"
            name="note"
            placeholder={reasonHints[kind]}
            maxLength={500}
            autoComplete="off"
            required
          />
        </FormField>
      </div>
    </FormSection>
  )
}
