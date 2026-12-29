import { useQueryClient } from "@tanstack/react-query"

import { ImportResult, ImportSteps } from "@/components/import-steps"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { useFileImport } from "@/hooks/use-file-import"
import { importHolidays, Refused, useIsHr } from "@/lib/api"
import { downloadTemplate, readExcel } from "@/lib/excel"
import { formatCount, formatLeave } from "@/lib/format"
import {
  holidayColumns as columns,
  holidayProblemWords,
} from "@/lib/holiday-file"
import { describeProblem, readRows } from "@/lib/import-file"
import type { HolidayImportResult } from "../../shared/holiday-import"

const page = "/leave?tab=holidays"
const mostHolidays = 100

type Checked = ReturnType<typeof readRows> & { result: HolidayImportResult }

/** Checks the file in the browser first, so a wrong file is never sent. */
async function check(file: File): Promise<Checked | string> {
  const sheet = await readExcel(file).catch(() => null)
  if (!sheet) return "This file can't be opened. Save it in Excel as .xlsx."

  const content = readRows(sheet, columns)
  if (content.missingHeaders.length > 0) {
    return `These columns are missing: ${content.missingHeaders.join(", ")}.`
  }
  const { length } = content.values
  if (length === 0) return "There are no holidays in this file yet."
  if (length > mostHolidays) {
    return `This file has ${length} holidays. Import at most ${mostHolidays} at a time.`
  }
  return {
    ...content,
    result: await importHolidays({ holidays: content.values, save: false }),
  }
}

/** A whole year of holidays at once, such as from the government's list. */
export function ImportHolidaysPage() {
  const isHr = useIsHr()
  const queryClient = useQueryClient()
  const { checked, steps, download, save } = useFileImport({
    check,
    doneTo: page,
  })

  if (!isHr) {
    return (
      <LoadProblem
        error={new Refused({ error: "not_allowed" })}
        retry={() => queryClient.invalidateQueries()}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        parents={[{ to: page, label: "My leave" }]}
        page="Import"
        title="Import holidays"
      />
      <ImportSteps
        template="One row for each holiday, with its first and last day. The second sheet explains the columns."
        file="It is checked first. Nothing is added until you choose Import."
        {...steps}
        onDownload={() =>
          download(() =>
            downloadTemplate("Holidays", columns, "holidays-template.xlsx")
          )
        }
      />
      {checked && (
        <CheckResult
          checked={checked}
          isBusy={steps.isBusy}
          onSave={() =>
            save(async () => {
              const { values } = checked
              const result = await importHolidays({
                holidays: values,
                save: true,
              })
              return result.added ? null : { ...checked, result }
            })
          }
        />
      )}
    </div>
  )
}

function CheckResult({
  checked: { values, rows, ignoredHeaders, result },
  isBusy,
  onSave,
}: {
  checked: Checked
  isBusy: boolean
  onSave: () => void
}) {
  const count = formatCount(values.length, "holiday", "holidays")
  // Until the file is right, a day in it can be anything.
  const readable = result.problems.length === 0 ? values : []
  return (
    <ImportResult
      title="Check and import"
      about={`${count} in the file`}
      problems={result.problems.map((problem) =>
        describeProblem(problem, rows, columns, holidayProblemWords)
      )}
      ignoredHeaders={ignoredHeaders}
      isBusy={isBusy}
      save={{
        label: `Import ${count}`,
        waiting: "Importing…",
        cancelTo: page,
        onSave,
      }}
    >
      <ul className="flex flex-col gap-1">
        {readable.map(({ name, startsOn, endsOn }, index) => (
          <li key={rows[index]} className="break-words">
            <span className="font-medium">{String(name)}:</span>{" "}
            {formatLeave({
              startsOn: String(startsOn),
              endsOn: String(endsOn ?? startsOn),
              halfDay: null,
            })}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        People who are on leave on one of these days get the day back.
      </p>
    </ImportResult>
  )
}
