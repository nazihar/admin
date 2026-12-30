import { expect, it } from "vitest"

import type { MemoSummary } from "../../shared/memos"
import { emptyOf } from "./address-filters"
import {
  filterMemos,
  memoRules,
  peopleIn,
  type MemoFilters,
} from "./memo-filters"

const ayesha = { code: "NZ-0001", fullName: "Ayesha Sample" }
const babul = { code: "NZ-0002", fullName: "Babul Example" }

const memo = (changes: Partial<MemoSummary>): MemoSummary => ({
  id: "1",
  number: "NZ/MEMO/2026/0001",
  subject: "Two printers",
  status: "waiting",
  kind: "sign",
  version: 1,
  initiator: babul,
  waitsFor: ayesha,
  at: "2026-12-26T20:00:00.000Z",
  isMine: false,
  isMyTurn: false,
  isApprover: false,
  needsOther: false,
  hasNews: false,
  ...changes,
})
const memos = [
  memo({}),
  memo({ id: "2", number: null, subject: "Chairs", waitsFor: null }),
]
const found = (filters: Partial<MemoFilters>) =>
  filterMemos(memos, { ...emptyOf(memoRules), ...filters }).map(({ id }) => id)

it("finds memos by number and subject", () => {
  expect(found({})).toEqual(["1", "2"])
  expect(found({ search: "0001 PRINT" })).toEqual(["1"])
  expect(found({ search: "table" })).toEqual([])
})

it("finds memos by person, also whoever signs next", () => {
  expect(found({ people: ["NZ-0001"] })).toEqual(["1"])
  expect(found({ people: ["NZ-0002"] })).toEqual(["1", "2"])
  expect(peopleIn(memos)).toEqual([ayesha, babul])
})

it("counts the day at the office", () => {
  // Already the next day in Dhaka.
  expect(found({ from: "2026-12-27", to: "2026-12-27" })).toEqual(["1", "2"])
  expect(found({ to: "2026-12-26" })).toEqual([])
})
