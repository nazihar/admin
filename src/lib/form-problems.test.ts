import { expect, test } from "vitest"

import { problemOf, type Control } from "./form-problems"

const control = (
  changes: Partial<Omit<Control, "validity">>,
  broken?: keyof ValidityState
): Control => ({
  type: "text",
  value: "something",
  required: false,
  disabled: false,
  title: "",
  min: "",
  max: "",
  step: "",
  minLength: -1,
  getAttribute: () => null,
  validity: {
    valid: broken === undefined,
    ...(broken && { [broken]: true }),
  } as ValidityState,
  ...changes,
})

test("a field that follows its rules has no problem", () => {
  expect(problemOf(control({ required: true }))).toBeNull()
  expect(problemOf(control({ value: "" }))).toBeNull()
})

test("an empty field says what it needs", () => {
  const empty = { required: true, value: " " }
  expect(problemOf(control(empty))).toBe("Fill this in.")
  expect(problemOf(control({ ...empty, type: "date" }))).toBe("Choose a date.")
  const hidden = { ...empty, getAttribute: () => "true" }
  expect(problemOf(control({ ...hidden, type: "date" }))).toBe("Choose a date.")
  expect(problemOf(control(hidden))).toBe("Choose one from the list.")
  expect(problemOf(control({ ...empty, disabled: true }))).toBeNull()
})

test("a value outside the limits names them", () => {
  const number = { type: "number", min: "0", max: "240" }
  expect(problemOf(control(number, "rangeOverflow"))).toBe(
    "Enter a number from 0 to 240."
  )
  const date = { type: "date", max: "2026-12-26" }
  expect(problemOf(control(date, "rangeOverflow"))).toBe(
    "Choose a date up to 26 December 2026."
  )
})

test("a pattern uses the words of the input", () => {
  expect(problemOf(control({ title: "A number." }, "patternMismatch"))).toBe(
    "A number."
  )
})
