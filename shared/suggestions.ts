import { background, type Background } from "./background"
import { personal, personalContact } from "./profile"

/** The sections an employee may suggest changes to, and their valid values. */
export const suggestedChanges = {
  personalContact: personalContact.partial(),
  personal: personal.partial(),
  background: background.partial(),
}
export type SuggestSection = keyof typeof suggestedChanges

/** One field of a record. Education and past employers are whole lists. */
export type SuggestedValue = string | null | Background[keyof Background]
