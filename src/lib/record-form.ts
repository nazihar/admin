import { useParams } from "react-router"

import { useLeave } from "@/components/modal"
import { useChangeRecord } from "@/lib/api"
import { recordPath } from "@/lib/record-tabs"
import type { EmployeeRecord } from "../../shared/employees"

/** The saving, error and way back that all the forms here share. */
export function useRecordForm(record: EmployeeRecord) {
  const leave = useLeave()
  const { code } = record.identity
  const { mutate, error, isPending, reset } = useChangeRecord(code)
  const { form } = useParams()
  const backTo = recordPath(code, form)

  return {
    error,
    save: (change: Parameters<typeof mutate>[0]) =>
      mutate(change, {
        onSuccess: ({ code }) => leave(recordPath(code, form)),
      }),
    goBack: () => leave(backTo),
    formProps: {
      className: "flex flex-col gap-4",
      onChange: () => {
        if (error) reset()
      },
    },
    footerProps: { error, isPending, cancelTo: backTo },
  }
}

export const readText = (form: FormData, name: string) =>
  String(form.get(name) ?? "")
