// Employee IDs: "NZ-" is fixed and HR chooses the number after it.

export const employeeCodePrefix = "NZ-"
const largestNumber = 999_999_999

/** 1 becomes NZ-0001. Numbers after 9999 simply get longer. */
export function formatEmployeeCode(number: number): string {
  return employeeCodePrefix + String(number).padStart(4, "0")
}

/** Reads what HR typed. "7" and "0007" are the same number. */
export function parseEmployeeNumber(text: string): number | null {
  const digits = text.trim()
  if (!/^[0-9]+$/.test(digits)) return null

  const number = Number(digits)
  return number >= 1 && number <= largestNumber ? number : null
}

/** The number offered to HR for a new employee: one after the highest used. */
export function suggestEmployeeNumber(used: readonly number[]): number {
  return used.reduce((highest, number) => Math.max(highest, number), 0) + 1
}
