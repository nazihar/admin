import { describe, expect, it } from "vitest"

import {
  formatEmployeeCode,
  parseEmployeeNumber,
  suggestEmployeeNumber,
} from "./employee-code"

describe("employee codes", () => {
  it("pads short numbers and keeps every digit of long ones", () => {
    expect(formatEmployeeCode(7)).toBe("NZ-0007")
    expect(formatEmployeeCode(12345)).toBe("NZ-12345")
  })

  it("reads the same number with or without zeros", () => {
    expect(parseEmployeeNumber("7")).toBe(7)
    expect(parseEmployeeNumber(" 0007 ")).toBe(7)
  })

  it.each(["", "0", "000", "-1", "1.5", "NZ-1", "12a", "1000000000"])(
    "refuses %j",
    (text) => expect(parseEmployeeNumber(text)).toBeNull()
  )

  it("suggests the number after the highest one", () => {
    expect(suggestEmployeeNumber([])).toBe(1)
    expect(suggestEmployeeNumber([3, 120, 7])).toBe(121)
  })
})
