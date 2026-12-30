import {
  and,
  eq,
  gte,
  inArray,
  isNull,
  like,
  lt,
  lte,
  max,
  ne,
  or,
  sql,
} from "drizzle-orm"

import { appName } from "../shared/brand"
import { formatDate } from "../shared/format-date"
import {
  addDays,
  leaveDaysByYear,
  workingDates,
  yearOf,
} from "../shared/leave-days"
import { fillIn } from "../shared/letters"
import { officeToday } from "../shared/today"
import { getAttendanceSettings } from "../worker/attendance-settings"
import { currentStatuses } from "../worker/current"
import type { Database } from "../worker/database"
import { encrypt } from "../worker/encryption"
import { bringAllUpToDate } from "../worker/leave-entries"
import { getLeaveSettings } from "../worker/leave-settings"
import { startFromTemplate } from "../worker/start-project"
import {
  activityLog,
  attendanceCorrections,
  consents,
  customFields,
  customValues,
  departments,
  designations,
  deviceNumbers,
  deviceUse,
  educationRecords,
  emergencyContacts,
  employees,
  employeeShifts,
  employmentTerms,
  equipment,
  equipmentHolders,
  equipmentRepairs,
  equipmentTypes,
  holidays,
  hrNotes,
  jobHistory,
  leaveEntries,
  leaveRequests,
  letters,
  letterTemplates,
  notices,
  locations,
  officeEvents,
  officeRequests,
  officeSettings,
  officialIds,
  personalContacts,
  personalDetails,
  previousEmployers,
  projectMembers,
  projects,
  punches,
  requests,
  shifts,
  shiftTimes,
  statusHistory,
  taskEvents,
  taskFollowers,
  tasks,
  taskSteps,
  userRoles,
  users,
  templates,
} from "./schema"
import {
  morePeople,
  sampleCorrections,
  sampleEquipment,
  sampleHolidays,
  sampleLeave,
  sampleNotes,
  sampleNotices,
  sampleOfficeRequests,
  sampleSharedEquipment,
  sampleProjects,
  sampleTasks,
  type MorePerson,
  type Outcome,
  type SampleTask,
} from "./test-site-people"

// Fills the pages of the test site that would be empty. It saves everything
// directly instead of through the server's functions, because those use the
// time of now, and emails that the owner would really get.

type Person = typeof employees.$inferSelect & {
  position: number
  userId: string | null
  managerId: string | null
}
type Who = number | string
type Team = { of: (who: Who) => Person | undefined; all: Person[] }

/** Device numbers that a real device is unlikely to use. */
const firstDeviceNumber = 9000
const unknownDeviceNumber = "9999"
const isSampleNumber = sql`${deviceNumbers.deviceNumber} ~ '^90[0-9]{2}$'`

const emailOf = (name: string) =>
  `${name.toLowerCase().replace(" ", ".")}@example.com`
const at = (date: string, time: string) => new Date(`${date}T${time}:00+06:00`)
const pick = <T>(list: readonly T[], position: number) =>
  list[position % list.length]

/** Runs once. Returns false if the site has this data, or no HR person. */
export async function fillTestSite(
  db: Database,
  today: string,
  /** Without it, nobody gets an NID number. */
  idKey?: string
): Promise<boolean> {
  const emails = morePeople.map(({ name }) => emailOf(name))
  if ((await db.$count(employees, inArray(employees.companyEmail, emails))) > 0)
    return false
  const hr = await findHr(db)
  if (!hr) return false

  await db.transaction(async (tx) => {
    await addPeople(tx, today)
    const team = await findTeam(tx)
    await addHolidays(tx, today)
    await fillRecords(tx, team, hr.userId, today, idKey)
    await addAttendanceSetup(tx, team)
    await addLeave(tx, team, hr.userId, today)
    await addCorrections(tx, team, hr.userId, today)
    await addProfileChanges(tx, team, hr.userId, today)
    await addJoiningAndLeaving(tx, team, hr, today)
    await addEquipment(tx, team, today)
    await addLetters(tx, team, hr.userId, today)
  })
  return true
}

async function findHr(db: Database) {
  const [hr] = await db
    .select({ id: employees.id, userId: users.id })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(and(eq(userRoles.role, "hr"), isNull(users.disabledAt)))
    .orderBy(employees.number)
    .limit(1)
  return hr
}

/** Once, also if someone removes them all later: the log still knows. */
export async function addNotices(
  db: Database,
  today: string
): Promise<boolean> {
  const wasWritten = eq(activityLog.action, "notice.added")
  if ((await db.$count(activityLog, wasWritten)) > 0) return false
  const hr = await findHr(db)
  if (!hr) return false

  await db.transaction(async (tx) => {
    for (const { title, body, written, shownUntil } of sampleNotices) {
      const at = new Date(`${addDays(today, written)}T09:00:00+06:00`)
      const [{ id }] = await tx
        .insert(notices)
        .values({
          title,
          body,
          shownUntil: addDays(today, shownUntil),
          writtenBy: hr.userId,
          createdAt: at,
        })
        .returning({ id: notices.id })
      await tx.insert(activityLog).values({
        actorId: hr.userId,
        action: "notice.added",
        details: { id, field: title },
      })
    }
  })
  return true
}

