import { Hono, type Context } from "hono"
import { bodyLimit } from "hono/body-limit"
import { csrf } from "hono/csrf"
import { HTTPException } from "hono/http-exception"
import { routePath } from "hono/route"
import { secureHeaders } from "hono/secure-headers"

import { z } from "zod"

import { refusalStatus, type RefusalBody } from "../shared/refusals"
import { deleteRecord } from "./delete-record"
import { getActivity, listActivityPeople } from "./activity"
import { findActor, requireHr, requireHrOrAdmin, type Actor } from "./actor"
import {
  addConsent,
  addHrNote,
  saveBackground,
  withdrawConsent,
} from "./background"
import {
  addCustomField,
  changeCustomField,
  listCustomFields,
  saveCustomAnswers,
} from "./custom-fields"
import type { AuthService, Identity } from "./auth-service"
import type { Database, OpenDatabase } from "./database"
import {
  cancelPlannedChange,
  changeJob,
  changeStatus,
  editPart,
  saveEmergencyContacts,
} from "./editing"
import {
  addEmployee,
  getEmployee,
  getMe,
  getNewEmployeeOptions,
  listEmployees,
} from "./employees"
import {
  emailDeviceCode,
  forgetOldEmails,
  sendWaitingEmails,
} from "./email-sender"
import {
  addEquipment,
  changeEquipment,
  getEquipment,
  giveEquipment,
  listEquipment,
  saveRepair,
  takeEquipmentBack,
} from "./equipment"
import { exportEquipment, importEquipment } from "./equipment-file"
import { exportEmployees } from "./export"
import { getHome } from "./home"
import { getHomeAttendance } from "./home-attendance"
import { importHolidays } from "./holiday-import"
import { importEmployees } from "./import"
import { parseInput } from "./input"
import { getBalanceSheet, exportBalances, importBalances } from "./leave-import"
import {
  connectionOf,
  deviceInbox,
  getDeviceConnection,
  replaceDeviceAddress,
  type Inboxes,
} from "./attendance-device"
import {
  getAttendanceMonth,
  getAttendanceReport,
  getAttendanceTeam,
} from "./attendance"
import {
  addShift,
  cancelShiftTimes,
  changeAttendanceSettings,
  changeShift,
  getAttendanceSettings,
  saveAttendanceSetup,
  setShiftTimes,
} from "./attendance-settings"
import {
  decideCorrection,
  enterCorrection,
  requestCorrection,
} from "./corrections"
import { getLeaveMonth } from "./leave-calendar"
import {
  cancelLeave,
  shortenLeave,
  decideLeave,
  enterLeave,
  requestLeave,
} from "./leave-requests"
import { correctBalance, getEmployeeLeave } from "./leave"
import {
  addHoliday,
  addLeaveType,
  changeLeaveType,
  changeWorkingWeek,
  getLeaveSettings,
  getHolidays,
  removeHoliday,
} from "./leave-settings"
import {
  addLetter,
  addLetterTemplate,
  changeLetterTemplate,
  draftLetter,
  getLetter,
  listLetterTemplates,
  removeLetter,
} from "./letters"
import { addListEntry, changeListEntry, getLists } from "./lists"
import { freeLimits } from "../shared/limits"
import { emailMornings } from "./morning-email"
import { forgetOldNews, listNews, readNews } from "./news"
import {
  changeNotificationSettings,
  changeOwnNotifications,
  getNotificationSettings,
  getOwnNotifications,
} from "./notification-settings"
import {
  addNotice,
  changeNotice,
  getNotice,
  listNotices,
  readNotice,
  removeNotice,
} from "./notices"
import { revealOfficialId, saveOfficialIds } from "./official-ids"
import {
  checkPass,
  forgetPass,
  listPhotos,
  readPhoto,
  savePass,
  savePhoto,
} from "./photos"
import { addPunches, getUnknownNumbers } from "./punches"
import {
  acceptDocument,
  finishDocument,
  openDocument,
  removeDocument,
  startDocument,
} from "./documents"
import {
  finishAttachedFile,
  listAttachedFiles,
  openAttachedFile,
  removeAttachedFile,
  startAttachedFile,
} from "./attached-files"
import { neonFiles, type FileStore } from "./file-store"
import {
  decideOfficeRequest,
  tellLateOfficeRequests,
  finishOfficeRequest,
  getOfficeRequest,
  giveForOfficeRequest,
  listOfficeRequests,
  markOfficeRequestSeen,
  reopenOfficeRequest,
  sendOfficeRequest,
  startOfficeRequest,
  withdrawOfficeRequest,
  writeOnOfficeRequest,
} from "./office-requests"
import { tellStartedJobs } from "./record-news"
import { Refusal } from "./refusal"
import { exportOfficeRequests, exportRequests } from "./request-export"
import { tellLateRequests, getRequest, listRequests } from "./request-lists"
import {
  decideProfileChange,
  kindOfRequest,
  parseDecision,
  suggestChange,
  withdrawRequest,
} from "./requests"
import {
  forgetSession,
  isTooOld,
  makeCode as randomCode,
  readDevice,
  readSession,
  saveDevice,
  saveSession,
  sendCode,
  setPassword,
  signIn,
  type SignedInHere,
  type SignInContext,
} from "./sign-in"
import {
  addMemo,
  cancelMemo,
  changeMemoCopies,
  deleteMemoDraft,
  finishMemoFile,
  markMemoSeen,
  approveMemo,
  memoFileKinds,
  openMemoFile,
  publishMemo,
  readMemoSignatures,
  removeMemoAttachment,
  replaceApprover,
  returnMemo,
  saveMemoDraft,
  signMemo,
  startMemoFile,
  takeBackMemo,
} from "./memo-changes"
import {
  answerWithoutKey,
  answerWord,
  closeWord,
  getWordState,
  openInWord,
} from "./word-link"
import { handOverMemos } from "./memo-handover"
import { finishPaperFile, savePaper, startPaperFile } from "./memo-paper"
import {
  addTemplateDraft,
  listMemoTemplates,
  openTemplateDraft,
  removeMemoTemplate,
  saveMemoTemplate,
  startMemo,
  startTemplateFromMemo,
} from "./memo-templates"
import {
  addMark,
  changeMarkText,
  deleteMark,
  listMarks,
  replyToMark,
  resolveMark,
  shareMark,
  unshareMark,
} from "./memo-marks"
import {
  getLastSigners,
  getMemo,
  listMemoPeople,
  listMemos,
  listWaitingMemos,
} from "./memos"
import { getOwnSignature, saveSignature } from "./signatures"
import { getUsage } from "./usage"
import { changeLoginEmail, changeUser, giveLogin, listUsers } from "./users"
import {
  addTask,
  addTaskStep,
  assignTask,
  changeTask,
  changeTaskStep,
  commentOnTask,
  handBackTask,
  markTaskSeen,
  moveTask,
  takeTask,
  unfollowTask,
} from "./task-changes"
import {
  checkTaskDay,
  getTask,
  listTasks,
  listTeamTasks,
  listWaitingTasks,
} from "./tasks"
import {
  addProject,
  changeProject,
  closeProject,
  getProject,
  listProjects,
  listExpectedPeople,
  moveProject,
} from "./projects"
import { handOverWork } from "./handover"
import { startFromTemplate } from "./start-project"
import {
  addTemplate,
  addTemplateTask,
  changeTemplate,
  changeTemplateTask,
  getTemplate,
  listTemplates,
  removeTemplate,
  removeTemplateTask,
} from "./templates"
import { moveWaiting } from "./waiting-punches"
import { filePlaces } from "../shared/files"
import { officeToday } from "../shared/today"

