import type { DocumentKind } from "./documents"
import type { OfficeKind } from "./office-requests"
import type { CorrectionKind } from "./requests"
import type { SuggestSection } from "./suggestions"

// Words that both the screens and the server's news use.

export const documentKindLabels: Record<DocumentKind, string> = {
  contract: "Contract",
  nid: "NID copy",
  passport: "Passport copy",
  tin: "TIN certificate",
  certificate: "Certificate",
  letter: "Signed letter",
  other: "Other document",
}

export const suggestSectionLabels: Record<SuggestSection, string> = {
  personalContact: "Personal contact",
  personal: "Personal details",
  background: "Background",
}

export const correctionLabels: Record<CorrectionKind, string> = {
  times: "Hours of a day",
  home: "Work from home",
  visit: "Office visit or field work",
}

export const officeKindLabels: Record<OfficeKind, string> = {
  equipment: "New equipment",
  repair: "Repair",
  it_help: "IT help",
  stationery: "Stationery",
  other: "Something else",
}
