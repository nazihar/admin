import type { ComponentProps } from "react"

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

/** An example of a reason, for each kind. */
const reasonExamples: Record<CorrectionKind, string> = {
  times: "Such as: Forgot to punch out",
  home: "Such as: Waiting for a repair at home",
  visit: "Such as: Meeting at a client's office",
}

const kindItems = Object.entries(correctionLabels).map(([value, label]) => ({
  value: value as CorrectionKind,
  label,
}))

/** What changes on a day, and why. For one person or for many. */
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
  isForOthers,
  isOneDay = false,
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
    ComponentProps<typeof Input>,
    "defaultValue" | "value" | "onChange"
  >
  /** Who can read the reason besides HR. */
  readers: string
  isForOthers: boolean
  /** Leaves out the last day, which only work outside the office can have. */
  isOneDay?: boolean
}) {
  const canLast = kind !== "times" && !isOneDay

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
        <Input
          id="date"
          name="date"
          type="date"
          min={firstDay}
          max={lastDay}
          {...dayInput}
          required
        />
      </FormField>
      {canLast && (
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
          <Input
            id="endsOn"
            name="endsOn"
            type="date"
            min={firstDay}
            max={lastDay}
          />
        </FormField>
      )}
      {kind === "times" && (
        <>
          <FormField id="startedAt" label="Started at">
            <Input id="startedAt" name="startedAt" type="time" required />
          </FormField>
          <FormField
            id="endedAt"
            label="Finished at"
            problem={fieldProblem(
              error,
              "endedAt",
              "Choose a time after the start."
            )}
          >
            <Input id="endedAt" name="endedAt" type="time" required />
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
            placeholder={
              isForOthers && kind === "times"
                ? "Such as: The device was off"
                : reasonExamples[kind]
            }
            maxLength={500}
            autoComplete="off"
            required
          />
        </FormField>
      </div>
    </FormSection>
  )
}