/** Prices, repairs and requests, once. They came after the first equipment. */
export async function addOfficeWork(
  db: Database,
  today: string
): Promise<boolean> {
  const [first] = sampleSharedEquipment
  if ((await db.$count(equipment, eq(equipment.tag, first.tag))) > 0) {
    return false
  }
  const hr = await findHr(db)
  if (!hr) return false

  await db.transaction(async (tx) => {
    // The owner can't change their own roles, and wants to try these pages.
    await tx
      .insert(userRoles)
      .values({ userId: hr.userId, role: "it" })
      .onConflictDoNothing()
    await addPurchases(tx, today)
    await addSharedEquipment(tx, today)
    await addOfficeRequests(tx, hr.userId, today)
  })
  return true
}

const prices: Record<string, number> = {
  Laptop: 85000,
  "Desktop computer": 60000,
  Monitor: 18000,
  Phone: 22000,
}

/** Only for the made-up equipment, and only where nobody filled it in. */
async function addPurchases(db: Database, today: string) {
  const items = await db
    .select({ id: equipment.id, type: equipmentTypes.name })
    .from(equipment)
    .innerJoin(equipmentTypes, eq(equipmentTypes.id, equipment.typeId))
    .where(and(like(equipment.tag, "SAMPLE-%"), isNull(equipment.purchasedOn)))
    .orderBy(equipment.tag)
  for (const [index, { id, type }] of items.entries()) {
    if (!prices[type]) continue
    const purchasedOn = addDays(today, -200 - index * 40)
    await db
      .update(equipment)
      .set({
        purchasedOn,
        price: prices[type] + index * 500,
        supplier: "Example Computers",
        warrantyEndsOn: addDays(purchasedOn, 730),
      })
      .where(eq(equipment.id, id))
  }
}

async function addSharedEquipment(db: Database, today: string) {
  await db
    .insert(equipmentTypes)
    .values(sampleSharedEquipment.map(({ type }) => ({ name: type })))
    .onConflictDoNothing()
  const types = await db.select().from(equipmentTypes)
  for (const { type, repair, ...item } of sampleSharedEquipment) {
    const typeId = types.find(
      ({ name }) => name.toLowerCase() === type.toLowerCase()
    )!.id
    const [{ id }] = await db
      .insert(equipment)
      .values({
        typeId,
        name: item.name,
        tag: item.tag,
        location: item.location,
        price: item.price,
        shared: true,
        supplier: "Example Office Shop",
        purchasedOn: addDays(today, item.bought),
        warrantyEndsOn: addDays(today, item.warrantyEnds),
      })
      .returning({ id: equipment.id })
    await db.insert(equipmentRepairs).values({
      equipmentId: id,
      problem: repair.problem,
      repairer: "Example Repairs",
      startedOn: addDays(today, repair.started),
      endedOn: repair.ended === undefined ? null : addDays(today, repair.ended),
      work: repair.work,
      cost: repair.cost,
    })
  }
}

async function addOfficeRequests(db: Database, ownerId: string, today: string) {
  const { of, all } = await findTeam(db)
  const time = (daysAgo: number, minutes: number) =>
    new Date(at(addDays(today, -daysAgo), "00:01").getTime() + minutes * 60_000)
  for (const {
    who,
    tag,
    sent,
    steps = [],
    ...request
  } of sampleOfficeRequests) {
    const person = of(who)
    if (!person?.userId) continue
    const manager = all.find(({ id }) => id === person.managerId)
    // Their own request is answered by someone else.
    const itId = person.userId === ownerId ? of(6)?.userId : ownerId
    const doers = { it: itId, asker: person.userId, manager: manager?.userId }
    if (steps.some(({ by }) => !doers[by])) continue
    const [item] = tag
      ? await db
          .select({ id: equipment.id })
          .from(equipment)
          .where(eq(equipment.tag, tag))
      : []
    const [{ id }] = await db
      .insert(officeRequests)
      .values({
        ...request,
        employeeId: person.id,
        equipmentId: item?.id,
        createdAt: time(sent, 0),
        seenAt: time(sent, 0),
      })
      .returning({ id: officeRequests.id })
    for (const [index, { by, kind, message, daysAgo }] of steps.entries()) {
      await db.insert(officeEvents).values({
        requestId: id,
        userId: doers[by]!,
        kind,
        message,
        at: time(daysAgo, index + 1),
      })
    }
  }
}

/** Once: tasks are never removed, so later runs find some. */
export async function addTasks(db: Database, today: string): Promise<boolean> {
  if ((await db.$count(tasks, isNull(tasks.projectId))) > 0) return false
  const team = await findTeam(db)
  await db.transaction((tx) => saveTasks(tx, team, today, sampleTasks))
  return true
}

/** Once: projects are closed, but never removed. */
export async function addProjects(
  db: Database,
  today: string
): Promise<boolean> {
  if ((await db.$count(projects, isNull(projects.kind))) > 0) return false
  const team = await findTeam(db)
  await db.transaction(async (tx) => {
    for (const { owner, members, ends, tasks, ...values } of sampleProjects) {
      const ownerId = team.of(owner)?.id
      if (!ownerId) continue
      const [{ id }] = await tx
        .insert(projects)
        .values({ ...values, ownerId, endsOn: addDays(today, ends) })
        .returning({ id: projects.id })
      for (const member of members) {
        const employeeId = team.of(member)?.id
        if (employeeId) {
          await tx.insert(projectMembers).values({ projectId: id, employeeId })
        }
      }
      await saveTasks(tx, team, today, tasks, id)
    }
  })
  return true
}

