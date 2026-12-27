import { z } from "zod"

import { Refusal } from "./refusal"

/** A day for planning work. A typing mistake in the year is refused. */
export const plannedDate = z.iso
  .date()
  .refine((date) => date >= "2000-01-01" && date <= "2099-12-31")

/** Checks what was sent, and names the fields that are wrong. */
export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input)
  if (parsed.success) return parsed.data

  const fields = parsed.error.issues.map(({ path }) => path.join("."))
  throw new Refusal("invalid", [...new Set(fields)].filter(Boolean))
}

const refusalsByConstraint: Record<string, () => Refusal> = {
  employees_number_unique: () => new Refusal("number_taken", ["number"]),
  employees_company_email_key: () =>
    new Refusal("email_taken", ["companyEmail"]),
  users_employee_id_unique: () => new Refusal("already_decided"),
  users_email_key: () => new Refusal("email_taken"),
  custom_fields_name_key: () => new Refusal("name_taken", ["name"]),
  departments_name_key: () => new Refusal("name_taken", ["name"]),
  designations_name_key: () => new Refusal("name_taken", ["name"]),
  device_numbers_device_number_unique: () =>
    new Refusal("number_taken", ["deviceNumber"]),
  shifts_name_key: () => new Refusal("name_taken", ["name"]),
  letter_templates_name_key: () => new Refusal("name_taken", ["name"]),
  leave_types_name_key: () => new Refusal("name_taken", ["name"]),
  equipment_types_name_key: () => new Refusal("name_taken", ["name"]),
  equipment_repairs_one_now_key: () => new Refusal("already_pending"),
  equipment_tag_key: () => new Refusal("number_taken", ["tag"]),
  equipment_type_id_equipment_types_id_fk: () =>
    new Refusal("invalid", ["typeId"]),
  locations_name_key: () => new Refusal("name_taken", ["name"]),
  job_history_department_id_departments_id_fk: () =>
    new Refusal("invalid", ["departmentId"]),
  job_history_designation_id_designations_id_fk: () =>
    new Refusal("invalid", ["designationId"]),
  job_history_location_id_locations_id_fk: () =>
    new Refusal("invalid", ["locationId"]),
  job_history_manager_id_employees_id_fk: () =>
    new Refusal("invalid", ["managerId"]),
  job_history_not_own_manager: () => new Refusal("invalid", ["managerId"]),
}

/** Turns a broken database rule into a refusal the person can act on. */
export async function explainRefusals<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined
    const constraint = (cause as { constraint?: string } | undefined)
      ?.constraint
    throw (constraint && refusalsByConstraint[constraint]?.()) || error
  }
}
