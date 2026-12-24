import { eq } from "drizzle-orm"

import { addSampleData } from "../db/sample-data"
import { deviceNumbers, employees, officeSettings, punches } from "../db/schema"
import { freshDatabase } from "../db/test-database"
import { addDays } from "../shared/leave-days"
import { officeToday } from "../shared/today"

const daysWithPunches = 40

/** Fills the local database with made-up people before the browser tests. */
export default async function prepare() {
  const { db, close } = await freshDatabase()
  await addSampleData(db)

  // Farid came in at 9:25 on each of the last days, and today too.
  const [person] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.number, 6))
  const deviceNumber = "6"
  await db.insert(deviceNumbers).values({ employeeId: person.id, deviceNumber })
  const today = officeToday()
  const firstDay = addDays(today, -daysWithPunches)
  await db.update(officeSettings).set({ attendanceStartsOn: firstDay })
  const punch = (date: string, time: string) => ({
    deviceNumber,
    employeeId: person.id,
    punchedAt: new Date(`${date}T${time}:00+06:00`),
  })
  await db
    .insert(punches)
    .values([
      punch(today, "00:01"),
      ...Array.from({ length: daysWithPunches }, (_, day) =>
        addDays(firstDay, day)
      ).flatMap((date) => [punch(date, "09:25"), punch(date, "18:05")]),
    ])
  await close()
}
