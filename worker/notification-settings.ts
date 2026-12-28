import { and, desc, eq, gte, isNull, or, sql } from "drizzle-orm"
import { z } from "zod"

import {
  activityLog,
  emails,
  emailWays,
  employees,
  officeSettings,
  users,
} from "../db/schema"
import {
  emailWays as ways,
  newsKind,
  newsKindNames,
  type NotificationSettings,
  type OwnNotifications,
} from "../shared/notifications"
import { requireAdmin, type Actor } from "./actor"
import type { Database } from "./database"
import { countToday } from "./email-sender"
import { parseInput } from "./input"
import { Refusal } from "./refusal"
import { userName } from "./user-name"

type Context = { db: Database; actor: Actor }

// What people choose for themselves.

export async function getOwnNotifications({
  db,
  actor,
}: Context): Promise<OwnNotifications> {
  const [own] = await db
    .select({
      answers: users.wantsAnswers,
      memos: users.wantsMemos,
      morning: users.wantsTaskSummary,
      followed: users.wantsFollowed,
    })
    .from(users)
    .where(eq(users.id, actor.userId))
  return own
}

const ownInput = z.strictObject({
  answers: z.boolean(),
  memos: z.boolean(),
  morning: z.boolean(),
  followed: z.boolean(),
})

export async function changeOwnNotifications(
  { db, actor }: Context,
  input: unknown
): Promise<void> {
  const own = parseInput(ownInput, input)
  await db
    .update(users)
    .set({
      wantsAnswers: own.answers,
      wantsMemos: own.memos,
      wantsTaskSummary: own.morning,
      wantsFollowed: own.followed,
    })
    .where(eq(users.id, actor.userId))
}

/** For the older page of My tasks, which only has the morning email. */
export async function changeTaskEmails(
  { db, actor }: Context,
  input: unknown
): Promise<void> {
  const { morning } = parseInput(ownInput.pick({ morning: true }), input)
  await db
    .update(users)
    .set({ wantsTaskSummary: morning })
    .where(eq(users.id, actor.userId))
}

// For the whole company, by admins.

export async function getNotificationSettings(
  { db, actor }: Context,
  most: number,
  now = new Date()
): Promise<NotificationSettings> {
  requireAdmin(actor)
  const [office] = await db.select().from(officeSettings)
  const changed = await db.select().from(emailWays)
  const waiting = await db.$count(
    emails,
    and(isNull(emails.sentAt), isNull(emails.failedAt))
  )
  // Whether the latest one that was tried arrived.
  const latest = await db
    .selectDistinctOn([emails.userId], {
      failedAt: emails.failedAt,
      person: userName(employees),
    })
    .from(emails)
    .innerJoin(users, eq(users.id, emails.userId))
    .leftJoin(employees, eq(employees.id, users.employeeId))
    .where(
      and(
        isNull(users.disabledAt),
        or(
          gte(emails.failedAt, new Date(0)),
          // Neon sends the codes, so nothing here knows whether they arrive.
          and(gte(emails.sentAt, new Date(0)), sql`${emails.subject} <> ''`)
        )
      )
    )
    .orderBy(
      emails.userId,
      desc(sql`coalesce(${emails.sentAt}, ${emails.failedAt})`)
    )
  return {
    ways: Object.fromEntries(changed.map(({ kind, way }) => [kind, way])),
    reminderDays: office.reminderDays,
    emailsNotices: office.emailsNotices,
    today: { sent: await countToday(db, now), waiting, most },
    refused: latest
      .filter(({ failedAt }) => failedAt)
      .map(({ person }) => person),
  }
}

const wayInput = z.strictObject({
  kind: z.enum(newsKindNames),
  way: z.enum(ways),
})
const companyInput = z.strictObject({
  reminderDays: z.int().min(1).max(10),
  emailsNotices: z.boolean(),
})
const hasKind = z.looseObject({ kind: z.unknown() })

export async function changeNotificationSettings(
  { db, actor }: Context,
  input: unknown
): Promise<void> {
  requireAdmin(actor)
  const wanted = hasKind.safeParse(input).data?.kind
    ? parseInput(wayInput, input)
    : parseInput(companyInput, input)
  await db.transaction(async (tx) => {
    if ("kind" in wanted) {
      const { kind, way } = wanted
      const { isFixed, isOnHome, email } = newsKind(kind)
      // What is late is only worked out in the morning.
      if (isFixed || (isOnHome && way === "at_once")) {
        throw new Refusal("invalid", ["way"])
      }
      if (way === email) {
        await tx.delete(emailWays).where(eq(emailWays.kind, kind))
      } else {
        await tx
          .insert(emailWays)
          .values({ kind, way })
          .onConflictDoUpdate({ target: emailWays.kind, set: { way } })
      }
    } else {
      await tx.update(officeSettings).set(wanted)
    }
    await tx.insert(activityLog).values({
      actorId: actor.userId,
      action: "notifications.changed",
      details: wanted,
    })
  })
}
