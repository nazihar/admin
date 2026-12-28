import { and, eq, ne, type SQL } from "drizzle-orm"

import { users } from "../db/schema"
import type { OfficeKind, OfficeStatus } from "../shared/office-requests"
import { officeKindLabels } from "../shared/words"
import type { Actor } from "./actor"
import type { Database } from "./database"
import { nameOfActor } from "./emails"
import { doesItWork } from "./has-role"
import {
  readPaths,
  settle,
  tell,
  userOf,
  wasNotAsked,
  type NewsToTell,
} from "./news"

// News about office requests. Like the others, the emails hold a name and the kind of request. What people wrote is only on the request.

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

const officeListPath = "/office-requests"

const pathToAnswer = ({
  id,
  status,
}: Pick<OfficeRequestToEmail, "id" | "status">) =>
  status === "pending" ? `/approvals/office/${id}` : `${officeListPath}/${id}`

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
  const name = request.employee.fullName
  const subject = {
    sent: `${name} is waiting for your answer`,
    approved: `${name} is waiting for your answer`,
    message: `${name} wrote about a request`,
    reopened: `${name} says a request isn't solved`,
  }[news]
  return {
    kind: askingKinds[news],
    by: await userOf(db, request.employeeId),
    text,
    detail: detailOf(request),
    path: pathToAnswer(request),
    ...(news !== "message" && { status: "pending" }),
    email: {
      subject,
      text: `${name} ${text}. Open the request to see the details and answer it.`,
      button: "Open the request",
    },
  }
}

/** Nobody has to answer it anymore, or someone else has to. */
export const settleOffice = (db: Database, id: string) =>
  settle(db, answerPaths(id))

/** Whoever answers has written back, but still has to do it. */
export const settleMessages = (db: Database, id: string) =>
  settle(db, answerPaths(id), ["office_message"])

const answerPaths = (id: string) => [
  pathToAnswer({ id, status: "pending" }),
  pathToAnswer({ id, status: "new" }),
]

/** Whoever does something with a request has seen its news. */
export const readOffice = (db: Database, actor: Actor, id: string) =>
  readPaths({ db, actor }, [ownOfficePath(id), ...answerPaths(id)])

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
}

const withoutManager = ", and their manager can't answer now"
const isWithoutManager = ({ officeKind, status }: OfficeRequestToEmail) =>
  officeKind === "equipment" && status !== "pending"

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
  const thing = things[request.officeKind]
  const by = await nameOfActor(db, actor)
  const email = {
    done: {
      subject: `Your request for ${thing} is done`,
      text: `${by} marked ${about} as done. If it isn't solved, you can open it again.`,
    },
    refused: {
      subject: `Your request for ${thing} was refused`,
      text: `${by} refused ${about}.`,
    },
    message: {
      subject: `New message about ${about}`,
      text: `${by} wrote about ${about}.`,
    },
  }[news]
  await tell(db, today, eq(users.employeeId, request.employeeId), {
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
    email: { ...email, button: "Open the request" },
  })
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
  }
}
