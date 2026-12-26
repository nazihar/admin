import { expect, it } from "vitest"

import { joinHolidays, yearToShow } from "./holidays"

const feast = (date: string) => ({ name: "Sample feast", date })

it("joins days in a row with the same name", () => {
  expect(
    joinHolidays([
      feast("2027-02-27"),
      feast("2027-02-28"),
      feast("2027-03-01"),
      { name: "Sample day", date: "2027-03-02" },
      feast("2027-03-04"),
    ])
  ).toEqual([
    {
      name: "Sample feast",
      startsOn: "2027-02-27",
      endsOn: "2027-03-01",
      days: 3,
    },
    {
      name: "Sample day",
      startsOn: "2027-03-02",
      endsOn: "2027-03-02",
      days: 1,
    },
    {
      name: "Sample feast",
      startsOn: "2027-03-04",
      endsOn: "2027-03-04",
      days: 1,
    },
  ])
})

it("starts with the year of the next holiday", () => {
  const holidays = [feast("2026-12-25"), feast("2027-02-21")]
  expect(yearToShow(holidays, "2026-12-25")).toBe(2026)
  expect(yearToShow(holidays, "2026-12-26")).toBe(2027)
  expect(yearToShow(holidays, "2027-02-22")).toBe(2027)
  expect(yearToShow([], "2026-12-26")).toBe(2026)
})
