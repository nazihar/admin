import type { NewCorrection } from "@/lib/api"
import { readText } from "@/lib/record-form"
import type { CorrectionKind } from "../../shared/requests"

/** What was typed in the CorrectionFields of a form. */
export function readCorrection(
  form: FormData,
  kind: CorrectionKind
): NewCorrection {
  const shared = { date: readText(form, "date"), note: readText(form, "note") }
  const startedAt = readText(form, "startedAt")
  const endedAt = readText(form, "endedAt")
  if (kind === "times") {
    return { kind, startedAt, endedAt: endedAt || null, ...shared }
  }
  // The form asks for times only for part of a day.
  return startedAt
    ? { kind, startedAt, endedAt, ...shared }
    : { kind, endsOn: readText(form, "endsOn") || undefined, ...shared }
}
