import type { UserName } from "./users"
import { z } from "zod"

import { optionalText } from "./profile"

const mostEntries = 20

/** The whole of both lists is replaced. */
export const background = z.strictObject({
  education: z
    .array(
      z.strictObject({
        qualification: z.string().trim().min(1).max(200),
        institution: z.string().trim().min(1).max(200),
        year: z.int().min(1950).max(2100).nullable(),
      })
    )
    .max(mostEntries),
  employers: z
    .array(
      z
        .strictObject({
          company: z.string().trim().min(1).max(200),
          designation: optionalText(200),
          startedOn: z.iso.date().nullable(),
          endedOn: z.iso.date().nullable(),
        })
        .refine(
          ({ startedOn, endedOn }) =>
            !startedOn || !endedOn || startedOn <= endedOn,
          { path: ["endedOn"] }
        )
    )
    .max(mostEntries),
})
export type Background = z.output<typeof background>

export const newConsent = z.strictObject({
  givenOn: z.iso.date(),
  wording: z.string().trim().min(1).max(5000),
})
export type NewConsent = z.input<typeof newConsent>

export const consentWithdrawal = z.strictObject({ withdrawnOn: z.iso.date() })

export const newHrNote = z.strictObject({
  note: z.string().trim().min(1).max(5000),
})

export type Consent = NewConsent & { id: string; withdrawnOn: string | null }
export type HrNote = {
  id: string
  note: string
  author: UserName
  writtenAt: string
}