async function saveTasks(
  tx: Database,
  { of }: Team,
  today: string,
  samples: SampleTask[],
  projectId?: string
) {
  const time = (daysAgo: number, minutes: number) =>
    new Date(at(addDays(today, -daysAgo), "00:01").getTime() + minutes * 60_000)

  for (const sample of samples) {
    const { by, who, given, due, status = "todo" } = sample
    const { steps = [], followers = [], events = [] } = sample
    const team = who === "hr" || who === "it" ? who : null
    const giver = of(by)
    const doer = team ? null : of(who)
    if (!giver?.userId || (!team && !doer)) continue
    const [{ id }] = await tx
      .insert(tasks)
      .values({
        projectId,
        title: sample.title,
        details: sample.details,
        status,
        priority: sample.priority,
        dueOn: due === undefined ? null : addDays(today, due),
        assigneeId: doer?.id,
        team,
        givenBy: giver.userId,
        needsCheck: sample.needsCheck,
        isPrivate: sample.isPrivate,
        createdAt: time(given, 0),
        closedAt:
          status === "done" ? time(events.at(-1)?.daysAgo ?? 0, 9) : null,
      })
      .returning({ id: tasks.id })
    for (const { title, isDone } of steps) {
      await tx.insert(taskSteps).values({ taskId: id, title, isDone })
    }
    for (const follower of followers) {
      const employeeId = of(follower)?.id
      if (employeeId) {
        await tx.insert(taskFollowers).values({ taskId: id, employeeId })
      }
    }
    await tx.insert(taskEvents).values({
      taskId: id,
      userId: giver.userId,
      kind: "created",
      at: time(given, 0),
    })
    for (const [index, event] of events.entries()) {
      const userId = of(event.by)?.userId
      if (!userId) continue
      await tx.insert(taskEvents).values({
        taskId: id,
        userId,
        kind: event.kind,
        message: event.message,
        at: time(event.daysAgo, index + 1),
      })
    }
  }
}

const joiningDateOf = ({ joined }: MorePerson, today: string) =>
  typeof joined === "string" ? joined : addDays(today, joined)

async function addPeople(db: Database, today: string) {
  const names = (field: "department" | "designation") =>
    [...new Set(morePeople.map((person) => person[field]))].map((name) => ({
      name,
    }))
  await db.insert(departments).values(names("department")).onConflictDoNothing()
  await db
    .insert(designations)
    .values(names("designation"))
    .onConflictDoNothing()
  await db
    .insert(locations)
    .values([{ name: "Head office" }, { name: "Chattogram office" }])
    .onConflictDoNothing()
  const idsByName = (rows: { id: string; name: string }[]) =>
    new Map(rows.map(({ id, name }) => [name.toLowerCase(), id]))
  const departmentIds = idsByName(await db.select().from(departments))
  const designationIds = idsByName(await db.select().from(designations))
  const locationIds = idsByName(await db.select().from(locations))

  const existing = await db.select().from(employees)
  const byNumber = new Map(existing.map((one) => [one.number, one.id]))
  // The owner may have added people with any number.
  const taken = new Set(byNumber.keys())
  let number = 8
  for (const [index, person] of morePeople.entries()) {
    do number++
    while (taken.has(number))
    const joiningDate = joiningDateOf(person, today)
    const [{ id: employeeId }] = await db
      .insert(employees)
      .values({
        number,
        fullName: person.name,
        companyEmail: emailOf(person.name),
        workPhone: `Ext. ${200 + index}`,
        joiningDate,
      })
      .returning()
    await db.insert(personalContacts).values({
      employeeId,
      primaryMobile: `01000 0000${10 + index}`,
      presentAddress: `${20 + index} Example Road, Dhaka`,
    })
    await db.insert(jobHistory).values({
      employeeId,
      effectiveFrom: joiningDate,
      departmentId: departmentIds.get(person.department.toLowerCase())!,
      designationId: designationIds.get(person.designation.toLowerCase())!,
      employmentType: person.type ?? "permanent",
      managerId: byNumber.get(person.manager) ?? null,
      locationId: locationIds.get(
        (person.location ?? "Head office").toLowerCase()
      )!,
    })

    const { probationEndsIn, contractEndsIn, leavesIn } = person
    const isNew = joiningDate > today || probationEndsIn !== undefined
    const confirmedOn = addDays(joiningDate, 180)
    const isConfirmed = !isNew && confirmedOn <= today
    await db.insert(statusHistory).values([
      { employeeId, effectiveFrom: joiningDate, status: "probation" },
      ...(isConfirmed
        ? [
            {
              employeeId,
              effectiveFrom: confirmedOn,
              status: "confirmed" as const,
            },
          ]
        : []),
      ...(leavesIn === undefined
        ? []
        : [
            {
              employeeId,
              effectiveFrom: addDays(today, leavesIn - 30),
              status: "notice" as const,
            },
            // "Left" starts on the day after the last one.
            {
              employeeId,
              effectiveFrom: addDays(today, leavesIn + 1),
              status: "left" as const,
              leavingReason: "Higher studies",
            },
          ]),
    ])
    await db.insert(employmentTerms).values({
      employeeId,
      probationEnd: isConfirmed
        ? null
        : probationEndsIn === undefined
          ? addDays(joiningDate, 180)
          : addDays(today, probationEndsIn),
      confirmationDate: isConfirmed ? confirmedOn : null,
      contractEnd:
        contractEndsIn === undefined ? null : addDays(today, contractEndsIn),
      noticePeriodDays: 30,
    })
    if (!person.noLogin) {
      await db.insert(users).values({ email: emailOf(person.name), employeeId })
    }
  }
}

