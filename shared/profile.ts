import { z } from "zod"

// What an employee may suggest changing, and what counts as a valid value.
// An empty answer clears the field, except where a value is required.

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null)

export const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9 -]{5,19}$/, "Enter a phone number")

export const personalContact = z.strictObject({
  primaryMobile: phone,
  secondMobile: phone.nullable(),
  personalEmail: z.email().max(254).nullable(),
  presentAddress: optionalText(500),
  permanentAddress: optionalText(500),
})

export const personal = z.strictObject({
  dateOfBirth: z.iso.date().nullable(),
  gender: optionalText(50),
  maritalStatus: optionalText(50),
  spouseName: optionalText(200),
  fatherName: optionalText(200),
  motherName: optionalText(200),
  bloodGroup: z
    .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
    .nullable(),
  religion: optionalText(50),
})

/** Sections that hold one row for each employee. Background lists come later. */
export const suggestedChanges = {
  personalContact: personalContact.partial(),
  personal: personal.partial(),
}
export type SuggestSection = keyof typeof suggestedChanges
