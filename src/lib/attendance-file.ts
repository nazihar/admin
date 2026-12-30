import type { AttendanceReportPart } from "../../shared/attendance"
import { describePart, statusOf } from "./attendance-words"
import { weekdays } from "./format"
import { statuses } from "./status"

type People = AttendanceReportPart["people"]

/** Hours with two decimals, which Excel can add up. */
const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100

/** Minutes worked in all of these days. */
export const workedMinutes = ({ days }: People[number]) =>
  days.reduce((sum, { minutes }) => sum + (minutes ?? 0), 0)

/** One sheet with the totals, and one with every day to check them. */
export function reportSheets(people: People) {
  return [
    {
      sheet: "Totals",
      widths: [14, 32, 12, 12, 12, 16, 12, 12],
      rows: [
        [
          "Employee ID",
          "Full name",
          "Present",
          "Absent",
          "On leave",
          "Punch missing",
          "Times late",
          "Hours",
        ],
        ...people.map((person) => {
          const { employee, totals } = person
          return [
            employee.code,
            employee.fullName,
            totals.present,
            totals.absent,
            totals.leave,
            totals.missing,
            totals.late,
            hours(workedMinutes(person)),
          ]
        }),
      ],
    },
    {
      sheet: "Days",
      widths: [14, 32, 14, 14, 18, 24, 10, 10, 36, 10, 14],
      rows: [
        [
          "Employee ID",
          "Full name",
          "Date",
          "Weekday",
          "Status",
          "Leave or holiday",
          "First",
          "Last",
          "Outside the office",
          "Hours",
          "Minutes late",
        ],
        ...people.flatMap(({ employee, days }) =>
          days
            .toReversed()
            .map((day) => [
              employee.code,
              employee.fullName,
              day.date,
              weekdays[new Date(day.date).getUTCDay()],
              statuses[statusOf(day)].label,
              day.leave
                ? [day.leave.typeName, day.leave.halfDay]
                    .filter(Boolean)
                    .join(", ")
                : (day.holiday ?? ""),
              day.firstAt ?? "",
              day.lastAt ?? "",
              day.parts.map(describePart).join(", "),
              day.minutes === null ? "" : hours(day.minutes),
              day.lateMinutes ?? "",
            ])
        ),
      ],
    },
  ]
}