/** The made-up people with a login and a manager, but not who has left. */
async function findTeam(db: Database): Promise<Team> {
  const emails = morePeople.map(({ name }) => emailOf(name))
  const rows = await db
    .selectDistinctOn([employees.id], {
      employee: employees,
      userId: users.id,
      managerId: jobHistory.managerId,
    })
    .from(employees)
    .innerJoin(jobHistory, eq(jobHistory.employeeId, employees.id))
    .leftJoin(users, eq(users.employeeId, employees.id))
    .orderBy(employees.id, sql`${jobHistory.effectiveFrom} desc`)
  const all = rows
    .map(({ employee, ...row }) => ({ ...employee, ...row, position: 0 }))
    .filter(
      ({ number, companyEmail }) => number <= 8 || emails.includes(companyEmail)
    )
    .sort((one, other) => one.number - other.number)
    .map((person, position) => ({ ...person, position }))
  return {
    all,
    of: (who) =>
      all.find((person) =>
        typeof who === "number"
          ? person.number === who
          : person.companyEmail === emailOf(who)
      ),
  }
}

/** Leaves out days inside leave, because that would have to be counted again. */
async function addHolidays(db: Database, today: string) {
  const year = yearOf(today)
  for (const [day, name] of sampleHolidays) {
    for (const date of [`${year}-${day}`, `${year + 1}-${day}`]) {
      const isLeave = await db.$count(
        leaveRequests,
        and(lte(leaveRequests.startsOn, date), gte(leaveRequests.endsOn, date))
      )
      if (isLeave) continue
      await db.insert(holidays).values({ date, name }).onConflictDoNothing()
    }
  }
}

const universities = [
  "Example University, Dhaka",
  "Sample College of Commerce",
  "Test Institute of Technology",
]
const bloodGroups = ["A+", "B+", "O+", "AB+", "O-"]
const consentWording =
  "Made-up consent for the test site. I agree that the company keeps my details for its HR work."

/** Only what is empty, because the owner may have tried the forms. */
async function fillRecords(
  db: Database,
  { of, all }: Team,
  hrId: string,
  today: string,
  idKey?: string
) {
  for (const { id: employeeId, position, joiningDate, fullName } of all) {
    const born = `${1980 + ((position * 7) % 20)}-${String(1 + (position % 12)).padStart(2, "0")}-15`
    const [firstName] = fullName.split(" ")
    const details = {
      dateOfBirth: born,
      gender: pick(["Female", "Male"], position),
      maritalStatus: pick(["Married", "Single", "Married"], position),
      fatherName: `Father of ${firstName}`,
      motherName: `Mother of ${firstName}`,
      bloodGroup: pick(bloodGroups, position),
      religion: "Sample religion",
    }
    await db
      .insert(personalDetails)
      .values({ employeeId, ...details })
      .onConflictDoUpdate({
        target: personalDetails.employeeId,
        set: details,
        setWhere: isNull(personalDetails.dateOfBirth),
      })
    await db
      .update(personalContacts)
      .set({
        permanentAddress: `Village ${position + 1}, Example District`,
        personalEmail: `${firstName.toLowerCase()}${position}@example.com`,
      })
      .where(
        and(
          eq(personalContacts.employeeId, employeeId),
          isNull(personalContacts.permanentAddress),
          isNull(personalContacts.personalEmail)
        )
      )

    // A few people have gaps, so that the home page has something to show.
    const isJoining = joiningDate > today
    if (position % 9 !== 7 && !isJoining) {
      await db
        .insert(emergencyContacts)
        .values({
          employeeId,
          position: 1,
          name: `Relative of ${firstName}`,
          relationship: pick(["Spouse", "Father", "Sister"], position),
          phone: `01000 0001${10 + position}`,
        })
        .onConflictDoNothing()
    }
    const has = (table: typeof consents | typeof educationRecords) =>
      db.$count(table, eq(table.employeeId, employeeId))
    if (position % 8 !== 3 && !isJoining && !(await has(consents))) {
      await db
        .insert(consents)
        .values({ employeeId, givenOn: joiningDate, wording: consentWording })
    }
    if (!(await has(educationRecords))) {
      await db.insert(educationRecords).values({
        employeeId,
        qualification: pick(["BBA", "BSc", "HSC", "MBA"], position),
        institution: pick(universities, position),
        year: yearOf(born) + 23,
      })
      if (position % 2 === 0) {
        await db.insert(previousEmployers).values({
          employeeId,
          company: "Made-up Trading Ltd.",
          designation: "Assistant",
          startedOn: addDays(joiningDate, -800),
          endedOn: addDays(joiningDate, -30),
        })
      }
    }
    if (idKey && !isJoining) {
      const nid = `00000000${10 + position}`
      await db
        .insert(officialIds)
        .values({
          employeeId,
          nidEncrypted: await encrypt(idKey, `${employeeId}:nid`, nid),
        })
        .onConflictDoNothing()
    }
  }

  const fields = await db
    .insert(customFields)
    .values([
      {
        name: "T-shirt size",
        kind: "choice",
        choices: ["S", "M", "L", "XL"],
        employeeCanSee: true,
      },
      { name: "ID card valid until", kind: "date" },
    ])
    .onConflictDoNothing()
    .returning()
  const answers = fields.flatMap(({ id: fieldId, kind, choices }) =>
    all
      .filter(({ position }) => position % 4 !== 3)
      .map(({ id: employeeId, position }) => ({
        fieldId,
        employeeId,
        value:
          kind === "choice"
            ? pick(choices, position)
            : addDays(today, 90 + position * 20),
      }))
  )
  if (answers.length > 0) await db.insert(customValues).values(answers)

  for (const [index, [who, note]] of sampleNotes.entries()) {
    const person = of(who)
    if (!person) continue
    await db.insert(hrNotes).values({
      employeeId: person.id,
      authorId: hrId,
      note,
      createdAt: at(addDays(today, -4 * (index + 1)), "11:20"),
    })
  }

  // The home page tells HR what people changed themselves in the last days.
  const changes = [
    { who: 2, part: "emergencyContacts" },
    { who: "Tania Dummy", part: "personalContact" },
  ]
  for (const { who, part } of changes) {
    const person = of(who)
    if (!person?.userId) continue
    await db.insert(activityLog).values({
      actorId: person.userId,
      employeeId: person.id,
      action: "employee.edited",
      details: { part },
    })
  }
}

