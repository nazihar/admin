import { Form } from "@/components/form"
import { useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"
import { Link } from "react-router"

import { Breadcrumbs } from "@/components/breadcrumbs"
import { LoadProblem } from "@/components/load-problem"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import { cn } from "@/lib/utils"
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
    <>
      <Breadcrumbs
        parents={[{ to: "/employees", label: "Employees" }]}
        page="Export"
      />
      <ExportForm />
    </>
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
    <Form onSubmit={handleSubmit}>
      <Card>
        <CardHeader className="border-b">
          <CardTitle>What to include</CardTitle>
          <CardDescription>
            Work details are always included. NID, passport and TIN numbers
            never are.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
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
                  <FieldLabel htmlFor={extra}>
                    {extraWords[extra].label}
                  </FieldLabel>
                  <FieldDescription>{extraWords[extra].help}</FieldDescription>
                </FieldContent>
              </Field>
            ))}
          </FieldGroup>
          <p className="text-sm text-muted-foreground">
            Each export is recorded, and admins are told. Keep the file safe and
            delete it when you are done.
          </p>
        </CardContent>
        <CardFooter className="flex-wrap justify-end gap-2">
          <p role="alert" className="text-sm text-destructive">
            {error && "Not exported. Check your connection, then try again."}
          </p>
          <Link
            to="/employees"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Cancel
          </Link>
          <Button type="submit" disabled={isPending}>
            <DownloadIcon />
            Export to Excel
          </Button>
        </CardFooter>
      </Card>
    </Form>
  )
}
