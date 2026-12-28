import { and, eq, gt, inArray, ne, notExists, sql, type SQL } from "drizzle-orm"

import {
  emails,
  equipment,
  officeEvents,
  officeRequests,
  users,
} from "../db/schema"
import { formatDate } from "../shared/format-date"
import type {
  OfficeKind,
  OfficeStatus,
  OfficeSummary,
} from "../shared/office-requests"
import { officeKindLabels } from "../shared/words"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { settle, tell, userOf, wasNotAsked, type NewsToTell } from "./news"
import { nameOfActor, saveFor, type Email } from "./emails"
import { findEndingWarranties } from "./equipment"
import { doesItWork } from "./has-role"

// Emails about office requests and warranties. Like the others, they hold a
// name and the kind of request. What people wrote is only on the request.

export type OfficeRequestToEmail = {
  id: string
  officeKind: OfficeKind
  subject: string
  /** As it is today, so "pending" only while the manager can answer. */
  status: OfficeStatus
  employeeId: string
  employee: { fullName: string }
  managerId: string | null
}

const things: Record<OfficeKind, string> = {
  equipment: "new equipment",
  repair: "a repair",
  it_help: "IT help",
  stationery: "stationery",
  other: "something for the office",
}

export const officeListPath = "/office-requests"

const pathToAnswer = ({
  id,
  status,
}: Pick<OfficeRequestToEmail, "id" | "status">) =>
  status === "pending" ? `/approvals/office/${id}` : `${officeListPath}/${id}`

/** For a query with emails, whether one asked to answer this office request. */
export const asksToAnswerOffice = (requestId: typeof officeRequests.id) =>
  sql<boolean>`${emails.path} in ('/approvals/office/' || ${requestId}, ${officeListPath + "/"} || ${requestId})`

/** The manager while it waits for them, and otherwise IT. */
const whoAnswers = (
  db: Database,
  today: string,
  { status, managerId }: OfficeRequestToEmail
): Promise<SQL> | SQL =>
  status === "pending"
    ? eq(users.employeeId, managerId!)
    : doesItWork(db, today)

type News = "sent" | "approved" | "message" | "reopened"

const askingKinds = {
  sent: "office_sent",
  approved: "office_approved",
  message: "office_message",
  reopened: "office_message",
} as const

const detailOf = ({ officeKind, subject }: OfficeRequestToEmail) =>
  `${officeKindLabels[officeKind]}: ${subject}`

/** What the bell says to whoever has to do something. */
async function askingNews(
  db: Database,
  request: OfficeRequestToEmail,
  news: News,
  extra = ""
): Promise<NewsToTell> {
  const thing = things[request.officeKind]
  const text = {
    sent: `asked for ${thing}${extra}`,
    approved: `asked for ${thing}, and their manager approved it`,
    message: `wrote about their request for ${thing}`,
    reopened: `says their request for ${thing} isn't solved`,
  }[news]
  return {
    kind: askingKinds[news],
    by: await userOf(db, request.employeeId),
    text,
    detail: detailOf(request),
    path: pathToAnswer(request),
    ...(news !== "message" && { status: "pending" }),
  }
}

/** Nobody has to answer it anymore, or someone else has to. */
export const settleOffice = (db: Database, id: string) =>
  settle(
    db,
    pathToAnswer({ id, status: "pending" }),
    pathToAnswer({ id, status: "new" })
  )

/** Work started on it. This only shows under the bell. */
export async function tellOfficeStarted(
  db: Database,
  today: string,
  request: OfficeRequestToEmail,
  actor: Actor
): Promise<void> {
  await tell(db, today, eq(users.employeeId, request.employeeId), {
    kind: "office_progress",
    by: actor.userId,
    text: `started on your request for ${things[request.officeKind]}`,
    detail: detailOf(request),
    path: ownOfficePath(request.id),
  })
}

const ownOfficePath = (id: string) => `/requests/office/${id}`

/** Asks whoever has to do something now, besides the user who caused it. */
export async function tellWhoAnswersOffice(
  db: Database,
  today: string,
  request: OfficeRequestToEmail,
  news: News,
  actor: Actor
): Promise<void> {
  const who = await whoAnswers(db, today, request)
  const extra = isWithoutManager(request) ? withoutManager : ""
  await tell(
    db,
    today,
    and(who, ne(users.id, actor.userId)),
    await askingNews(db, request, news, extra)
  )
  await emailWhoAnswers(db, today, request, news, actor)
}

const withoutManager = ", and their manager can't answer now"
const isWithoutManager = ({ officeKind, status }: OfficeRequestToEmail) =>
  officeKind === "equipment" && status !== "pending"

async function emailWhoAnswers(
  db: Database,
  today: string,
  request: OfficeRequestToEmail,
  news: News,
  actor?: Actor
): Promise<void> {
  const name = request.employee.fullName
  const thing = things[request.officeKind]
  const asked = `${name} asked for ${thing}`
  const path = pathToAnswer(request)
  const isSomeoneElse = sql`${users.employeeId} is distinct from ${request.employeeId}`

  const words: Record<News, Pick<Email, "subject" | "text">> = {
    sent: {
      subject: `${name} is waiting for your answer`,
      text: `${asked}${isWithoutManager(request) ? withoutManager : ""}.`,
    },
    approved: {
      subject: `${name} is waiting for your answer`,
      text: `${asked}, and their manager approved it.`,
    },
    message: {
      subject: `${name} wrote about a request`,
      text: `${name} wrote about their request for ${thing}.`,
    },
    reopened: {
      subject: `${name} says a request isn't solved`,
      text: `${name} opened their request for ${thing} again, because it isn't solved yet.`,
    },
  }
  if (
    news === "message" &&
    (await wasJustEmailed(db, request.id, path, isSomeoneElse))
  ) {
    return
  }
  await saveFor(
    db,
    today,
    and(
      await whoAnswers(db, today, request),
      actor && ne(users.id, actor.userId)
    ),
    {
      kind: "request_sent",
      subject: words[news].subject,
      text: `${words[news].text} Open the request to see the details and answer it.`,
      button: "Open the request",
      path,
    }
  )
}