async function addAttendanceSetup(db: Database, { of, all }: Team) {
  const [{ startsOn }] = await db
    .select({ startsOn: officeSettings.attendanceStartsOn })
    .from(officeSettings)
  const from = (person: Person) => [startsOn, person.joiningDate].sort()[1]
  const [shift] = await db
    .insert(shifts)
    .values({ name: "Early shift" })
    .onConflictDoNothing()
    .returning()
  if (shift) {
    await db.insert(shiftTimes).values({
      shiftId: shift.id,
      effectiveFrom: startsOn,
      startsAt: "08:00",
      endsAt: "17:00",
      graceMinutes: 10,
      fullDayHours: 6,
    })
  }

  for (const { name, earlyShift, noDevice } of morePeople) {
    const person = of(name)!
    if (earlyShift && shift) {
      await db.insert(employeeShifts).values({
        employeeId: person.id,
        effectiveFrom: from(person),
        shiftId: shift.id,
      })
    }
    if (noDevice) {
      await db.insert(deviceUse).values({
        employeeId: person.id,
        effectiveFrom: from(person),
        usesDevice: false,
      })
    }
  }

  // Number 6 got this device number in db/sample-data.ts.
  const sixth = of(6)
  if (sixth) {
    await db
      .update(deviceNumbers)
      .set({ deviceNumber: `${firstDeviceNumber + 6}` })
      .where(
        and(
          eq(deviceNumbers.employeeId, sixth.id),
          eq(deviceNumbers.deviceNumber, "6")
        )
      )
  }
  const noDevice = morePeople.flatMap((person) =>
    person.noDevice ? [emailOf(person.name)] : []
  )
  await db
    .insert(deviceNumbers)
    .values(
      all
        .filter(({ companyEmail }) => !noDevice.includes(companyEmail))
        .map(({ id, position }) => ({
          employeeId: id,
          deviceNumber: `${firstDeviceNumber + position + 1}`,
        }))
    )
    .onConflictDoNothing()

  // Someone uses the device, but nobody has this number yet.
  await db
    .insert(punches)
    .values(
      [1, 2, 3].map((day) => ({
        deviceNumber: unknownDeviceNumber,
        punchedAt: at(addDays(startsOn, day), "09:03"),
      }))
    )
    .onConflictDoNothing()
}

/** Working days, counted from today or the next one. */
async function workingDays(db: Database, today: string) {
  const { weekend, holidays: daysOff } = await getLeaveSettings(db)
  const office = {
    weekend,
    holidays: new Set(daysOff.map(({ date }) => date)),
  }
  const before = workingDates(addDays(today, -120), addDays(today, -1), office)
  const after = workingDates(today, addDays(today, 120), office)
  return {
    office,
    day: (from: number) => (from < 0 ? before.at(from)! : after[from]),
  }
}

/** Who answered a request and when. Empty if nobody could. */
function answersOf(
  {
    person,
    team,
    hrId,
    today,
  }: {
    person: Person
    team: Team
    hrId: string
    today: string
  },
  usuallySentOn: string,
  outcome: Outcome,
  refusal: string
) {
  const manager = team.all.find(({ id }) => id === person.managerId)
  const isInHr = person.userId === hrId
  const isManagerHr = manager?.userId === hrId
  // Without the manager's answer, the owner would get an email about it.
  if (!isInHr && !manager?.userId) return null

  const sentOn =
    outcome === "waits"
      ? addDays(today, -1)
      : [usuallySentOn, addDays(today, -2)].sort()[0]
  const sent = { createdAt: at(sentOn, "10:15") }
  const byManager = manager?.userId
    ? {
        managerApprovedBy: manager.userId,
        managerApprovedAt: at(sentOn, "16:40"),
      }
    : {}
  if (outcome === "withdrawn") return { ...sent, status: outcome }
  if (outcome === "waits") {
    const status = "pending" as const
    return isManagerHr ? { ...sent, status } : { ...sent, ...byManager, status }
  }

  // An admin answers for HR.
  const decidedBy = isInHr ? team.of(6)?.userId : hrId
  if (!decidedBy) return null
  const decided = { decidedBy, decidedAt: at(addDays(sentOn, 1), "11:05") }
  if (outcome === "entered") {
    const createdAt = decided.decidedAt
    return {
      createdAt,
      ...decided,
      status: "approved" as const,
      isEntered: true,
    }
  }
  if (outcome === "refused") {
    const before = isManagerHr ? {} : byManager
    return { ...sent, ...before, ...decided, status: outcome, reason: refusal }
  }
  return { ...sent, ...byManager, ...decided, status: outcome }
}

