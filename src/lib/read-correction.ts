import type { NewCorrection } from "@/lib/api"
import { readText } from "@/lib/record-form"
import type { CorrectionKind } from "../../shared/requests"

/** What was typed in the CorrectionFields of a form. */
export function readCorrection(
  form: FormData,
  kind: CorrectionKind
): NewCorrection {
  const shared = { date: readText(form, "date"), note: readText(form, "note") }
  return kind === "times"
    ? {
        kind,
        startedAt: readText(form, "startedAt"),
        endedAt: readText(form, "endedAt") || null,
        ...shared,
      }
    : { kind, endsOn: readText(form, "endsOn") || undefined, ...shared }
}
