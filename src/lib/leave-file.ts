import type { SheetData } from "read-excel-file/universal-single-thread"

import { formatEmployeeCode } from "../../shared/employee-code"
import type {
  LeaveBalanceSheet,
  LeaveImportProblem,
} from "../../shared/leave-import"
import { download, makeExcel } from "./excel"
import { plain, readCode } from "./import-file"

const idHeader = "Employee ID"
const nameHeader = "Full name"

/** The rows of the template: everyone, with the days they have left now. */
export function balanceRows({ types, people }: LeaveBalanceSheet) {
  return [
    [idHeader, nameHeader, ...types.map(({ name }) => name)],
    ...people.map(({ number, fullName, left }) => [
      formatEmployeeCode(number),
      fullName,
      ...types.map(({ id }) => left[id]),
    ]),
  ]
}

export async function downloadBalances(sheet: LeaveBalanceSheet) {
  const rows = balanceRows(sheet)
  const blob = await makeExcel([
    {
      sheet: "Leave balances",
      widths: rows[0].map((_, index) => (index === 1 ? 32 : 16)),
      rows,
    },
  ])
  download(blob, "leave-balances.xlsx")
}

/** Empty cells are left out, so those balances stay as they are. */
export function readBalances(
  [headers = [], ...lines]: SheetData,
  types: LeaveBalanceSheet["types"]
) {
  const names = headers.map(plain)
  const idColumn = names.indexOf(plain(idHeader))
  const columns = names.map((name) =>
    types.find((type) => plain(type.name) === name)
  )
  const people: { number: unknown; left: Record<string, unknown> }[] = []
  const rows: number[] = []

  lines.forEach((cells, index) => {
    if (cells.every((cell) => plain(cell) === "")) return
    const left: Record<string, unknown> = {}
    columns.forEach((type, position) => {
      const text = plain(cells[position])
      if (!type || text === "") return
      const days = Number(text)
      left[type.id] = Number.isNaN(days) ? text : days
    })
    people.push({ number: readCode(plain(cells[idColumn])), left })
    rows.push(index + 2)
  })

  return {
    people,
    rows,
    hasColumns: idColumn >= 0 && columns.some(Boolean),
    ignoredHeaders: headers
      .filter(
        (_, index) =>
          names[index] !== "" &&
          names[index] !== plain(nameHeader) &&
          index !== idColumn &&
          !columns[index]
      )
      .map(String),
  }
}

/** Such as "Row 5: Sick leave must be a number of days, such as 7 or 7.5." */
export function describeBalanceProblem(
  { row, field, code }: LeaveImportProblem,
  rows: number[],
  types: LeaveBalanceSheet["types"]
) {
  const type = types.find(({ id }) => id === field)?.name ?? "This leave type"
  const words = {
    invalid: `${type} must be a number of days from 0 to 366, such as 7 or 7.5.`,
    unknown: "This employee ID is not someone who works here.",
    repeated: "This employee ID is in the file twice.",
    own: `You can't change your own ${type.toLowerCase()}. Leave the cell empty and ask someone else in HR.`,
  }
  return `Row ${rows[row]}: ${words[code]}`
}
