import { useNavigate } from "react-router"

import { useChangeRecord } from "@/lib/api"
import type { EmployeeRecord } from "../../shared/employees"

/** The saving, error and way back that all the forms here share. */
export function useRecordForm(record: EmployeeRecord) {
  const navigate = useNavigate()
  const { code } = record.identity
  const { mutate, error, isPending, reset } = useChangeRecord(code)
  const recordPath = `/employees/${code}`

  return {
    error,
    save: (change: Parameters<typeof mutate>[0]) =>
      mutate(change, {
        onSuccess: ({ code }) => void navigate(`/employees/${code}`),
      }),
    goBack: () => void navigate(recordPath),
    formProps: {
      className: "flex flex-col gap-4",
      onChange: () => {
        if (error) reset()
      },
    },
    footerProps: { error, isPending, cancelTo: recordPath },
  }
}

export const readText = (form: FormData, name: string) =>
  String(form.get(name) ?? "")
