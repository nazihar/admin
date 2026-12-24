import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router"

import { ImportProblems, ImportSteps } from "@/components/import-steps"
import { LoadProblem } from "@/components/load-problem"
import { SettingsBreadcrumb } from "@/components/settings-breadcrumb"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { getBalanceSheet, importBalances, Refused, useIsHr } from "@/lib/api"
import { download, makeExcel, readExcel } from "@/lib/excel"
import {
  balanceRows,
  describeBalanceProblem,
  readBalances,
} from "@/lib/leave-file"
import { cn } from "@/lib/utils"
import { mostImported } from "../../shared/import-result"
import type {
  LeaveBalanceSheet,
  LeaveImportResult,
} from "../../shared/leave-import"

type Checked = ReturnType<typeof readBalances> & {
  types: LeaveBalanceSheet["types"]
  result: LeaveImportResult
}

async function downloadBalances() {
  const rows = balanceRows(await getBalanceSheet())
  const blob = await makeExcel([
    {
      sheet: "Leave balances",
      widths: rows[0].map((_, index) => (index === 1 ? 32 : 16)),
      rows,
    },
  ])
  download(blob, "leave-balances.xlsx")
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
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [checked, setChecked] = useState<Checked | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  if (!isHr) {
    return (
      <LoadProblem
        error={new Refused({ error: "not_allowed" })}
        retry={() => queryClient.invalidateQueries()}
      />
    )
  }

  async function run(work: () => Promise<void>) {
    setIsBusy(true)
    setProblem(null)
    try {
      await work()
    } catch {
      setProblem("That didn't work. Check your connection, then try again.")
    } finally {
      setIsBusy(false)
    }
  }

  const choose = (file: File | undefined) =>
    run(async () => {
      setChecked(null)
      if (!file) return
      const answer = await check(file)
      if (typeof answer === "string") setProblem(answer)
      else setChecked(answer)
    })

  const save = (content: Checked) =>
    run(async () => {
      const result = await importBalances({
        people: content.people,
        save: true,
      })
      if (result.saved) {
        await queryClient.invalidateQueries()
        void navigate("/settings/leave")
      } else {
        // Someone else changed a balance a moment ago.
        setChecked({ ...content, result })
      }
    })

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <SettingsBreadcrumb parent="leave" page="Import balances" />
      <ImportSteps
        template="It lists everyone with the days they have left now. Write the right number of days, and leave a cell empty to keep it as it is."
        file="It is checked first. Nothing changes until you choose Save."
        problem={problem}
        isBusy={isBusy}
        onDownload={() => void run(downloadBalances)}
        onChoose={(file) => void choose(file)}
      />
      {checked && (
        <CheckResult
          checked={checked}
          isBusy={isBusy}
          onSave={() => void save(checked)}
        />
      )}
    </div>
  )
}

const count = (number: number, one: string, many: string) =>
  `${number} ${number === 1 ? one : many}`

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
  const isReady = problems.length === 0
  const inFile = `${count(people.length, "person", "people")} in the file`

  return (
    <Card role="group" aria-label="Result">
      <CardHeader className="border-b">
        <CardTitle>
          {isReady ? "3. Check and save" : "Correct these in Excel first"}
        </CardTitle>
        <CardDescription role="status">
          {inFile},{" "}
          {isReady
            ? count(changes, "balance changes", "balances change")
            : count(problems.length, "problem", "problems")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <ImportProblems
          problems={problems.map((problem) =>
            describeBalanceProblem(problem, rows, types)
          )}
        />
        {ignoredHeaders.length > 0 && (
          <p className="break-words">
            <span className="font-medium">Columns left out:</span>{" "}
            {ignoredHeaders.join(", ")}
          </p>
        )}
        {isReady && (
          <p className="text-muted-foreground">
            {changes > 0
              ? "Everyone sees the change in their own leave history."
              : "The balances in this file are already saved."}
          </p>
        )}
      </CardContent>
      {isReady && changes > 0 && (
        <CardFooter className="justify-end gap-2">
          <Link
            to="/settings/leave"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Cancel
          </Link>
          <Button disabled={isBusy} onClick={onSave}>
            Save {count(changes, "balance", "balances")}
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}
