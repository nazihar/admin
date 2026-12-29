import { useQueryClient } from "@tanstack/react-query"

import { ImportResult, ImportSteps } from "@/components/import-steps"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { useFileImport } from "@/hooks/use-file-import"
import { importEquipment, Refused, useManagesEquipment } from "@/lib/api"
import {
  equipmentColumns as columns,
  equipmentProblemWords,
} from "@/lib/equipment-file"
import { downloadTemplate, readExcel } from "@/lib/excel"
import { formatCount } from "@/lib/format"
import { describeProblem, readRows } from "@/lib/import-file"
import type { EquipmentImportResult } from "../../shared/equipment-file"
import { mostImported } from "../../shared/import-result"

type Checked = ReturnType<typeof readRows> & { result: EquipmentImportResult }

/** Checks the file in the browser first, so a wrong file is never sent. */
async function check(file: File): Promise<Checked | string> {
  const sheet = await readExcel(file).catch(() => null)
  if (!sheet) return "This file can't be opened. Save it in Excel as .xlsx."

  const content = readRows(sheet, columns)
  if (content.missingHeaders.length > 0) {
    return `These columns are missing: ${content.missingHeaders.join(", ")}.`
  }
  const { length } = content.values
  if (length === 0) return "There is no equipment in this file yet."
  if (length > mostImported) {
    return `This file has ${length} items. Import at most ${mostImported} at a time.`
  }
  return {
    ...content,
    result: await importEquipment({ equipment: content.values, save: false }),
  }
}

export function ImportEquipmentPage() {
  const canManage = useManagesEquipment()
  const queryClient = useQueryClient()
  const { checked, steps, download, save } = useFileImport({
    check,
    doneTo: "/equipment",
  })

  if (!canManage) {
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
        parents={[{ to: "/equipment", label: "Equipment" }]}
        page="Import"
        title="Import equipment"
      />
      <ImportSteps
        template="One row for each thing. The second sheet explains the columns."
        file="It is checked first. Nothing is added until you choose Import."
        {...steps}
        onDownload={() =>
          download(() =>
            downloadTemplate("Equipment", columns, "equipment-template.xlsx")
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
              const result = await importEquipment({
                equipment: values,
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
  const { problems, newTypes } = result
  const count = formatCount(values.length, "item", "items")
  const isGiven = values.some(({ holderNumber }) => holderNumber !== undefined)

  return (
    <ImportResult
      title="Check and import"
      about={`${count} in the file`}
      problems={problems.map((problem) =>
        describeProblem(problem, rows, columns, equipmentProblemWords)
      )}
      ignoredHeaders={ignoredHeaders}
      isBusy={isBusy}
      save={{
        label: `Import ${count}`,
        waiting: "Importing…",
        cancelTo: "/equipment",
        onSave,
      }}
    >
      {newTypes.length > 0 && (
        <p className="break-words">
          <span className="font-medium">New types:</span> {newTypes.join(", ")}.
          Check them for spelling mistakes. They are added to your list.
        </p>
      )}
      <p className="text-muted-foreground">
        {isGiven
          ? "People see what is recorded in their name, and are told about it under the bell."
          : "Nobody is named in this file, so nothing is given to anyone."}
      </p>
    </ImportResult>
  )
}
