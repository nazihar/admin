import type { FileType } from "./files"
import type { UserName } from "./users"

export const documentKinds = [
  "contract",
  "nid",
  "passport",
  "tin",
  "certificate",
  "letter",
  "other",
] as const
export type DocumentKind = (typeof documentKinds)[number]

/** For one person. */
export const mostDocuments = 30

export type EmployeeDocument = {
  id: string
  kind: DocumentKind
  name: string
  type: FileType
  size: number
  addedAt: string
  addedBy: UserName
  /** The person sent it, and HR hasn't accepted it yet. */
  isWaiting: boolean
}
