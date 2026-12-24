// Kept apart from the zod rules, so that screens can use these lists without
// loading zod in the browser.

export const employmentStatuses = [
  "probation",
  "confirmed",
  "notice",
  "left",
] as const
export type EmploymentStatus = (typeof employmentStatuses)[number]

export const employmentTypes = [
  "permanent",
  "contract",
  "part_time",
  "intern",
] as const
export type EmploymentType = (typeof employmentTypes)[number]
