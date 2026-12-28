import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router"

import { DetailsSkeleton, FormSkeleton, Loading } from "@/components/skeletons"
import { PageHeader } from "@/components/page-header"
import { CheckField } from "@/components/check-field"
import { ImportProblems, ImportSteps } from "@/components/import-steps"
import { LoadProblem } from "@/components/load-problem"
import { WaitingButton } from "@/components/waiting-button"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { customFieldsQuery, importEmployees, Refused, useIsHr } from "@/lib/api"
import { downloadTemplate, readExcel } from "@/lib/excel"
import { columnsWith, describeProblem, readPeople } from "@/lib/import-file"
import { cn } from "@/lib/utils"
import { mostImported, type ImportResult } from "../../shared/import-result"
import { jobListNames, type JobListName } from "../../shared/lists"

const newNameLabels: Record<JobListName, string> = {
  departments: "New departments",
  designations: "New designations",
  locations: "New locations",
}

type Columns = ReturnType<typeof columnsWith>
type Checked = ReturnType<typeof readPeople> & { result: ImportResult }

/** Checks the file in the browser first, so a wrong file is never sent. */
async function check(file: File, columns: Columns): Promise<Checked | string> {
  const sheet = await readExcel(file).catch(() => null)
  if (!sheet) return "This file can't be opened. Save it in Excel as .xlsx."

  const content = readPeople(sheet, columns)
  if (content.missingHeaders.length > 0) {
    return `These columns are missing: ${content.missingHeaders.join(", ")}.`
  }
  if (content.people.length === 0) return "There is nobody in this file yet."
  if (content.people.length > mostImported) {
    return `This file has ${content.people.length} people. Import at most ${mostImported} at a time.`
  }
  return {
    ...content,
    result: await importEmployees({ people: content.people, save: false }),
  }
}

export function ImportEmployeesPage() {
  return (
    <>
      <PageHeader
        parents={[{ to: "/employees", label: "Employees" }]}
        page="Import"
        title="Import employees"
      />
      <Import />
    </>
  )
}

function Import() {
  const isHr = useIsHr()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const customFields = useQuery({ ...customFieldsQuery, enabled: isHr })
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

  if (customFields.error) {
    return (
      <LoadProblem error={customFields.error} retry={customFields.refetch} />
    )
  }
  if (!customFields.data) {
    return (
      <Loading>
        <DetailsSkeleton title="1. Fill in the template" rows={1} />
        <FormSkeleton title="2. Choose your file" fields={1} />
      </Loading>
    )
  }
  const columns = columnsWith(customFields.data)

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
      const answer = await check(file, columns)
      if (typeof answer === "string") setProblem(answer)
      else setChecked(answer)
    })

  const save = ({ people, ...content }: Checked, giveLogins: boolean) =>
    run(async () => {
      const result = await importEmployees({ people, save: true, giveLogins })
      if (result.added) {
        await queryClient.invalidateQueries()
        void navigate("/employees")
      } else {
        // Someone else added a person with the same number a moment ago.
        setChecked({ ...content, people, result })
      }
    })

  return (
    <div className="flex flex-col gap-4">
      <ImportSteps
        template="One row for each person. The second sheet explains the columns."
        file="It is checked first. Nobody is added until you choose Import."
        problem={problem}
        isBusy={isBusy}
        onDownload={() => void run(() => downloadTemplate(columns))}
        onChoose={(file) => void choose(file)}
      />

      {checked && (
        <CheckResult
          checked={checked}
          columns={columns}
          isBusy={isBusy}
          onSave={(giveLogins) => void save(checked, giveLogins)}
        />
      )}
    </div>
  )
}

function CheckResult({
  checked,
  columns,
  isBusy,
  onSave,
}: {
  checked: Checked
  columns: Columns
  isBusy: boolean
  onSave: (giveLogins: boolean) => void
}) {
  const { people, rows, ignoredHeaders, result } = checked
  const { problems, newNames, existingLogins } = result
  const [giveLogins, setGiveLogins] = useState(true)
  const isReady = problems.length === 0

  return (
    <Card role="group" aria-label="Result">
      <CardHeader className="border-b">
        <CardTitle>
          {isReady ? "3. Check and import" : "Correct these in Excel first"}
        </CardTitle>
        <CardDescription role="status">
          {people.length} {people.length === 1 ? "person" : "people"} in the
          file
          {!isReady &&
            `, ${problems.length} ${problems.length === 1 ? "problem" : "problems"}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <ImportProblems
          problems={problems.map((problem) =>
            describeProblem(problem, rows, columns)
          )}
        />
        {ignoredHeaders.length > 0 && (
          <p className="break-words">
            <span className="font-medium">Columns left out:</span>{" "}
            {ignoredHeaders.join(", ")}
          </p>
        )}
        {jobListNames
          .filter((list) => newNames[list].length > 0)
          .map((list) => (
            <p key={list} className="break-words">
              <span className="font-medium">{newNameLabels[list]}:</span>{" "}
              {newNames[list].join(", ")}
            </p>
          ))}
        {isReady && (
          <p className="text-muted-foreground">
            Check new names for spelling mistakes. They are added to your lists.
          </p>
        )}
        {isReady && (
          <CheckField
            id="giveLogins"
            label="Give logins"
            help="They sign in with their company email and choose their own password. Untick this if the emails don't work yet. An admin can give the logins later in Users."
            checked={giveLogins}
            onChange={setGiveLogins}
          />
        )}
        {isReady && giveLogins && existingLogins.length > 0 && (
          <p className="break-words">
            <span className="font-medium">Already have a login:</span>{" "}
            {existingLogins.join(", ")}. Ask an admin to connect{" "}
            {existingLogins.length === 1 ? "it" : "them"} in Users.
          </p>
        )}
      </CardContent>
      {isReady && (
        <CardFooter className="justify-end gap-2">
          <Link
            to="/employees"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Cancel
          </Link>
          <WaitingButton
            waiting="Importing…"
            isWaiting={isBusy}
            onClick={() => onSave(giveLogins)}
          >
            Import {people.length} {people.length === 1 ? "person" : "people"}
          </WaitingButton>
        </CardFooter>
      )}
    </Card>
  )
}
