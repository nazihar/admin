import { Form } from "@/components/form"
import { useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"

import { Modal } from "@/components/modal"
import { FormButtons } from "@/components/form-footer"
import { LoadProblem } from "@/components/load-problem"
import { WaitingButton } from "@/components/waiting-button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { exportEmployees, Refused, useIsHr } from "@/lib/api"
import { download, makeExcel } from "@/lib/excel"
import { exportRows } from "@/lib/export-file"
import { exportExtras, type ExportExtra } from "../../shared/export"
import { officeToday } from "../../shared/today"

const extraWords: Record<ExportExtra, { label: string; help: string }> = {
  left: { label: "People who have left", help: "Adds them as extra rows." },
  personalContact: {
    label: "Personal contact",
    help: "Mobiles, personal email and addresses.",
  },
  emergencyContacts: {
    label: "Emergency contacts",
    help: "Names, relationships and phone numbers.",
  },
  personal: {
    label: "Personal details",
    help: "Date of birth, gender, family names and blood group.",
  },
  customFields: {
    label: "Custom fields",
    help: "The fields that HR added in settings.",
  },
  religion: { label: "Religion", help: "Only if you really need it." },
}

export function ExportEmployeesPage() {
  return (
    <Modal title="Export employees" parent="/employees">
      <ExportForm />
    </Modal>
  )
}

function ExportForm() {
  const isHr = useIsHr()
  const queryClient = useQueryClient()
  const [chosen, setChosen] = useState<ExportExtra[]>([])
  const { mutate, error, isPending } = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      const include = exportExtras.filter((extra) => chosen.includes(extra))
      const rows = exportRows(await exportEmployees(include), include)
      const blob = await makeExcel([
        {
          sheet: "Employees",
          widths: rows[0].map((header) => Math.max(18, header.length + 2)),
          rows,
        },
      ])
      download(blob, `employees-${officeToday()}.xlsx`)
    },
  })

  if (!isHr) {
    return (
      <LoadProblem
        error={new Refused({ error: "not_allowed" })}
        retry={() => queryClient.invalidateQueries()}
      />
    )
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate()
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <p className="text-sm text-muted-foreground">
        The file has everyone who works here, also when the list is filtered.
        Work details are always included. NID, passport and TIN numbers never
        are.
      </p>
      <FieldGroup>
        {exportExtras.map((extra) => (
          <Field key={extra} orientation="horizontal">
            <Checkbox
              id={extra}
              checked={chosen.includes(extra)}
              onCheckedChange={(checked) =>
                setChosen((others) =>
                  checked
                    ? [...others, extra]
                    : others.filter((other) => other !== extra)
                )
              }
            />
            <FieldContent>
              <FieldLabel htmlFor={extra}>{extraWords[extra].label}</FieldLabel>
              <FieldDescription>{extraWords[extra].help}</FieldDescription>
            </FieldContent>
          </Field>
        ))}
      </FieldGroup>
      <p className="text-sm text-muted-foreground">
        Each export is recorded, and admins are told. Keep the file safe and
        delete it when you are done.
      </p>
      <FormButtons
        problem={
          error && "Not exported. Check your connection, then try again."
        }
        cancelTo="/employees"
      >
        <WaitingButton waiting="Exporting…" type="submit" isWaiting={isPending}>
          <DownloadIcon />
          Export
        </WaitingButton>
      </FormButtons>
    </Form>
  )
}
