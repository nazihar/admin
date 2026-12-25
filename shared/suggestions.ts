import { background, type Background } from "./background"
import { personal, personalContact } from "./profile"

/**
 * The sections with changes that HR approves, and their valid values. People
 * now change their personal contact at once, but older requests can remain.
 */
export const suggestedChanges = {
  personalContact: personalContact.partial(),
  personal: personal.partial(),
  background: background.partial(),
}
export type SuggestSection = keyof typeof suggestedChanges

/** One field of a record. Education and past employers are whole lists. */
export type SuggestedValue = string | null | Background[keyof Background]
