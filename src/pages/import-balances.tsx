import { useQueryClient } from "@tanstack/react-query"

import { ImportResult, ImportSteps } from "@/components/import-steps"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { useFileImport } from "@/hooks/use-file-import"
import {
  exportBalances,
  getBalanceSheet,
  importBalances,
  Refused,
  useIsHr,
} from "@/lib/api"
import { readExcel } from "@/lib/excel"
import { formatCount } from "@/lib/format"
import {
  describeBalanceProblem,
  downloadBalances,
  readBalances,
} from "@/lib/leave-file"
import { mostImported } from "../../shared/import-result"
import type {
  LeaveBalanceSheet,
  LeaveImportResult,
} from "../../shared/leave-import"

const page = "/leave/team"

type Checked = ReturnType<typeof readBalances> & {
  types: LeaveBalanceSheet["types"]
  result: LeaveImportResult
}

/** Checks the file in the browser first, so a wrong file is never sent. */
async function check(file: File): Promise<Checked | string> {
  const sheet = await readExcel(file).catch(() => null)
  if (!sheet) return "This file can't be opened. Save it in Excel as .xlsx."

  const { types } = await getBalanceSheet()
  const content = readBalances(sheet, types)
  if (!content.hasColumns) {
    return "This file needs the Employee ID column and at least one leave type from the template."
  }
  if (content.people.length === 0) return "There is nobody in this file yet."
  if (content.people.length > mostImported) {
    return `This file has ${content.people.length} people. Import at most ${mostImported} at a time.`
  }
  return {
    ...content,
    types,
    result: await importBalances({ people: content.people, save: false }),
  }
}

export function ImportBalancesPage() {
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
        parents={[{ to: page, label: "Leave" }]}
        page="Import"
        title="Import leave balances"
      />
      <ImportSteps
        template="It lists everyone with the days they have left now. Write the right number of days, and leave a cell empty to keep it as it is."
        file="It is checked first. Nothing changes until you choose Save."
        {...steps}
        onDownload={() =>
          download(async () => downloadBalances(await exportBalances(null)))
        }
      />
      {checked && (
        <CheckResult
          checked={checked}
          isBusy={steps.isBusy}
          onSave={() =>
            save(async () => {
              const { people } = checked
              const result = await importBalances({ people, save: true })
              return result.saved ? null : { ...checked, result }
            })
          }
        />
      )}
    </div>
  )
}

function CheckResult({
  checked: { people, rows, types, ignoredHeaders, result },
  isBusy,
  onSave,
}: {
  checked: Checked
  isBusy: boolean
  onSave: () => void
}) {
  const { problems, changes } = result
  const inFile = `${formatCount(people.length, "person", "people")} in the file`

  return (
    <ImportResult
      title="Check and save"
      about={
        problems.length > 0
          ? inFile
          : `${inFile}, ${formatCount(changes, "balance changes", "balances change")}`
      }
      problems={problems.map((problem) =>
        describeBalanceProblem(problem, rows, types)
      )}
      ignoredHeaders={ignoredHeaders}
      isBusy={isBusy}
      save={
        changes > 0
          ? {
              label: `Save ${formatCount(changes, "balance", "balances")}`,
              cancelTo: page,
              onSave,
            }
          : undefined
      }
    >
      <p className="text-muted-foreground">
        {changes > 0
          ? "Everyone sees the change in their own leave history."
          : "The balances in this file are already saved."}
      </p>
    </ImportResult>
  )
}
