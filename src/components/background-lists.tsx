import { formatDate } from "@/lib/format"
import type { Background } from "../../shared/background"

type Entry = Background[keyof Background][number]

function period(from: string | null, to: string | null): string | null {
  if (from && to) return `${formatDate(from)} to ${formatDate(to)}`
  if (from) return `From ${formatDate(from)}`
  return to && `Until ${formatDate(to)}`
}

const detailsOf = (entry: Entry) =>
  "company" in entry
    ? [entry.designation, period(entry.startedOn, entry.endedOn)]
    : [entry.institution, entry.year]

/** Education or past employers. */
export function BackgroundList({ entries }: { entries: Entry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">Not added</p>
  }
  return (
    <ul className="flex flex-col gap-2">
      {entries.map((entry, index) => (
        <li key={index} className="break-words">
          {"company" in entry ? entry.company : entry.qualification}
          <div className="text-xs text-muted-foreground">
            {detailsOf(entry).filter(Boolean).join(", ")}
          </div>
        </li>
      ))}
    </ul>
  )
}
