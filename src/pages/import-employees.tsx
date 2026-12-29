import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { DetailsSkeleton, FormSkeleton, Loading } from "@/components/skeletons"
import { PageHeader } from "@/components/page-header"
import { CheckField } from "@/components/check-field"
import {
  ImportResult as ImportResultCard,
  ImportSteps,
} from "@/components/import-steps"
import { LoadProblem } from "@/components/load-problem"
import { useFileImport } from "@/hooks/use-file-import"
import { customFieldsQuery, importEmployees, Refused, useIsHr } from "@/lib/api"
import { downloadTemplate, readExcel } from "@/lib/excel"
import { formatCount } from "@/lib/format"
import { columnsWith, describeProblem, readPeople } from "@/lib/import-file"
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
  const queryClient = useQueryClient()
  const customFields = useQuery({ ...customFieldsQuery, enabled: isHr })
  const columns = columnsWith(customFields.data ?? [])
  const { checked, steps, download, save } = useFileImport({
    check: (file) => check(file, columns),
    doneTo: "/employees",
  })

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

  const add = ({ people, ...content }: Checked, giveLogins: boolean) =>
    save(async () => {
      const result = await importEmployees({ people, save: true, giveLogins })
      return result.added ? null : { ...content, people, result }
    })

  return (
    <div className="flex flex-col gap-4">
      <ImportSteps
        template="One row for each person. The second sheet explains the columns."
        file="It is checked first. Nobody is added until you choose Import."
        {...steps}
        onDownload={() =>
          download(() =>
            downloadTemplate("Employees", columns, "employees-template.xlsx")
          )
        }
      />

      {checked && (
        <CheckResult
          checked={checked}
          columns={columns}
          isBusy={steps.isBusy}
          onSave={(giveLogins) => add(checked, giveLogins)}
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

  const count = formatCount(people.length, "person", "people")

  return (
    <ImportResultCard
      title="Check and import"
      about={`${count} in the file`}
      problems={problems.map((problem) =>
        describeProblem(problem, rows, columns)
      )}
      ignoredHeaders={ignoredHeaders}
      isBusy={isBusy}
      save={{
        label: `Import ${count}`,
        waiting: "Importing…",
        cancelTo: "/employees",
        onSave: () => onSave(giveLogins),
      }}
    >
      {jobListNames
        .filter((list) => newNames[list].length > 0)
        .map((list) => (
          <p key={list} className="break-words">
            <span className="font-medium">{newNameLabels[list]}:</span>{" "}
            {newNames[list].join(", ")}
          </p>
        ))}
      <p className="text-muted-foreground">
        Check new names for spelling mistakes. They are added to your lists.
      </p>
      <CheckField
        id="giveLogins"
        label="Give logins"
        help="They sign in with their company email and choose their own password. Untick this if the emails don't work yet. An admin can give the logins later in Users."
        checked={giveLogins}
        onChange={setGiveLogins}
      />
      {giveLogins && existingLogins.length > 0 && (
        <p className="break-words">
          <span className="font-medium">Already have a login:</span>{" "}
          {existingLogins.join(", ")}. Ask an admin to connect{" "}
          {existingLogins.length === 1 ? "it" : "them"} in Users.
        </p>
      )}
    </ImportResultCard>
  )
}
