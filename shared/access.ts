// Who can see and change each section of an employee record.
// This is the access table from the approved plan, with the owner's later
// changes in docs/decisions.md. The server decides with it; screens may use it
// only to choose what to show.

export const sections = [
  "identity",
  "photo",
  "workContact",
  "personalContact",
  "emergencyContacts",
  "job",
  "employmentDates",
  "personal",
  "officialIds",
  "background",
  "consent",
  "documents",
  "leave",
  "attendance",
  "equipment",
  "hrOnly",
] as const
export type Section = (typeof sections)[number]

/** Each level includes the ones before it. "suggest" waits for HR's approval. */
export type Level = "none" | "view" | "suggest" | "edit"

export type Role = "hr" | "it" | "admin"

/** How the person looking is related to the record they are looking at. */
export type Relation = "self" | "manager" | "hr" | "other"

export type Viewer = {
  /** Empty for an admin login that has no employee record. */
  employeeId: string | null
  roles: readonly Role[]
}

export type Subject = {
  employeeId: string
  /** The current reporting manager, if there is one. */
  managerId: string | null
  /** Whether this person has the HR role. */
  isInHr: boolean
}

const levels: Record<Section, Record<Relation, Level>> = {
  identity: { self: "view", manager: "view", hr: "edit", other: "view" },
  photo: { self: "edit", manager: "view", hr: "edit", other: "view" },
  workContact: { self: "view", manager: "view", hr: "edit", other: "view" },
  personalContact: { self: "edit", manager: "none", hr: "edit", other: "none" },
  emergencyContacts: {
    self: "edit",
    manager: "view",
    hr: "edit",
    other: "none",
  },
  job: { self: "view", manager: "view", hr: "edit", other: "view" },
  employmentDates: { self: "view", manager: "view", hr: "edit", other: "none" },
  personal: { self: "suggest", manager: "none", hr: "edit", other: "none" },
  officialIds: { self: "view", manager: "none", hr: "edit", other: "none" },
  background: { self: "suggest", manager: "none", hr: "edit", other: "none" },
  consent: { self: "view", manager: "none", hr: "edit", other: "none" },
  documents: { self: "suggest", manager: "none", hr: "edit", other: "none" },
  leave: { self: "view", manager: "view", hr: "edit", other: "none" },
  attendance: { self: "view", manager: "view", hr: "edit", other: "none" },
  equipment: { self: "view", manager: "view", hr: "edit", other: "none" },
  hrOnly: { self: "none", manager: "none", hr: "edit", other: "none" },
}

type HasRoles = { roles: readonly Role[] }

/** IT looks after the company's equipment. HR needs it for people who leave. */
export const managesEquipment = ({ roles }: HasRoles): boolean =>
  roles.includes("it") || roles.includes("hr")

/** Everyone else sees only what they have themselves. */
export const seesEquipment = (viewer: HasRoles): boolean =>
  managesEquipment(viewer) || viewer.roles.includes("admin")

/** Fields that are more private than the rest of their section. */
const hiddenFields: Partial<
  Record<Section, Partial<Record<Relation, readonly string[]>>>
> = {
  job: { other: ["employmentType"] },
  employmentDates: {
    self: ["leavingReason"],
    manager: ["leavingReason"],
  },
}

/**
 * A person's own record comes first, so HR staff have no more access to their
 * own record than anyone else, and can't read HR's notes about themselves. An
 * admin does HR's work for the people in HR, because there may be no one else.
 * Otherwise it gives no extra access.
 */
export function relationTo(viewer: Viewer, subject: Subject): Relation {
  if (viewer.employeeId === subject.employeeId) return "self"
  if (viewer.roles.includes("hr")) return "hr"
  if (viewer.roles.includes("admin") && subject.isInHr) return "hr"
  if (viewer.employeeId !== null && viewer.employeeId === subject.managerId) {
    return "manager"
  }
  return "other"
}

export function levelFor(relation: Relation, section: Section): Level {
  return levels[section][relation]
}

export function canView(relation: Relation, section: Section): boolean {
  return levelFor(relation, section) !== "none"
}

export function canSuggest(relation: Relation, section: Section): boolean {
  return levelFor(relation, section) === "suggest"
}

export function canEdit(relation: Relation, section: Section): boolean {
  return levelFor(relation, section) === "edit"
}

/** Removes the fields this person may not see. Returns null for a closed section. */
export function visibleFields<T extends object>(
  relation: Relation,
  section: Section,
  values: T
): Partial<T> | null {
  if (!canView(relation, section)) return null

  const hidden = hiddenFields[section]?.[relation] ?? []
  return Object.fromEntries(
    Object.entries(values).filter(([field]) => !hidden.includes(field))
  ) as Partial<T>
}