async function addLeave(db: Database, team: Team, hrId: string, today: string) {
  const { office, day } = await workingDays(db, today)
  const settings = await getLeaveSettings(db)
  const typeOf = new Map(settings.types.map((type) => [type.name, type]))
  const statuses = currentStatuses(db, today)
  const working = new Set(
    (
      await db
        .select({ id: statuses.employeeId })
        .from(statuses)
        .where(ne(statuses.status, "left"))
    ).map(({ id }) => id)
  )
  const people = team.all.filter(({ id }) => working.has(id))
  const lastYear = yearOf(day(40))
  await bringAllUpToDate(db, people, settings, today, lastYear)

  // Days that were earned before the tool was there, as HR imports them.
  const annual = typeOf.get("Annual leave")
  if (annual?.grant === "earned") {
    for (const { id: employeeId, joiningDate, position } of people) {
      if (joiningDate > addDays(today, -300)) continue
      const saved = await db.$count(
        leaveEntries,
        and(
          eq(leaveEntries.employeeId, employeeId),
          eq(leaveEntries.typeId, annual.id)
        )
      )
      if (saved > 0) continue
      await db.insert(leaveEntries).values({
        employeeId,
        typeId: annual.id,
        kind: "corrected",
        year: yearOf(today),
        days: 12 + ((position * 5) % 20),
        note: "Balance from Excel",
        createdBy: hrId,
      })
    }
  }

  for (const leave of sampleLeave) {
    const person = team.of(leave.who)
    const type = typeOf.get(leave.type)
    if (!person || !type || !working.has(person.id)) continue
    const dates = {
      startsOn: day(leave.from),
      endsOn: lastDayOf(day, leave),
      halfDay: leave.half ?? null,
    }
    const answers = answersOf(
      { person, team, hrId, today },
      leave.type === "Sick leave"
        ? dates.startsOn
        : addDays(dates.startsOn, -6),
      leave.outcome,
      "Please finish handing over your work first."
    )
    if (!answers || (await isAway(db, person.id, dates))) continue

    const daysByYear = leaveDaysByYear(dates, type.countsDaysOff, office)
    const [{ id: requestId }] = await db
      .insert(requests)
      .values({
        kind: "leave",
        employeeId: person.id,
        before: {},
        after: {},
        ...answers,
      })
      .returning({ id: requests.id })
    await db.insert(leaveRequests).values({
      requestId,
      typeId: type.id,
      note: leave.note ?? null,
      daysByYear,
      ...dates,
    })
    if (!("decidedBy" in answers) || answers.status === "refused") continue
    const { decidedBy, decidedAt } = answers
    const entry = (kind: "used" | "returned") =>
      Object.entries(daysByYear).map(([year, days]) => ({
        employeeId: person.id,
        typeId: type.id,
        kind,
        requestId,
        year: Number(year),
        days: kind === "used" ? -days : days,
        createdBy: decidedBy,
        createdAt: decidedAt,
      }))
    await db.insert(leaveEntries).values(entry("used"))
    if (answers.status === "cancelled") {
      await db.insert(leaveEntries).values(entry("returned"))
    }
  }
}

/** Counting goes on from -1 to 0, so there is no gap at today. */
const lastDayOf = (
  day: (from: number) => string,
  { from, days = 1 }: { from: number; days?: number }
) => day(from + days - 1)

/** The owner may have asked for leave on the same days already. */
const isAway = (
  db: Database,
  employeeId: string,
  { startsOn, endsOn }: { startsOn: string; endsOn: string }
) =>
  db
    .select({ id: requests.id })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .where(
      and(
        eq(requests.employeeId, employeeId),
        inArray(requests.status, ["pending", "approved"]),
        lte(leaveRequests.startsOn, endsOn),
        gte(leaveRequests.endsOn, startsOn)
      )
    )
    .then((rows) => rows.length > 0)

async function addCorrections(
  db: Database,
  team: Team,
  hrId: string,
  today: string
) {
  const { day } = await workingDays(db, today)
  for (const { who, kind, note, outcome, ...days } of sampleCorrections) {
    const person = team.of(who)
    if (!person) continue
    const date = day(days.from)
    const endsOn = lastDayOf(day, days)
    const answers = answersOf(
      { person, team, hrId, today },
      addDays(date, 1),
      outcome,
      "We needed you in the office that day."
    )
    const taken = await db
      .select({ id: requests.id })
      .from(requests)
      .innerJoin(
        attendanceCorrections,
        eq(attendanceCorrections.requestId, requests.id)
      )
      .where(
        and(
          eq(requests.employeeId, person.id),
          lte(attendanceCorrections.date, endsOn),
          gte(attendanceCorrections.endsOn, date)
        )
      )
    if (!answers || taken.length > 0) continue
    const [{ id: requestId }] = await db
      .insert(requests)
      .values({
        kind: "attendance_correction",
        employeeId: person.id,
        before: {},
        after: {},
        ...answers,
      })
      .returning({ id: requests.id })
    await db.insert(attendanceCorrections).values({
      requestId,
      kind,
      date,
      endsOn,
      note,
      ...(kind === "times" && { startedAt: "09:00", endedAt: "18:10" }),
    })
  }
}

async function addProfileChanges(
  db: Database,
  { of }: Team,
  hrId: string,
  today: string
) {
  const changes = [
    { who: 1, field: "bloodGroup", to: "B-", status: "pending" },
    { who: 4, field: "maritalStatus", to: "Divorced", status: "pending" },
    { who: "Jui Testdata", field: "bloodGroup", to: "A-", status: "pending" },
    { who: 2, field: "fatherName", to: "B. Example", status: "refused" },
  ] as const
  for (const { who, field, to, status } of changes) {
    const person = of(who)
    if (!person) continue
    const [now] = await db
      .select()
      .from(personalDetails)
      .where(eq(personalDetails.employeeId, person.id))
    if (now[field] === to) continue
    await db
      .insert(requests)
      .values({
        kind: "profile_change",
        section: "personal",
        employeeId: person.id,
        before: { [field]: now[field] },
        after: { [field]: to },
        status,
        createdAt: at(addDays(today, -3), "12:30"),
        ...(status === "refused" && {
          decidedBy: hrId,
          decidedAt: at(addDays(today, -2), "10:00"),
          reason: "Please write the full name, as on the NID.",
        }),
      })
      .onConflictDoNothing()
  }
}

