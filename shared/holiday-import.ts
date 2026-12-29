import type { ImportProblem } from "./import-result"

export type HolidayImportProblem = ImportProblem

export type HolidayImportResult = {
  problems: HolidayImportProblem[]
  added: boolean
}
