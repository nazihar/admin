import type { PersonLink } from "../../shared/employees"
import type { MemoSummary } from "../../shared/memos"
import { officeToday } from "../../shared/today"

export type MemoFilters = {
  search: string
  statuses: string[]
  /** Employee IDs of who wrote it, or signs next. */
  people: string[]
  /** Dates such as 2026-01-31, or empty. */
  from: string
  to: string
}

export const noMemoFilters: MemoFilters = {
  search: "",
  statuses: [],
  people: [],
  from: "",
  to: "",
}

const peopleOf = ({ initiator, waitsFor }: MemoSummary) =>
  waitsFor ? [initiator, waitsFor] : [initiator]

/** Everyone that the list can be filtered by. */
export function peopleIn(memos: MemoSummary[]): PersonLink[] {
  const people = new Map(
    memos.flatMap(peopleOf).map((person) => [person.code, person])
  )
  return [...people.values()].sort((one, other) =>
    one.fullName.localeCompare(other.fullName)
  )
}

export function filterMemos(
  memos: MemoSummary[],
  { search, statuses, people, from, to }: MemoFilters
): MemoSummary[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  return memos.filter((memo) => {
    const text = `${memo.number ?? ""} ${memo.subject}`.toLowerCase()
    const day = officeToday(new Date(memo.at))
    return (
      words.every((word) => text.includes(word)) &&
      (statuses.length === 0 || statuses.includes(memo.status)) &&
      (people.length === 0 ||
        peopleOf(memo).some(({ code }) => people.includes(code))) &&
      (!from || day >= from) &&
      (!to || day <= to)
    )
  })
}