async function addJoiningAndLeaving(
  db: Database,
  { of }: Team,
  hr: { id: string; userId: string },
  today: string
) {
  const actor = { userId: hr.userId, employeeId: hr.id, roles: ["hr" as const] }
  const plans = [
    { who: "Quazi Newperson", kind: "joining", done: 1 },
    { who: "Rima Placeholder", kind: "joining", done: 5 },
    { who: "Zahid Testperson", kind: "joining", done: Infinity },
    { who: "Omar Exampleson", kind: "leaving", done: 1 },
  ] as const
  for (const { who, kind, done } of plans) {
    const person = of(who)!
    const plan = morePeople.find(({ name }) => name === who)!
    const date =
      kind === "joining"
        ? person.joiningDate
        : addDays(today, plan.leavesIn ?? 0)
    const [template] = await db
      .select({ id: templates.id })
      .from(templates)
      .where(eq(templates.kind, kind))
    // HR started well before, so its tasks have their usual days.
    const startedOn = [addDays(date, -30), addDays(today, -3)].sort()[0]
    const projectId = await startFromTemplate(
      { db, actor, today: startedOn },
      template.id,
      {
        name: `${kind === "joining" ? "Joining" : "Leaving"}: ${who}`,
        date,
        person: person.code,
        members: [],
        isOpen: false,
      }
    )
    const isInIt = eq(tasks.projectId, projectId)
    const createdAt = at(startedOn, "11:00")
    await db.update(tasks).set({ createdAt }).where(isInIt)
    const added = await db
      .select({ id: tasks.id, dueOn: tasks.dueOn })
      .from(tasks)
      .where(isInIt)
      .orderBy(tasks.dueOn, tasks.title)
    for (const [index, { id, dueOn }] of added.entries()) {
      await db
        .update(taskEvents)
        .set({ at: createdAt })
        .where(eq(taskEvents.taskId, id))
      if (index >= done) continue
      const doneOn = [dueOn ?? today, addDays(today, -1)].sort()[0]
      const closedAt = at(doneOn, "15:30")
      await db
        .update(tasks)
        .set({ status: "done", closedAt })
        .where(eq(tasks.id, id))
      await db
        .insert(taskEvents)
        .values({ taskId: id, userId: hr.userId, kind: "done", at: closedAt })
    }
    await db
      .update(projects)
      .set({ createdAt, closedAt: done === Infinity ? new Date() : null })
      .where(eq(projects.id, projectId))
  }
}

async function addEquipment(db: Database, { of }: Team, today: string) {
  const types = await db.select().from(equipmentTypes)
  for (const [index, item] of sampleEquipment.entries()) {
    const type = types.find(({ name }) => name === item.type)
    if (!type) continue
    const [added] = await db
      .insert(equipment)
      .values({
        typeId: type.id,
        name: item.name,
        tag: item.tag,
        serialNumber: item.serial,
        note: item.note,
        state: item.broken ? "retired" : "in_use",
      })
      .onConflictDoNothing()
      .returning()
    if (!added) continue
    const before = item.before && of(item.before)
    const holder = item.holder && of(item.holder)
    const movedOn = addDays(today, -60 - index)
    if (before) {
      await db.insert(equipmentHolders).values({
        equipmentId: added.id,
        employeeId: before.id,
        givenOn: addDays(movedOn, -100),
        returnedOn: movedOn,
        note: item.broken ? "Came back broken" : "In good condition",
      })
    }
    if (holder) {
      await db.insert(equipmentHolders).values({
        equipmentId: added.id,
        employeeId: holder.id,
        givenOn: movedOn,
      })
    }
  }
}

async function addLetters(
  db: Database,
  { of }: Team,
  hrId: string,
  today: string
) {
  const templates = await db.select().from(letterTemplates)
  const plans = [
    { who: "Quazi Newperson", title: "Appointment letter", daysAgo: 5 },
    { who: "Rima Placeholder", title: "Appointment letter", daysAgo: 27 },
    { who: "Tania Dummy", title: "Confirmation letter", daysAgo: 12 },
    { who: "Omar Exampleson", title: "Release letter", daysAgo: 9 },
  ]
  for (const { who, title, daysAgo } of plans) {
    const person = of(who)!
    const plan = morePeople.find(({ name }) => name === who)!
    const template = templates.find(({ name }) => name === title)
    if (!template) continue
    const writtenOn = addDays(today, -daysAgo)
    const values = {
      Today: formatDate(writtenOn),
      "Full name": person.fullName,
      "Employee ID": person.code,
      Designation: plan.designation,
      Department: plan.department,
      "Work location": plan.location ?? "Head office",
      "Joining date": formatDate(person.joiningDate),
      "Last day": formatDate(addDays(today, plan.leavesIn ?? 0)),
      "Present address": "Example Road, Dhaka",
      // The rest is what HR types in.
      "Company name": appName,
      "Monthly salary": "12,345 taka (made up)",
      "Probation months": "6",
      "Confirmed from": formatDate(addDays(person.joiningDate, 180)),
      "Signed by": "HR Manager",
    }
    await db.insert(letters).values({
      employeeId: person.id,
      title,
      body: fillIn(template.body, values),
      writtenBy: hrId,
      createdAt: at(writtenOn, "14:10"),
    })
  }
}

