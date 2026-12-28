import {
  allows,
  choices,
  hasWords,
  isDay,
  text,
  type FiltersOf,
} from "@/lib/address-filters"
import type { PersonLink } from "../../shared/employees"
import { memoStatuses, type MemoSummary } from "../../shared/memos"
import { officeToday } from "../../shared/today"

export const memoRules = {
  search: text("search"),
  /** Employee IDs of who wrote it, or signs next. */
  people: choices("person"),
  statuses: choices("status", { known: memoStatuses }),
  /** The day of the last change. */
  from: text("from", isDay),
  to: text("to", isDay),
}
export type MemoFilters = FiltersOf<typeof memoRules>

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
  return memos.filter((memo) => {
    const day = officeToday(new Date(memo.at))
    return (
      hasWords(search, memo.number, memo.subject) &&
      allows(statuses, memo.status) &&
      (people.length === 0 ||
        peopleOf(memo).some(({ code }) => people.includes(code))) &&
      (!from || day >= from) &&
      (!to || day <= to)
    )
  })
}