export type Bindings = {
  APP_ENV: string
  /** A secret, so it is not in wrangler.jsonc. */
  DATABASE_URL?: string
  /** Also a secret. See worker/encryption.ts. */
  ID_ENCRYPTION_KEY?: string
  /** Also a secret, so that nobody can go around our own checks. */
  NEON_AUTH_URL?: string
  /** An address that Neon sign-in accepts calls from. */
  AUTH_ORIGIN?: string
  /** A secret. Nothing is sent until this and the next two are set. */
  RESEND_API_KEY?: string
  EMAIL_FROM?: string
  SITE_ADDRESS?: string
  /** How many emails this site may send in a day. */
  EMAILS_A_DAY?: string
  /** How many of all emails can be codes, which anyone can ask for. */
  CODES_A_DAY?: string
  /** Counts the tries to sign in from one internet connection. */
  SIGN_IN_LIMIT?: {
    idFromName(name: string): unknown
    get(id: unknown): { take: () => Promise<boolean> }
  }
  /** Secrets for the storage of files. See worker/file-store.ts. */
  FILES_ADDRESS?: string
  FILES_KEY_ID?: string
  FILES_KEY?: string
  /** Where the attendance device's punches wait. Not there in tests. */
  DEVICE_INBOX?: Inboxes
  /** "on" where made-up punches stand in for a device: the test site. */
  SAMPLE_DEVICE?: string
}

type AppEnv = {
  Bindings: Bindings
  Variables: { db: Database; actor: Actor; today: string }
}
type AppContext = Context<AppEnv>

type Services = {
  connectAuth: (env: Bindings) => AuthService
  /** Instead of the session cookie. For tests and the local app only. */
  identify?: (request: Request) => Promise<Identity | null>
  openDatabase: (env: Bindings) => Promise<OpenDatabase>
  /** Emails the code for a new device. Tests don't send it. */
  emailCode?: (env: Bindings, email: string, code: string) => Promise<void>
  /** Only the local app always makes the same one. */
  makeCode?: () => string
  /** Instead of Neon's storage. For tests and the local app only. */
  fileStore?: FileStore
}

function neonStore({ FILES_ADDRESS, FILES_KEY_ID, FILES_KEY }: Bindings) {
  if (!FILES_ADDRESS || !FILES_KEY_ID || !FILES_KEY) {
    throw new Error("The key for files is missing")
  }
  return neonFiles({
    address: FILES_ADDRESS,
    keyId: FILES_KEY_ID,
    key: FILES_KEY,
  })
}

const emailSettings = ({
  RESEND_API_KEY: key,
  EMAIL_FROM: from,
  SITE_ADDRESS: site,
  ...env
}: Bindings) =>
  key && from && site ? { key, from, site, most: mostEmails(env) } : null

async function sendDeviceCode(env: Bindings, email: string, code: string) {
  const settings = emailSettings(env)
  if (!settings) throw new Error("The settings for emails are missing")
  await emailDeviceCode(settings, email, code)
}

/** The test site and the live one share the free emails of a day. */
const mostEmails = ({ EMAILS_A_DAY: most }: Pick<Bindings, "EMAILS_A_DAY">) =>
  most ? Number(most) : freeLimits.emails.most

/** Work that nobody waits for. Emails that fail stay for the next time. */
async function inBackground(
  env: Bindings,
  openDatabase: Services["openDatabase"],
  work: (db: Database) => Promise<void>
): Promise<void> {
  try {
    const { db, close } = await openDatabase(env)
    try {
      await work(db)
    } finally {
      await close()
    }
  } catch (error) {
    // Messages can contain personal data.
    console.error("Work in the background failed", {
      name: (error as Error).name,
    })
  }
}

/** Shortly after the free limit for emails starts again. See wrangler.jsonc. */
export const runDaily = (
  env: Bindings,
  openDatabase: Services["openDatabase"]
) =>
  inBackground(env, openDatabase, async (db) => {
    await forgetOldEmails(db)
    await forgetOldNews(db)
    await tellStartedJobs(db, officeToday(), officeToday())
    await tellLateRequests(db, officeToday())
    await tellLateOfficeRequests(db, officeToday())
    await handOverWork(db, officeToday())
    await handOverMemos(db, officeToday())
    const settings = emailSettings(env)
    const calls = (await connectionOf(env))?.devices.map(({ seenAt }) => seenAt)
    await emailMornings(db, officeToday(), {
      most: mostEmails(env),
      deviceSeenAt: calls?.sort().at(-1),
    })
    if (settings) await sendWaitingEmails(db, settings)
  })