/** The same number between 0 and 1 for a person and a day, every time. */
function chance(deviceNumber: string, date: string, part: number): number {
  let hash = 2166136261
  for (const letter of `${deviceNumber}:${date}:${part}`) {
    hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619)
  }
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507)
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32
}

/**
 * Attendance of the made-up people until a moment. Every publish and every
 * night adds the days since the last time, or everyone would seem absent.
 */
export async function addPunchesUntil(db: Database, now: Date): Promise<void> {
  const today = officeToday(now)
  const statuses = currentStatuses(db, today)
  const people = await db
    .select({
      id: employees.id,
      joiningDate: employees.joiningDate,
      deviceNumber: deviceNumbers.deviceNumber,
      status: statuses.status,
    })
    .from(deviceNumbers)
    .innerJoin(employees, eq(employees.id, deviceNumbers.employeeId))
    .innerJoin(statuses, eq(statuses.employeeId, employees.id))
    .where(and(isSampleNumber, ne(statuses.status, "left")))
  if (people.length === 0) return

  const {
    startsOn,
    usualShiftId,
    shifts: allShifts,
  } = await getAttendanceSettings(db)
  const { office } = await workingDays(db, today)
  const ownShifts = await db.select().from(employeeShifts)
  const isAccepted = eq(requests.status, "approved")
  const leaves = await db
    .select({
      employeeId: requests.employeeId,
      from: leaveRequests.startsOn,
      to: leaveRequests.endsOn,
      halfDay: leaveRequests.halfDay,
    })
    .from(requests)
    .innerJoin(leaveRequests, eq(leaveRequests.requestId, requests.id))
    .where(isAccepted)
  const corrections = await db
    .select({
      employeeId: requests.employeeId,
      from: attendanceCorrections.date,
      to: attendanceCorrections.endsOn,
      kind: attendanceCorrections.kind,
    })
    .from(requests)
    .innerJoin(
      attendanceCorrections,
      eq(attendanceCorrections.requestId, requests.id)
    )
    .where(
      and(
        inArray(requests.status, ["pending", "approved"]),
        // Someone who is outside for part of a day punches like on any other.
        or(
          eq(attendanceCorrections.kind, "times"),
          isNull(attendanceCorrections.startedAt)
        )
      )
    )

  const rows: (typeof punches.$inferInsert)[] = []
  for (const { id, joiningDate, deviceNumber } of people) {
    const [last] = await db
      .select({ at: max(punches.punchedAt) })
      .from(punches)
      .where(eq(punches.deviceNumber, deviceNumber))
    // Once more for the last day, which may have ended since.
    const from = [startsOn, joiningDate, last.at ? officeToday(last.at) : ""]
      .sort()
      .at(-1)!
    const shiftId =
      ownShifts.find(({ employeeId }) => employeeId === id)?.shiftId ??
      usualShiftId
    const times = allShifts.find((shift) => shift.id === shiftId)?.times[0]
    if (!times) continue
    const covers =
      (date: string) =>
      (one: { employeeId: string; from: string; to: string }) =>
        one.employeeId === id && one.from <= date && date <= one.to

    for (const date of workingDates(from, today, office)) {
      const leave = leaves.find(covers(date))
      const correction = corrections.find(covers(date))
      const luck = chance(deviceNumber, date, 1)
      const isAbsent = !leave && !correction && luck < 0.02
      if (isAbsent || (leave && !leave.halfDay)) continue
      if (correction && correction.kind !== "times") continue

      const isLate = luck > 0.9
      const spread = chance(deviceNumber, date, 2)
      const arrives =
        leave?.halfDay === "morning"
          ? 5 * 60 + 15 * spread
          : isLate
            ? 15 + 40 * spread
            : 25 * spread - 17
      const goes =
        leave?.halfDay === "afternoon"
          ? 4 * 60 + 20 * spread
          : 9 * 60 + 45 * chance(deviceNumber, date, 3)
      const forgets = correction || (luck > 0.02 && luck < 0.04)
      const start = at(date, times.startsAt).getTime()
      for (const minutes of forgets ? [arrives] : [arrives, goes]) {
        const punchedAt = new Date(start + Math.round(minutes * 60) * 1000)
        if (punchedAt > now) continue
        rows.push({ deviceNumber, employeeId: id, punchedAt })
      }
    }
  }
  if (rows.length > 0) {
    await db.insert(punches).values(rows).onConflictDoNothing()
  }
  await leaveOutOwnPunches(
    db,
    today,
    workingDates(addDays(today, -120), addDays(today, -1), office).at(-1)!
  )
}

/** The end of the day, because the made-up punches of today come early. */
export const endOfDay = (date: string) => at(date, "23:59")

/**
 * The owner tries the test site as the HR person, who forgets to punch today
 * and forgot the way out on the last working day. So both show on Home. The
 * next time, the days before get their punches.
 */
async function leaveOutOwnPunches(db: Database, today: string, last: string) {
  const hr = await findHr(db)
  if (!hr) return
  const [own] = await db
    .select({ number: deviceNumbers.deviceNumber })
    .from(deviceNumbers)
    .where(and(eq(deviceNumbers.employeeId, hr.id), isSampleNumber))
  if (!own) return

  const isOwn = eq(punches.deviceNumber, own.number)
  await db
    .delete(punches)
    .where(
      and(
        isOwn,
        or(
          gte(punches.punchedAt, at(today, "00:00")),
          and(
            gte(punches.punchedAt, at(last, "14:00")),
            lt(punches.punchedAt, at(addDays(last, 1), "00:00"))
          )
        )
      )
    )
}