/** Tells the person who asked. */
export async function tellOfficeAnswer(
  db: Database,
  today: string,
  request: OfficeRequestToEmail,
  news: "done" | "refused" | "message",
  actor: Actor
): Promise<void> {
  const about = `your request for ${things[request.officeKind]}`
  const path = ownOfficePath(request.id)
  const isThem = eq(users.employeeId, request.employeeId)
  const thing = things[request.officeKind]
  await tell(db, today, isThem, {
    kind: news === "message" ? "office_message" : "office_answered",
    by: actor.userId,
    text: {
      done: `finished your request for ${thing}`,
      refused: `refused your request for ${thing}`,
      message: `wrote about your request for ${thing}`,
    }[news],
    detail: detailOf(request),
    path,
    ...(news !== "message" && { status: news }),
  })
  if (
    news === "message" &&
    (await wasJustEmailed(db, request.id, path, isThem))
  ) {
    return
  }

  const by = await nameOfActor(db, actor)
  const words = {
    done: {
      subject: `Your request for ${things[request.officeKind]} is done`,
      text: `${by} marked ${about} as done. If it isn't solved, you can open it again.`,
    },
    refused: {
      subject: `Your request for ${things[request.officeKind]} was refused`,
      text: `${by} refused ${about}.`,
    },
    message: {
      subject: `New message about ${about}`,
      text: `${by} wrote about ${about}.`,
    },
  }[news]
  await saveFor(db, today, and(isThem, ne(users.id, actor.userId)), {
    kind: "request_answered",
    ...words,
    button: "Open the request",
    path,
  })
}

/**
 * Several messages in a row are one email: whoever gets them had one about this
 * request in the last day, and did nothing on it since.
 */
async function wasJustEmailed(
  db: Database,
  requestId: string,
  path: string,
  /** For the user who did something. */
  isTheirs: SQL
): Promise<boolean> {
  const [email] = await db
    .select({ id: emails.id })
    .from(emails)
    .where(
      and(
        eq(emails.path, path),
        gt(emails.createdAt, sql`now() - interval '1 day'`),
        notExists(
          db
            .select({ id: officeEvents.id })
            .from(officeEvents)
            .innerJoin(users, eq(users.id, officeEvents.userId))
            .where(
              and(
                eq(officeEvents.requestId, requestId),
                gt(officeEvents.at, emails.createdAt),
                isTheirs
              )
            )
        )
      )
    )
    .limit(1)
  return email !== undefined
}

/**
 * The manager can start or stop being able to answer while a request waits.
 * Then whoever has to answer it now hears about it once.
 */
export async function tellMovedOfficeRequests(
  db: Database,
  today: string,
  unapproved: OfficeRequestToEmail[]
): Promise<void> {
  for (const request of unapproved) {
    const news = await askingNews(
      db,
      request,
      "sent",
      isWithoutManager(request) ? withoutManager : ""
    )
    await tell(
      db,
      today,
      and(await whoAnswers(db, today, request), wasNotAsked(news.path)),
      { ...news, kind: "office_moved" }
    )
    const earlier = await db
      .select({ id: emails.id })
      .from(emails)
      .innerJoin(users, eq(users.id, emails.userId))
      .where(
        and(
          eq(emails.kind, "request_sent"),
          eq(emails.path, pathToAnswer(request)),
          await whoAnswers(db, today, request)
        )
      )
      .limit(1)
    if (earlier.length === 0) {
      await emailWhoAnswers(db, today, request, "sent")
    }
  }
}

/** One email for all that came within 30 days of their end since the last one. */
export async function emailEndingWarranties(
  db: Database,
  today: string
): Promise<void> {
  const ending = await findEndingWarranties(
    db,
    today,
    sql`${equipment.warrantyEmailedFor} is distinct from ${equipment.warrantyEndsOn}`
  )
  if (ending.length === 0) return

  const [{ id, name, endsOn }] = ending
  const email =
    ending.length === 1
      ? {
          subject: `The warranty of ${name} ends soon`,
          text: `The warranty of ${name} ends on ${formatDate(endsOn)}. If something is wrong with it, have it repaired before then.`,
          button: "Open the equipment",
          path: `/equipment/${id}`,
        }
      : {
          subject: `${ending.length} warranties end soon`,
          text: `The warranties of ${ending.length} things end within 30 days. If something is wrong with one, have it repaired before then.`,
          button: "See which ones",
          path: "/",
        }
  await db.transaction(async (tx) => {
    const saved = await saveFor(tx, today, await doesItWork(tx, today), {
      kind: "reminder",
      ...email,
    })
    if (saved === 0) return
    await tx
      .update(equipment)
      .set({ warrantyEmailedFor: equipment.warrantyEndsOn })
      .where(
        inArray(
          equipment.id,
          ending.map((one) => one.id)
        )
      )
  })
}

/** For a reminder about one request. */
export const officeReminder = (request: OfficeSummary): Omit<Email, "kind"> => {
  const name = request.employee.fullName
  return {
    subject: `${name} is waiting for your answer`,
    text: `${name} asked for ${things[request.officeKind]} and has waited for your answer for more than two working days. Open the request to see the details and answer it.`,
    button: "Open the request",
    path: pathToAnswer(request),
  }
}