export function createApp({
  connectAuth,
  identify,
  openDatabase,
  emailCode = sendDeviceCode,
  makeCode = randomCode,
  fileStore,
}: Services) {
  const app = new Hono<AppEnv>().basePath("/api")

  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"] },
      xFrameOptions: "DENY",
    })
  )

  // Employee data must never be kept by a browser or a proxy, except photos.
  app.use(async (c, next) => {
    await next()
    if (!c.res.headers.has("Cache-Control")) {
      c.header("Cache-Control", "no-store")
    }
  })

  // Word can't sign in, and sends no header that says where it comes from. The
  // key in the address stands for both. See worker/word-link.ts.
  app.all("/word/*", async (c) => {
    const [, key = ""] = c.req.path.split("/word/")
    const simple = answerWithoutKey(c.req.raw, key)
    if (simple) return simple
    const { db, close } = await openDatabase(c.env)
    try {
      return await answerWord(c.req.raw, key, {
        db,
        files: {
          store: fileStore ?? neonStore(c.env),
          secret: c.env.ID_ENCRYPTION_KEY,
        },
        today: officeToday(),
      })
    } finally {
      await close()
    }
  })

  app.use(csrf())

  // Files go straight to the storage, so nothing here is large.
  app.use(
    bodyLimit({
      maxSize: 5 * 1024 * 1024,
      onError: (c) => c.json({ error: "invalid" } satisfies RefusalBody, 413),
    })
  )

  app.get("/health", (c) => c.json({ ok: true, environment: c.env.APP_ENV }))

  const input = (c: AppContext): Promise<unknown> =>
    c.req.json<unknown>().catch(() => null)

  /** After the answer, on a connection of its own, so that nobody waits for it. */
  const sendEmails = (c: AppContext) => {
    const settings = emailSettings(c.env)
    if (!settings) return
    c.executionCtx.waitUntil(
      inBackground(c.env, openDatabase, (db) => sendWaitingEmails(db, settings))
    )
  }

  /**
   * Before the database is asked. Each person has stricter limits in
   * worker/sign-in.ts, so people can still sign in if this doesn't answer.
   */
  const limitVisitor = async (c: AppContext) => {
    const connection = c.req.header("CF-Connecting-IP")
    const limits = c.env.SIGN_IN_LIMIT
    if (!connection || !limits) return
    const isAllowed = await limits
      .get(limits.idFromName(connection))
      .take()
      .catch((error: Error) => {
        console.error("Tries could not be counted", { name: error.name })
        return true
      })
    if (!isAllowed) throw new Refusal("too_many_tries")
  }

  const saveSignIn = (c: AppContext, { token, device }: SignedInHere) => {
    saveSession(c, token)
    saveDevice(c, device)
  }

  /** For the few things someone can do before they are signed in. */
  async function signingIn<T>(
    c: AppContext,
    work: (context: SignInContext, input: unknown) => Promise<T>
  ): Promise<T> {
    await limitVisitor(c)
    const body = await input(c)
    const { db, close } = await openDatabase(c.env)
    try {
      const auth = connectAuth(c.env)
      return await work(
        {
          db,
          auth,
          today: officeToday(),
          device: readDevice(c),
          codesADay: Number(c.env.CODES_A_DAY ?? 60),
          makeCode,
          emailCode: (email, code) => emailCode(c.env, email, code),
        },
        body
      )
    } finally {
      await close()
    }
  }

  app.post("/sign-in", async (c) => {
    saveSignIn(c, await signingIn(c, signIn))
    return c.body(null, 204)
  })

  app.post("/sign-in/code", async (c) => {
    await signingIn(c, sendCode)
    return c.body(null, 204)
  })

  app.post("/sign-in/password", async (c) => {
    saveSignIn(c, await signingIn(c, setPassword))
    return c.body(null, 204)
  })

  app.post("/sign-out", async (c) => {
    const token = readSession(c)
    forgetSession(c)
    forgetPass(c)
    if (token) await connectAuth(c.env).signOut(token)
    return c.body(null, 204)
  })

  // Photos have their own pass. See worker/photos.ts.
  app.get("/photos/:id", async (c) => {
    const userId = await checkPass(c, c.env.ID_ENCRYPTION_KEY)
    const { db, close } = await openDatabase(c.env)
    try {
      const photo = await readPhoto(
        db,
        officeToday(),
        userId,
        c.req.param("id")
      )
      // A changed photo gets a new address, so a browser asks for each once.
      return c.body(photo, 200, {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=31536000, immutable",
      })
    } finally {
      await close()
    }
  })

  // Everything below needs a signed-in person whom HR has invited.
  app.use(async (c, next) => {
    const token = readSession(c)
    const identity = identify
      ? await identify(c.req.raw)
      : token
        ? await connectAuth(c.env).find(token)
        : null
    if (!identity) throw new Refusal("not_signed_in")

    const { db, close } = await openDatabase(c.env)
    try {
      const today = officeToday()
      const actor = await findActor(db, identity.id, today)
      if (!actor || isTooOld(actor, identity))
        throw new Refusal("not_signed_in")

      c.set("db", db)
      c.set("today", today)
      c.set("actor", actor)
      await next()
    } finally {
      await close()
    }
  })

  /**
   * Before a page that shows or uses punches. The database is awake for it anyway. If
   * it fails, the page shows what is there, and the punches keep waiting.
   */
  const bringPunches = async (c: AppContext) => {
    try {
      const inbox = deviceInbox(c.env)
      if (inbox) await moveWaiting(inbox, c.var.db, 5)
    } catch (error) {
      console.error("Punches could not be copied", {
        name: (error as Error).name,
      })
    }
  }

  const editing = (c: AppContext) => ({
    db: c.var.db,
    actor: c.var.actor,
    today: c.var.today,
    code: c.req.param("code") ?? "",
  })

  app.get("/me", async (c) =>
    c.json(await getMe(c.var.db, c.var.actor, c.var.today))
  )

  app.get("/home", async (c) =>
    c.json(await getHome(c.var.db, c.var.actor, c.var.today))
  )

  app.get("/home/attendance", async (c) => {
    await bringPunches(c)
    const { db, actor, today } = c.var
    const connection = await connectionOf(c.env)
    return c.json(await getHomeAttendance(db, actor, today, connection))
  })

  app.get("/photos", async (c) => {
    const photos = await listPhotos(c.var.db, c.var.actor, c.var.today)
    await savePass(c, c.var.actor, c.env.ID_ENCRYPTION_KEY)
    return c.json(photos)
  })

  app.get("/employees", async (c) =>
    c.json(await listEmployees(c.var.db, c.var.actor, c.var.today))
  )

  app.post("/employees", async (c) => {
    const { db, actor, today } = c.var
    const added = await addEmployee(db, actor, today, await input(c))
    sendEmails(c)
    return c.json(added, 201)
  })

  app.post("/employees/import", async (c) => {
    const { db, actor, today } = c.var
    const result = await importEmployees(db, actor, today, await input(c))
    if (result.added) sendEmails(c)
    return c.json(result)
  })

  // Not a GET, because every export is written to the activity log.
  app.post("/employees/export", async (c) => {
    const { db, actor, today } = c.var
    return c.json(await exportEmployees(db, actor, today, await input(c)))
  })

  app.get("/employees/new", async (c) =>
    c.json(await getNewEmployeeOptions(c.var.db, c.var.actor))
  )

  app.get("/employees/:code", async (c) =>
    c.json(
      await getEmployee(c.var.db, c.var.actor, c.req.param("code"), c.var.today)
    )
  )

  app.put("/employees/:code/emergency-contacts", async (c) => {
    await saveEmergencyContacts(editing(c), await input(c))
    return c.body(null, 204)
  })

  app.put("/employees/:code/photo", async (c) => {
    await savePhoto(editing(c), new Uint8Array(await c.req.arrayBuffer()))
    return c.body(null, 204)
  })

  app.delete("/employees/:code", async (c) => {
    await deleteRecord(editing(c))
    return c.body(null, 204)
  })

  app.delete("/employees/:code/photo", async (c) => {
    await savePhoto(editing(c), null)
    return c.body(null, 204)
  })

  app.put("/employees/:code/background", async (c) => {
    await saveBackground(editing(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/employees/:code/consents", async (c) => {
    await addConsent(editing(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/employees/:code/consents/:id/withdraw", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await withdrawConsent(editing(c), id, await input(c))
    return c.body(null, 204)
  })

  app.post("/employees/:code/notes", async (c) => {
    await addHrNote(editing(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/employees/:code/job", async (c) => {
    await changeJob(editing(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/employees/:code/status", async (c) => {
    await changeStatus(editing(c), await input(c))
    return c.body(null, 204)
  })

  app.delete("/employees/:code/:kind{job|status}/:date", async (c) => {
    const kind = c.req.param("kind") === "job" ? "job" : "status"
    const date = parseInput(z.iso.date(), c.req.param("date"))
    await cancelPlannedChange(editing(c), kind, date)
    return c.body(null, 204)
  })

  const withKey = (c: AppContext) => ({
    ...editing(c),
    idKey: c.env.ID_ENCRYPTION_KEY,
  })

  app.patch("/employees/:code/officialIds", async (c) => {
    await saveOfficialIds(withKey(c), await input(c))
    return c.body(null, 204)
  })

  // Not a GET, because looking is written to the activity log.
  app.post("/employees/:code/officialIds/:field/reveal", async (c) =>
    c.json(await revealOfficialId(withKey(c), c.req.param("field")))
  )

  const withFiles = (c: AppContext) => ({
    ...editing(c),
    files: {
      store: fileStore ?? neonStore(c.env),
      secret: c.env.ID_ENCRYPTION_KEY,
    },
  })

  app.post("/employees/:code/documents", async (c) =>
    c.json(await startDocument(withFiles(c), await input(c)), 201)
  )

  // Not a GET, because opening one is written to the activity log.
  app.post("/employees/:code/documents/:id/open", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    return c.json(await openDocument(withFiles(c), id))
  })

  app.post("/employees/:code/documents/:id/finish", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await finishDocument(withFiles(c), id)
    return c.body(null, 204)
  })

  app.post("/employees/:code/documents/:id/accept", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await acceptDocument(editing(c), id)
    return c.body(null, 204)
  })

  app.delete("/employees/:code/documents/:id", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await removeDocument(editing(c), id)
    return c.body(null, 204)
  })

  const placeOf = (c: AppContext) => ({
    place: parseInput(z.enum(filePlaces), c.req.param("place")),
    id: parseInput(z.uuid(), c.req.param("placeId")),
  })

  // Whoever sees the request, thing, notice or task: see attached-files.ts.
  app.get("/files/:place/:placeId", async (c) =>
    c.json(await listAttachedFiles(editing(c), placeOf(c)))
  )

  app.post("/files/:place/:placeId", async (c) =>
    c.json(
      await startAttachedFile(withFiles(c), placeOf(c), await input(c)),
      201
    )
  )

  app.post("/files/:place/:placeId/:id/open", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    return c.json(await openAttachedFile(withFiles(c), placeOf(c), id))
  })

  app.post("/files/:place/:placeId/:id/finish", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await finishAttachedFile(withFiles(c), placeOf(c), id)
    return c.body(null, 204)
  })

  app.delete("/files/:place/:placeId/:id", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await removeAttachedFile(editing(c), placeOf(c), id)
    return c.body(null, 204)
  })

  app.put("/employees/:code/attendance-setup", async (c) => {
    // Those that wait belong to whoever has the number until now.
    await bringPunches(c)
    await saveAttendanceSetup(editing(c), await input(c))
    return c.body(null, 204)
  })

  app.patch("/employees/:code/customFields", async (c) => {
    await saveCustomAnswers(editing(c), await input(c))
    return c.body(null, 204)
  })

  app.patch("/employees/:code/:part", async (c) => {
    const part = c.req.param("part")
    const saved = await editPart(editing(c), part, await input(c))
    // A corrected address can move an invitation.
    if (part === "work") sendEmails(c)
    return c.json(saved)
  })

  app.get("/lists", async (c) => c.json(await getLists(c.var.db, c.var.actor)))

  app.post("/lists/:list", async (c) =>
    c.json(
      await addListEntry(
        c.var.db,
        c.var.actor,
        c.req.param("list"),
        await input(c)
      ),
      201
    )
  )

  app.patch("/lists/:list/:id", async (c) => {
    const { list, id } = c.req.param()
    await changeListEntry(c.var.db, c.var.actor, list, id, await input(c))
    return c.body(null, 204)
  })

  app.get("/custom-fields", async (c) =>
    c.json(await listCustomFields(c.var.db, c.var.actor))
  )

  app.post("/custom-fields", async (c) => {
    await addCustomField(c.var.db, c.var.actor, await input(c))
    return c.body(null, 204)
  })

  app.patch("/custom-fields/:id", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await changeCustomField(c.var.db, c.var.actor, id, await input(c))
    return c.body(null, 204)
  })

  app.get("/employees/:code/leave", async (c) =>
    c.json(await getEmployeeLeave(editing(c), { year: c.req.query("year") }))
  )

  app.post("/employees/:code/leave", async (c) => {
    await correctBalance(editing(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/employees/:code/leave-requests", async (c) => {
    const id = await enterLeave(editing(c), await input(c))
    sendEmails(c)
    return c.json({ id }, 201)
  })

  app.post("/employees/:code/attendance-corrections", async (c) => {
    const id = await enterCorrection(editing(c), await input(c))
    sendEmails(c)
    return c.json({ id }, 201)
  })

  app.get("/employees/:code/attendance", async (c) => {
    await bringPunches(c)
    return c.json(await getAttendanceMonth(editing(c), c.req.query()))
  })

  app.get("/attendance", async (c) => {
    await bringPunches(c)
    const { db, actor, today } = c.var
    return c.json(await getAttendanceTeam(db, actor, today, c.req.query()))
  })

  // Not a GET, because opening it is written to the activity log.
  app.post("/attendance/report", async (c) => {
    await bringPunches(c)
    const { db, actor, today } = c.var
    return c.json(await getAttendanceReport(db, actor, today, await input(c)))
  })

  app.get("/leave-settings", async (c) => {
    requireHr(c.var.actor)
    return c.json(await getLeaveSettings(c.var.db))
  })

  app.post("/leave-types", async (c) => {
    await addLeaveType(c.var.db, c.var.actor, await input(c))
    return c.body(null, 204)
  })

  app.patch("/leave-types/:id", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await changeLeaveType(c.var.db, c.var.actor, id, await input(c))
    return c.body(null, 204)
  })

  // Everyone may know when the office is closed.
  app.get("/holidays", async (c) => c.json(await getHolidays(c.var.db)))

  app.post("/holidays", async (c) => {
    await addHoliday(c.var.db, c.var.actor, await input(c))
    return c.body(null, 204)
  })

  app.post("/holidays/import", async (c) =>
    c.json(await importHolidays(c.var.db, c.var.actor, await input(c)))
  )

  app.delete("/holidays/:date", async (c) => {
    await removeHoliday(c.var.db, c.var.actor, c.req.param("date"))
    return c.body(null, 204)
  })

  app.patch("/working-week", async (c) => {
    await changeWorkingWeek(c.var.db, c.var.actor, await input(c))
    return c.body(null, 204)
  })

  app.get("/attendance-settings", async (c) => {
    requireHrOrAdmin(c.var.actor)
    return c.json(await getAttendanceSettings(c.var.db))
  })

  app.patch("/attendance-settings", async (c) => {
    await changeAttendanceSettings(c.var.db, c.var.actor, await input(c))
    // An earlier start needs the punches that were left out before.
    await deviceInbox(c.env)?.sendAgain()
    return c.body(null, 204)
  })

  app.post("/punches", async (c) =>
    c.json(await addPunches(c.var.db, c.var.actor, await input(c)))
  )

  app.get("/punches/unknown", async (c) => {
    await bringPunches(c)
    return c.json(await getUnknownNumbers(c.var.db, c.var.actor, c.var.today))
  })

  app.get("/attendance-device", async (c) =>
    c.json(await getDeviceConnection(c.var.actor, deviceInbox(c.env)))
  )

  app.post("/attendance-device/address", async (c) => {
    const { db, actor } = c.var
    await replaceDeviceAddress(db, actor, deviceInbox(c.env), await input(c))
    return c.body(null, 204)
  })

  app.post("/shifts", async (c) => {
    const { db, actor, today } = c.var
    return c.json(await addShift(db, actor, today, await input(c)), 201)
  })

  app.patch("/shifts/:id", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await changeShift(c.var.db, c.var.actor, id, await input(c))
    return c.body(null, 204)
  })

  app.put("/shifts/:id/times", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await setShiftTimes(c.var.db, c.var.actor, id, await input(c))
    return c.body(null, 204)
  })

  app.delete("/shifts/:id/times/:date", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    const date = parseInput(z.iso.date(), c.req.param("date"))
    const { db, actor, today } = c.var
    await cancelShiftTimes(db, actor, today, id, date)
    return c.body(null, 204)
  })

  /** Whether someone asks for what a list leaves out because it is old. */
  const wantsAll = (c: AppContext) => c.req.query("all") !== undefined

  const idOf = (c: AppContext) => parseInput(z.uuid(), c.req.param("id"))

  app.get("/news", async (c) => c.json(await listNews(c.var, wantsAll(c))))

  app.post("/news/read", async (c) => {
    await readNews(c.var, await input(c))
    return c.body(null, 204)
  })

  app.get("/own-notifications", async (c) =>
    c.json(await getOwnNotifications(c.var))
  )

  app.put("/own-notifications", async (c) => {
    await changeOwnNotifications(c.var, await input(c))
    return c.body(null, 204)
  })

  app.get("/notification-settings", async (c) =>
    c.json(await getNotificationSettings(c.var, mostEmails(c.env)))
  )

  app.patch("/notification-settings", async (c) => {
    await changeNotificationSettings(c.var, await input(c))
    return c.body(null, 204)
  })

  app.get("/equipment", async (c) => c.json(await listEquipment(c.var)))

  app.post("/equipment", async (c) =>
    c.json({ id: await addEquipment(c.var, await input(c)) }, 201)
  )

  app.post("/equipment/import", async (c) => {
    const result = await importEquipment(c.var, await input(c))
    if (result.added) sendEmails(c)
    return c.json(result)
  })

  // Not a GET, because every export is written to the activity log.
  app.post("/equipment/export", async (c) =>
    c.json(await exportEquipment(c.var, await input(c)))
  )

  app.get("/equipment/:id", async (c) =>
    c.json(await getEquipment(c.var, idOf(c)))
  )

  app.patch("/equipment/:id", async (c) => {
    await changeEquipment(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/equipment/:id/give", async (c) => {
    await giveEquipment(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/equipment/:id/return", async (c) => {
    await takeEquipmentBack(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/equipment/:id/repairs", async (c) => {
    await saveRepair(c.var, idOf(c), null, await input(c))
    return c.body(null, 204)
  })

  app.put("/equipment/:id/repairs/:repairId", async (c) => {
    const repairId = parseInput(z.uuid(), c.req.param("repairId"))
    await saveRepair(c.var, idOf(c), repairId, await input(c))
    return c.body(null, 204)
  })

  app.get("/notices", async (c) => c.json(await listNotices(c.var)))

  app.post("/notices", async (c) =>
    c.json({ id: await addNotice(c.var, await input(c)) }, 201)
  )

  app.get("/notices/:id", async (c) => c.json(await getNotice(c.var, idOf(c))))

  app.patch("/notices/:id", async (c) => {
    await changeNotice(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.delete("/notices/:id", async (c) => {
    await removeNotice(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.post("/notices/:id/read", async (c) => {
    await readNotice(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.get("/letter-templates", async (c) =>
    c.json(await listLetterTemplates(c.var.db, c.var.actor))
  )

  app.post("/letter-templates", async (c) => {
    await addLetterTemplate(c.var.db, c.var.actor, await input(c))
    return c.body(null, 204)
  })

  app.patch("/letter-templates/:id", async (c) => {
    await changeLetterTemplate(c.var.db, c.var.actor, idOf(c), await input(c))
    return c.body(null, 204)
  })

  // Not a GET, because it uses private details, which is logged.
  app.post("/employees/:code/letters/draft", async (c) =>
    c.json(await draftLetter(editing(c), await input(c)))
  )

  app.post("/employees/:code/letters", async (c) =>
    c.json({ id: await addLetter(editing(c), await input(c)) }, 201)
  )

  app.get("/letters/:id", async (c) => c.json(await getLetter(c.var, idOf(c))))

  app.delete("/letters/:id", async (c) => {
    await removeLetter(c.var, idOf(c))
    return c.body(null, 204)
  })

  // Not a GET, because every export is written to the activity log. It stands
  // before the sections below, which have the same kind of address.
  app.post("/requests/export", async (c) =>
    c.json(await exportRequests(c.var, await input(c)))
  )

  app.get("/requests", async (c) =>
    c.json(await listRequests(c.var.db, c.var.actor, c.var.today, wantsAll(c)))
  )

  app.get("/tasks", async (c) => c.json(await listTasks(c.var, wantsAll(c))))

  app.get("/tasks/waiting", async (c) => c.json(await listWaitingTasks(c.var)))

  app.get("/tasks/team", async (c) =>
    c.json(await listTeamTasks(c.var, wantsAll(c)))
  )

  app.get("/projects", async (c) => c.json(await listProjects(c.var)))

  app.post("/projects", async (c) =>
    c.json({ id: await addProject(c.var, await input(c)) }, 201)
  )

  app.get("/projects/expected", async (c) =>
    c.json(await listExpectedPeople(c.var))
  )

  app.get("/projects/:id", async (c) =>
    c.json(await getProject(c.var, idOf(c)))
  )

  app.patch("/projects/:id", async (c) => {
    await changeProject(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/projects/:id/move", async (c) => {
    await moveProject(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/projects/:id/close", async (c) => {
    await closeProject(c.var, idOf(c), true)
    return c.body(null, 204)
  })

  app.post("/projects/:id/reopen", async (c) => {
    await closeProject(c.var, idOf(c), false)
    return c.body(null, 204)
  })

  app.get("/templates", async (c) => c.json(await listTemplates(c.var)))

  app.post("/templates", async (c) =>
    c.json({ id: await addTemplate(c.var, await input(c)) }, 201)
  )

  app.get("/templates/:id", async (c) =>
    c.json(await getTemplate(c.var, idOf(c)))
  )

  app.patch("/templates/:id", async (c) => {
    await changeTemplate(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.delete("/templates/:id", async (c) => {
    await removeTemplate(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.post("/templates/:id/start", async (c) =>
    c.json({ id: await startFromTemplate(c.var, idOf(c), await input(c)) }, 201)
  )

  app.post("/templates/:id/tasks", async (c) => {
    await addTemplateTask(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  const taskIdOf = (c: AppContext) =>
    parseInput(z.uuid(), c.req.param("taskId"))

  app.put("/templates/:id/tasks/:taskId", async (c) => {
    await changeTemplateTask(c.var, idOf(c), taskIdOf(c), await input(c))
    return c.body(null, 204)
  })

  app.delete("/templates/:id/tasks/:taskId", async (c) => {
    await removeTemplateTask(c.var, idOf(c), taskIdOf(c))
    return c.body(null, 204)
  })

  const withAuth = (c: AppContext) => ({ ...c.var, auth: connectAuth(c.env) })
  const withSecret = (c: AppContext) => ({
    ...c.var,
    secret: c.env.ID_ENCRYPTION_KEY,
  })

  app.get("/signature", async (c) =>
    c.json(await getOwnSignature(withSecret(c)))
  )

  app.put("/signature", async (c) => {
    const image = new Uint8Array(await c.req.arrayBuffer())
    await saveSignature(withSecret(c), image)
    return c.body(null, 204)
  })

  app.delete("/signature", async (c) => {
    await saveSignature(withSecret(c), null)
    return c.body(null, 204)
  })

  app.get("/memos", async (c) => c.json(await listMemos(c.var)))

  app.get("/memos/waiting", async (c) => c.json(await listWaitingMemos(c.var)))

  app.get("/memos/people", async (c) => c.json(await listMemoPeople(c.var)))

  app.get("/memos/last-signers", async (c) =>
    c.json(await getLastSigners(c.var))
  )

  app.post("/memos", async (c) =>
    c.json({ id: await addMemo(c.var, await input(c)) }, 201)
  )

  app.post("/memos/start", async (c) =>
    c.json({ id: await startMemo(c.var, await input(c)) }, 201)
  )

  app.get("/memo-templates", async (c) =>
    c.json(await listMemoTemplates(c.var))
  )

  app.get("/memo-templates/people", async (c) =>
    c.json(await listMemoPeople(c.var, { withSelf: true }))
  )

  // A template is prepared like a memo, so the rest is under /memos/:id.
  app.post("/memo-templates/drafts", async (c) =>
    c.json({ id: await addTemplateDraft(c.var, await input(c)) }, 201)
  )

  app.post("/memo-templates/drafts/from-memo", async (c) =>
    c.json({ id: await startTemplateFromMemo(c.var, await input(c)) }, 201)
  )

  app.post("/memo-templates/drafts/:id/save", async (c) => {
    await saveMemoTemplate(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.post("/memo-templates/:id/draft", async (c) =>
    c.json(await openTemplateDraft(c.var, idOf(c)), 201)
  )

  app.delete("/memo-templates/:id", async (c) => {
    await removeMemoTemplate(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.get("/memos/:id", async (c) => c.json(await getMemo(c.var, idOf(c))))

  app.put("/memos/:id", async (c) => {
    await saveMemoDraft(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.delete("/memos/:id", async (c) => {
    await deleteMemoDraft(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.put("/memos/:id/copied", async (c) => {
    await changeMemoCopies(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/memos/:id/publish", async (c) => {
    await publishMemo(withAuth(c), idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/memos/:id/sign", async (c) => {
    await signMemo(withAuth(c), idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/memos/:id/approve", async (c) => {
    await approveMemo(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.put("/memos/:id/paper", async (c) => {
    await savePaper(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/memos/:id/paper", async (c) =>
    c.json(await startPaperFile(withFiles(c), idOf(c), await input(c)), 201)
  )

  app.post("/memos/:id/return", async (c) => {
    await returnMemo(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/memos/:id/take-back", async (c) => {
    await takeBackMemo(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.post("/memos/:id/cancel", async (c) => {
    await cancelMemo(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/memos/:id/replace", async (c) => {
    await replaceApprover(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/memos/:id/seen", async (c) => {
    await markMemoSeen(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  const otherIdOf = (c: AppContext, name: string) =>
    parseInput(z.uuid(), c.req.param(name))

  app.get("/memos/:id/signatures/:version", async (c) =>
    c.json(
      await readMemoSignatures(withSecret(c), idOf(c), otherIdOf(c, "version"))
    )
  )

  app.post("/memos/:id/files/:file/open", async (c) =>
    c.json(await openMemoFile(withFiles(c), idOf(c), otherIdOf(c, "file")))
  )

  app.post("/memos/:id/paper/:file/finish", async (c) => {
    await finishPaperFile(withFiles(c), idOf(c), otherIdOf(c, "file"))
    return c.body(null, 204)
  })

  for (const kind of memoFileKinds) {
    app.post(`/memos/:id/${kind}`, async (c) =>
      c.json(
        await startMemoFile(withFiles(c), idOf(c), kind, await input(c)),
        201
      )
    )

    app.post(`/memos/:id/${kind}/:file/finish`, async (c) => {
      const fileId = otherIdOf(c, "file")
      const about = await input(c)
      await finishMemoFile(withFiles(c), idOf(c), kind, fileId, about)
      return c.body(null, 204)
    })
  }

  app.get("/memos/:id/in-word", async (c) =>
    c.json(await getWordState(c.var, idOf(c)))
  )

  app.post("/memos/:id/in-word", async (c) =>
    c.json(await openInWord(withFiles(c), idOf(c)), 201)
  )

  app.delete("/memos/:id/in-word", async (c) =>
    c.json(await closeWord(c.var, idOf(c)))
  )

  app.delete("/memos/:id/attachment/:file", async (c) => {
    await removeMemoAttachment(c.var, idOf(c), otherIdOf(c, "file"))
    return c.body(null, 204)
  })

  app.get("/memos/:id/marks", async (c) =>
    c.json(await listMarks(c.var, idOf(c)))
  )

  app.post("/memos/:id/marks", async (c) => {
    const id = await addMark(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.json({ id }, 201)
  })

  app.put("/memos/:id/marks/:mark", async (c) => {
    await changeMarkText(c.var, idOf(c), otherIdOf(c, "mark"), await input(c))
    return c.body(null, 204)
  })

  app.delete("/memos/:id/marks/:mark", async (c) => {
    await deleteMark(c.var, idOf(c), otherIdOf(c, "mark"))
    return c.body(null, 204)
  })

  app.post("/memos/:id/marks/:mark/share", async (c) => {
    await shareMark(c.var, idOf(c), otherIdOf(c, "mark"))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/memos/:id/marks/:mark/unshare", async (c) => {
    await unshareMark(c.var, idOf(c), otherIdOf(c, "mark"))
    return c.body(null, 204)
  })

  app.post("/memos/:id/marks/:mark/resolve", async (c) => {
    await resolveMark(c.var, idOf(c), otherIdOf(c, "mark"), await input(c))
    return c.body(null, 204)
  })

  app.post("/memos/:id/marks/:mark/replies", async (c) => {
    await replyToMark(c.var, idOf(c), otherIdOf(c, "mark"), await input(c))
    return c.body(null, 204)
  })

  app.get("/tasks/day", async (c) =>
    c.json(await checkTaskDay(c.var, c.req.query()))
  )

  app.post("/tasks", async (c) => {
    const id = await addTask(c.var, await input(c))
    sendEmails(c)
    return c.json({ id }, 201)
  })

  app.get("/tasks/:id", async (c) => c.json(await getTask(c.var, idOf(c))))

  app.patch("/tasks/:id", async (c) => {
    await changeTask(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/tasks/:id/seen", async (c) => {
    await markTaskSeen(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/tasks/:id/status", async (c) => {
    await moveTask(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/tasks/:id/assign", async (c) => {
    await assignTask(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/tasks/:id/take", async (c) => {
    await takeTask(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.post("/tasks/:id/hand-back", async (c) => {
    await handBackTask(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/tasks/:id/comments", async (c) => {
    await commentOnTask(c.var, idOf(c), await input(c))
    return c.body(null, 204)
  })

  app.post("/tasks/:id/unfollow", async (c) => {
    await unfollowTask(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.post("/tasks/:id/steps", async (c) => {
    const id = await addTaskStep(c.var, idOf(c), await input(c))
    return c.json({ id }, 201)
  })

  const stepOf = (c: AppContext) =>
    parseInput(z.coerce.number().int().positive(), c.req.param("step"))

  app.patch("/tasks/:id/steps/:step", async (c) => {
    await changeTaskStep(c.var, idOf(c), stepOf(c), await input(c))
    return c.body(null, 204)
  })

  app.delete("/tasks/:id/steps/:step", async (c) => {
    await changeTaskStep(c.var, idOf(c), stepOf(c))
    return c.body(null, 204)
  })

  // Not a GET, because every export is written to the activity log.
  app.post("/office-requests/export", async (c) =>
    c.json(await exportOfficeRequests(c.var, await input(c)))
  )

  app.get("/office-requests", async (c) =>
    c.json(await listOfficeRequests(c.var, wantsAll(c)))
  )

  app.post("/office-requests", async (c) => {
    const id = await sendOfficeRequest(c.var, await input(c))
    sendEmails(c)
    return c.json({ id }, 201)
  })

  app.get("/office-requests/:id", async (c) =>
    c.json(await getOfficeRequest(c.var, idOf(c)))
  )

  app.post("/office-requests/:id/seen", async (c) => {
    await markOfficeRequestSeen(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.post("/office-requests/:id/decision", async (c) => {
    await decideOfficeRequest(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/office-requests/:id/start", async (c) => {
    await startOfficeRequest(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.post("/office-requests/:id/done", async (c) => {
    await finishOfficeRequest(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/office-requests/:id/give", async (c) => {
    await giveForOfficeRequest(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/office-requests/:id/messages", async (c) => {
    await writeOnOfficeRequest(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/office-requests/:id/reopen", async (c) => {
    await reopenOfficeRequest(c.var, idOf(c), await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/office-requests/:id/withdraw", async (c) => {
    await withdrawOfficeRequest(c.var, idOf(c))
    return c.body(null, 204)
  })

  app.post("/requests/:section", async (c) => {
    const { db, actor } = c.var
    const section = c.req.param("section")
    const replaces = parseInput(z.uuid().optional(), c.req.query("replaces"))
    const id = await suggestChange(
      db,
      actor,
      section,
      await input(c),
      c.var.today,
      replaces
    )
    sendEmails(c)
    return c.json({ id }, 201)
  })

  app.get("/requests/:id", async (c) => {
    await bringPunches(c)
    const { db, actor, today } = c.var
    return c.json(await getRequest(db, actor, c.req.param("id"), today))
  })

  app.post("/requests/:id/decision", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    const decision = parseDecision(await input(c))
    const { db, actor, today } = c.var
    const kind = await kindOfRequest(db, id)
    if (kind === "leave") {
      await decideLeave(db, actor, id, decision, today)
    } else if (kind === "attendance_correction") {
      await decideCorrection(db, actor, id, decision, today)
    } else {
      await decideProfileChange(db, actor, id, decision, today)
    }
    sendEmails(c)
    return c.body(null, 204)
  })

  app.get("/leave-balances", async (c) =>
    c.json(await getBalanceSheet(c.var.db, c.var.actor, c.var.today))
  )

  app.post("/leave-balances", async (c) => {
    const { db, actor, today } = c.var
    return c.json(await importBalances(db, actor, today, await input(c)))
  })

  // Not a GET, because every export is written to the activity log.
  app.post("/leave-balances/export", async (c) => {
    const { db, actor, today } = c.var
    return c.json(await exportBalances(db, actor, today, await input(c)))
  })

  app.get("/leave-calendar", async (c) => {
    const { db, actor, today } = c.var
    return c.json(await getLeaveMonth(db, actor, today, c.req.query()))
  })

  app.post("/leave-requests", async (c) => {
    const { db, actor, today } = c.var
    const id = await requestLeave(db, actor, today, await input(c))
    sendEmails(c)
    return c.json({ id }, 201)
  })

  app.post("/attendance-corrections", async (c) => {
    const { db, actor, today } = c.var
    const id = await requestCorrection(db, actor, today, await input(c))
    sendEmails(c)
    return c.json({ id }, 201)
  })

  app.post("/requests/:id/cancel", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await cancelLeave(c.var.db, c.var.actor, id, c.var.today)
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/requests/:id/shorten", async (c) => {
    const { db, actor, today } = c.var
    const id = parseInput(z.uuid(), c.req.param("id"))
    await shortenLeave(db, actor, id, today, await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.post("/requests/:id/withdraw", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await withdrawRequest(c.var.db, c.var.actor, id)
    return c.body(null, 204)
  })

  app.get("/usage", async (c) => c.json(await getUsage(c.var.db, c.var.actor)))

  app.get("/activity/people", async (c) =>
    c.json(await listActivityPeople(c.var.db, c.var.actor))
  )
  app.get("/activity", async (c) =>
    c.json(
      await getActivity(c.var.db, c.var.actor, {
        before: c.req.query("before"),
        kind: c.req.queries("kind"),
        person: c.req.queries("person"),
        from: c.req.query("from"),
        to: c.req.query("to"),
      })
    )
  )

  app.get("/users", async (c) => c.json(await listUsers(c.var)))

  app.post("/users/:id", async (c) => {
    await giveLogin(c.var, parseInput(z.uuid(), c.req.param("id")))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.put("/users/:id/email", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await changeLoginEmail(c.var, id, await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.patch("/users/:id", async (c) => {
    const id = parseInput(z.uuid(), c.req.param("id"))
    await changeUser(c.var, id, await input(c))
    sendEmails(c)
    return c.body(null, 204)
  })

  app.notFound((c) => {
    const body: RefusalBody = { error: "not_found" }
    return c.json(body, 404)
  })

  app.onError((error, c) => {
    if (error instanceof Refusal) {
      const body: RefusalBody = { error: error.code }
      if (error.fields.length > 0) body.fields = error.fields
      return c.json(body, refusalStatus[error.code])
    }
    if (error instanceof HTTPException) return error.getResponse()

    // Log the kind of error only: messages can contain personal data.
    console.error("Unhandled error", {
      name: error.name,
      route: routePath(c),
    })
    return c.json({ error: "Something went wrong" }, 500)
  })

  // Puts all addresses in order now, while the server starts. Otherwise the
  // first request does it, and the free plan gives each one little time.
  app.router.match("GET", "/")

  return app
}
