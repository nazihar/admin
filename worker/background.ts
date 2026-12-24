import { and, desc, eq, sql } from "drizzle-orm"

import {
  consents,
  educationRecords,
  employees,
  hrNotes,
  previousEmployers,
  users,
} from "../db/schema"
import {
  background,
  consentWithdrawal,
  newConsent,
  newHrNote,
  type Background,
  type Consent,
  type HrNote,
} from "../shared/background"
import type { Database } from "./database"
import { log, openRecord, type Context } from "./editing"
import { parseInput } from "./input"
import { Refusal } from "./refusal"

export async function getBackground(
  db: Database,
  employeeId: string
): Promise<Background> {
  return {
    education: await db
      .select({
        qualification: educationRecords.qualification,
        institution: educationRecords.institution,
        year: educationRecords.year,
      })
      .from(educationRecords)
      .where(eq(educationRecords.employeeId, employeeId))
      .orderBy(
        sql`${educationRecords.year} desc nulls last`,
        educationRecords.qualification
      ),
    employers: await db
      .select({
        company: previousEmployers.company,
        designation: previousEmployers.designation,
        startedOn: previousEmployers.startedOn,
        endedOn: previousEmployers.endedOn,
      })
      .from(previousEmployers)
      .where(eq(previousEmployers.employeeId, employeeId))
      .orderBy(
        sql`${previousEmployers.startedOn} desc nulls last`,
        previousEmployers.company
      ),
  }
}

/** Replaces each list that is given. */
export async function replaceBackground(
  tx: Database,
  employeeId: string,
  { education, employers }: Partial<Background>
): Promise<void> {
  if (education) {
    await tx
      .delete(educationRecords)
      .where(eq(educationRecords.employeeId, employeeId))
    if (education.length > 0) {
      await tx
        .insert(educationRecords)
        .values(education.map((entry) => ({ ...entry, employeeId })))
    }
  }
  if (employers) {
    await tx
      .delete(previousEmployers)
      .where(eq(previousEmployers.employeeId, employeeId))
    if (employers.length > 0) {
      await tx
        .insert(previousEmployers)
        .values(employers.map((entry) => ({ ...entry, employeeId })))
    }
  }
}

export async function saveBackground(
  context: Context,
  input: unknown
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const { id: employeeId } = await openRecord(tx, context, ["background"])
    const lists = parseInput(background, input)
    await replaceBackground(tx, employeeId, lists)
    await log(tx, context.actor, employeeId, "employee.edited", {
      part: "background",
      education: lists.education.length,
      employers: lists.employers.length,
    })
  })
}

export function getConsents(
  db: Database,
  employeeId: string
): Promise<Consent[]> {
  return db
    .select({
      id: consents.id,
      givenOn: consents.givenOn,
      wording: consents.wording,
      withdrawnOn: consents.withdrawnOn,
    })
    .from(consents)
    .where(eq(consents.employeeId, employeeId))
    .orderBy(desc(consents.givenOn), desc(consents.createdAt))
}

function requirePast(context: Context, date: string, field: string) {
  if (date > context.today) throw new Refusal("date_conflict", [field])
}

export async function addConsent(
  context: Context,
  input: unknown
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const { id: employeeId } = await openRecord(tx, context, ["consent"])
    const consent = parseInput(newConsent, input)
    requirePast(context, consent.givenOn, "givenOn")

    await tx.insert(consents).values({ ...consent, employeeId })
    await log(tx, context.actor, employeeId, "consent.added", {
      givenOn: consent.givenOn,
    })
  })
}

/** The entry stays, so it is clear what was agreed and until when. */
export async function withdrawConsent(
  context: Context,
  consentId: string,
  input: unknown
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const { id: employeeId } = await openRecord(tx, context, ["consent"])
    const { withdrawnOn } = parseInput(consentWithdrawal, input)
    requirePast(context, withdrawnOn, "withdrawnOn")

    const [consent] = await tx
      .select()
      .from(consents)
      .where(
        and(eq(consents.id, consentId), eq(consents.employeeId, employeeId))
      )
    if (!consent) throw new Refusal("not_found")
    if (consent.withdrawnOn) throw new Refusal("already_decided")
    if (withdrawnOn < consent.givenOn) {
      throw new Refusal("date_conflict", ["withdrawnOn"])
    }

    await tx
      .update(consents)
      .set({ withdrawnOn })
      .where(eq(consents.id, consentId))
    await log(tx, context.actor, employeeId, "consent.withdrawn", {
      withdrawnOn,
    })
  })
}

export async function getHrNotes(
  db: Database,
  employeeId: string
): Promise<HrNote[]> {
  const rows = await db
    .select({
      id: hrNotes.id,
      note: hrNotes.note,
      authorName: employees.fullName,
      authorEmail: users.email,
      createdAt: hrNotes.createdAt,
    })
    .from(hrNotes)
    .innerJoin(users, eq(users.id, hrNotes.authorId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(eq(hrNotes.employeeId, employeeId))
    .orderBy(desc(hrNotes.createdAt))
  return rows.map(({ id, note, authorName, authorEmail, createdAt }) => ({
    id,
    note,
    author: authorName ?? authorEmail,
    writtenAt: createdAt.toISOString(),
  }))
}

export async function addHrNote(
  context: Context,
  input: unknown
): Promise<void> {
  await context.db.transaction(async (tx) => {
    const { id: employeeId } = await openRecord(tx, context, ["hrOnly"])
    const { note } = parseInput(newHrNote, input)

    await tx
      .insert(hrNotes)
      .values({ note, employeeId, authorId: context.actor.userId })
    await log(tx, context.actor, employeeId, "hr_note.added", {})
  })
}
