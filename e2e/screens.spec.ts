import { readFile } from "node:fs/promises"

import { expect, test, type Locator, type Page } from "@playwright/test"
import { readSheet } from "read-excel-file/universal-single-thread"

import { makeExcel } from "../src/lib/excel"
import { formatDate } from "../shared/format-date"
import { addDays } from "../shared/leave-days"
import type { HomeAttendance } from "../shared/home"
import { officeToday } from "../shared/today"
import { holdSaving, untilSaved } from "./lost-connection"

let problems: string[]

test.beforeEach(({ page }) => {
  problems = []
  page.on("console", (message) => {
    if (message.type() !== "error") return
    // Where a test takes the connection away.
    if (message.text().endsWith("net::ERR_FAILED")) return
    // Another test can take a photo away while a page still shows it.
    const isPhoto = message.location().url.includes("/api/photos/")
    if (isPhoto && message.text().includes("404")) return
    problems.push(message.text())
  })
  page.on("pageerror", (error) => problems.push(error.message))
})

test.afterEach(() => {
  expect(problems).toEqual([])
})

const monthName = (day: Date) =>
  day.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
const dayName = (day: Date) =>
  new RegExp(
    `${day.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })} ${day.getUTCDate()}\\D`
  )

/** A row of a list, which is a table on a computer and cards on a phone. */
const listRow = (page: Page, text: string | RegExp) =>
  page
    .locator("tr, [role=listitem]")
    .filter({ hasText: text })
    .filter({ visible: true })

const isPhoneSize = () => test.info().project.name === "phone"

/** The phone's own way to choose a date, or the calendar on a computer. */
async function setDate(field: Locator, date: string) {
  if (isPhoneSize()) return field.fill(date)
  await field.click()
  const calendar = field.page().locator("[data-slot=calendar]")
  const [year, month] = date.split("-").map(Number)
  await calendar.getByLabel("Choose the Year").selectOption(String(year))
  await calendar.getByLabel("Choose the Month").selectOption(String(month - 1))
  await calendar
    .locator(`td[data-day="${date}"]:not([data-outside]) button`)
    .click()
  await expect(calendar).toHaveCount(0)
  await expectDate(field, date)
}

async function expectDate(field: Locator, date: string | RegExp) {
  if (isPhoneSize()) return expect(field).toHaveValue(date)
  await expect(field).toHaveText(
    typeof date === "string" ? formatDate(date) : date
  )
}

async function openSettings(page: Page, part: string) {
  await page.goto("/settings")
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("link", { name: part, exact: true })
    .click()
}

/** Says yes to the question that asks once more, and waits until it's gone. */
async function answer(page: Page, yes: string) {
  const question = page.getByRole("dialog", { name: /\?$/ })
  await expectNoSidewaysScroll(page)
  await question.getByRole("button", { name: yes, exact: true }).click()
  await expect(question).toHaveCount(0)
}

/** The question after every Approve button. */
async function confirmApproval(page: Page) {
  const question = page.getByRole("dialog", { name: /^Approve/ })
  await question.getByRole("button", { name: "Approve" }).click()
  await expect(question).toHaveCount(0)
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

for (const path of [
  "/",
  "/home/dates",
  "/employees",
  "/employees/new",
  "/employees/import",
  "/employees/export",
  "/employees/NG-0008",
  "/employees/NG-0008?tab=job",
  "/employees/NG-0008?tab=documents",
  "/employees/NG-0008?tab=notes",
  "/employees/NG-0008/edit/work",
  "/employees/NG-0008/edit/photo",
  "/employees/NG-0008/edit/emergency-contacts",
  "/employees/NG-0008/edit/job",
  "/employees/NG-0008/edit/official-ids",
  "/employees/NG-0008/edit/background",
  "/employees/NG-0008/edit/consent",
  "/employees/NG-0008/edit/note",
  "/employees/NG-0008/edit/document",
  "/employees/NG-0008/leave",
  "/employees/NG-0008/leave/correct",
  "/employees/NG-0008/leave/new",
  "/employees/NG-0008/attendance/change",
  "/settings/letters",
  "/settings/letters/new",
  "/employees/NG-0008/letters/new",
  "/equipment",
  "/equipment/new",
  "/equipment/import",
  "/notices",
  "/notices/new",
  "/leave",
  "/leave/new",
  "/leave?tab=history",
  "/leave?tab=holidays",
  "/leave/team",
  "/leave/holidays/import",
  "/leave/team/import",
  "/leave/team/calendar",
  "/away",
  "/attendance/team/import",
  "/requests",
  "/requests?new",
  "/requests?new=leave",
  "/requests?new=visit",
  "/requests?new=repair",
  "/approvals",
  "/tasks",
  "/tasks?list=given",
  "/tasks/new",
  "/tasks?notifications",
  "/notifications",
  "/tasks?view=board",
  "/tasks?view=calendar",
  "/tasks/team",
  "/tasks/team?view=board",
  "/tasks/team?view=calendar",
  "/tasks/team/new",
  "/projects",
  "/memos",
  "/memos/start",
  "/memos/new",
  "/projects/new",
  "/settings",
  "/settings/lists",
  "/settings/fields",
  "/settings/fields/new",
  "/settings/attendance",
  "/settings/attendance/device",
  "/settings/attendance/device/replace",
  "/settings/memos",
  "/settings/memos/new",
  "/settings/leave",
  "/settings/leave/types/new",
  "/settings/leave/holidays/new",
  "/settings/leave/week",
  "/sign-in",
  "/set-password",
]) {
  test(`${path} fits the screen`, async ({ page }) => {
    await page.goto(path)
    await expect(
      page.getByRole("button").or(page.getByRole("link")).first()
    ).toBeVisible()
    await expect(page.getByLabel("Loading")).toHaveCount(0)
    if (!["/sign-in", "/set-password"].includes(path)) {
      // A drawer or dialog keeps the page behind it from screen readers.
      const behind = { includeHidden: true }
      await expect(
        page.getByRole("navigation", { name: "breadcrumb", ...behind })
      ).toBeVisible()
      await expect(
        page.getByRole("heading", { level: 1, ...behind })
      ).toHaveCount(1)
    }
    await expectNoSidewaysScroll(page)
  })
}

/** On a computer the menu is always open. */
async function openMenu(page: Page) {
  if (!isPhoneSize()) return
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Menu" })
    .click()
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible()
}

async function signOut(page: Page) {
  if (isPhoneSize()) {
    await openMenu(page)
    await page.getByRole("button", { name: "Sign out" }).click()
    return
  }
  await page.getByRole("button", { name: "Your account" }).click()
  await page.getByRole("menuitem", { name: "Sign out" }).click()
}

const expectAccount = async (page: Page, name: string) => {
  if (isPhoneSize()) {
    await openMenu(page)
    await expect(page.getByRole("dialog")).toContainText(name)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    return
  }
  await page.getByRole("button", { name: "Your account" }).click()
  await expect(page.getByRole("menu")).toContainText(name)
  await page.keyboard.press("Escape")
}

/** Chooses something from the plus. */
async function choosePlus(page: Page, name: string) {
  if (isPhoneSize()) {
    await page.getByRole("link", { name: "Create or request" }).click()
    await expectNoSidewaysScroll(page)
    await page
      .getByRole("dialog", { name: "New", exact: true })
      .getByRole("link", { name })
      .click()
    return
  }
  await page.getByRole("button", { name: "Create or request" }).click()
  await expectNoSidewaysScroll(page)
  await page.getByRole("menuitem", { name }).click()
}

/** A phone has the page's rarer buttons and the views behind "…". */
async function openMore(page: Page) {
  if (!isPhoneSize()) return
  // A form that was just saved is still closing.
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.getByRole("link", { name: "More for this page" }).click()
  await expect(
    page.getByRole("dialog", { name: "More for this page" })
  ).toBeVisible()
}

/** Clears the filters. */
async function resetFilters(page: Page) {
  if (isPhoneSize()) await page.getByRole("link", { name: /^Filter/ }).click()
  await page.getByRole("button", { name: "Reset", exact: true }).click()
  if (isPhoneSize()) await showResults(page)
}

async function showResults(page: Page) {
  await page.getByRole("button", { name: "Show results" }).click()
  await expect(page.getByRole("dialog", { name: "Filter" })).toHaveCount(0)
}

/** Chooses List, Board or Calendar. */
async function chooseView(page: Page, name: string) {
  await openMore(page)
  await page.getByRole("tab", { name }).click()
  await expect(
    page.getByRole("dialog", { name: "More for this page" })
  ).toHaveCount(0)
}

/** Chooses in one filter, and closes it again. */
async function filterBy(
  page: Page,
  title: string,
  ...choices: (string | RegExp)[]
) {
  if (isPhoneSize()) {
    await page.getByRole("link", { name: /^Filter/ }).click()
    const drawer = page.getByRole("dialog", { name: "Filter" })
    for (const name of choices) {
      await drawer
        .getByRole("region", { name: title })
        .getByRole("checkbox", { name })
        .click()
    }
    await expectNoSidewaysScroll(page)
    await showResults(page)
    return
  }
  await page.getByRole("button", { name: title }).click()
  for (const name of choices) await page.getByRole("option", { name }).click()
  await page.keyboard.press("Escape")
}

/** Scrolls down the page and looks for anything that lies over the top bar. */
async function expectToScrollUnderTopBar(page: Page) {
  await expect(page.getByLabel("Loading")).toHaveCount(0)
  const found = await page.evaluate(() => {
    const bar = document.querySelector("header.sticky")
    const page = bar?.parentElement
    if (!page) throw new Error("There is no top bar")
    // So that the end of a short page gets there too.
    const space = document.createElement("div")
    space.style.flex = "0 0 100vh"
    bar.nextElementSibling?.append(space)
    const { left, right, top, height } = bar.getBoundingClientRect()
    const end = document.documentElement.scrollHeight - window.innerHeight
    const found = new Set<string>()
    for (let y = 0; y <= end; y += 12) {
      window.scrollTo({ top: y, behavior: "instant" })
      for (let x = left + 4; x < right; x += 12) {
        const seen = document.elementFromPoint(x, top + height / 2)
        if (!bar.contains(seen)) found.add(seen?.textContent ?? "nothing")
      }
    }
    window.scrollTo({ top: 0, behavior: "instant" })
    space.remove()
    return [...found]
  })
  expect(found).toEqual([])
}

test("the days of a calendar scroll under the top bar", async ({ page }) => {
  await page.goto("/tasks?view=calendar")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expectToScrollUnderTopBar(page)
})

test("finding an employee", async ({ page }) => {
  await page.goto("/employees")
  await page.getByLabel("Search employees").fill("champa")

  await expect(page.getByRole("status")).toHaveText("1 person")
  await expect(
    page.getByText("Champa Testwala").filter({ visible: true })
  ).toHaveCount(1)

  await page.getByLabel("Search employees").fill("")
  await filterBy(page, "Department", "Accounts", "Sales")
  // One more has left the company, which HR sees only after asking for it.
  await expect(page.getByRole("status")).toHaveText("3 people")

  const filter = isPhoneSize()
    ? page.getByRole("link", { name: "Filter, in use" })
    : page.getByRole("button", { name: "Department" })
  await expect(filter).toContainText(isPhoneSize() ? "Filter" : "AccountsSales")
  await filterBy(page, "Department", "IT")
  await expect(filter).toContainText(isPhoneSize() ? "Filter" : "3 selected")

  await resetFilters(page)
  await expect(page.getByLabel("Search employees")).toHaveValue("")
})

test("opening a person from anywhere on their row", async ({
  page,
}, testInfo) => {
  await page.goto("/employees")
  const row =
    testInfo.project.name === "phone"
      ? page.getByRole("listitem").filter({ hasText: "NG-0003" })
      : page.getByRole("row").filter({ hasText: "NG-0003" })
  const box = (await row.boundingBox())!
  await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2)

  await expect(page).toHaveURL("/employees/NG-0003")
  await expect(
    page.getByRole("heading", { name: "Champa Testwala", level: 1 })
  ).toBeVisible()
})

test("a form shows what is wrong under each field", async ({ page }) => {
  await page.goto("/employees/new")
  await page.getByLabel("Company email").fill("sample")
  await page.getByRole("button", { name: "Add employee" }).click()

  const field = (name: string) => page.locator(`[data-field=${name}]`)
  await expect(field("fullName")).toContainText("Fill this in.")
  await expect(page.getByLabel("Full name")).toBeFocused()
  await expect(page.getByLabel("Full name")).toHaveAttribute(
    "aria-invalid",
    "true"
  )
  await expect(field("companyEmail")).toContainText("Enter a full email")
  await expect(field("departmentId")).toContainText("Choose one")
  await expect(field("status")).toContainText("Choose one")
  await expect(field("joiningDate")).toContainText("Choose a date.")
  await expectNoSidewaysScroll(page)

  // Each one goes away once it is right, and the others stay.
  await page.getByLabel("Full name").fill("Sample Person")
  await expect(field("fullName").getByRole("alert")).toHaveCount(0)
  await page.getByLabel("Status").click()
  await page.getByRole("option", { name: "Probation" }).click()
  await expect(field("status").getByRole("alert")).toHaveCount(0)
  await expect(field("joiningDate")).toContainText("Choose a date.")
})

test("a button shows that it is working, and nothing gets lost", async ({
  page,
}) => {
  await page.goto("/tasks/new")
  const form = page.getByRole("dialog", { name: "New task" })
  const title = form.getByLabel("Task", { exact: true })
  const add = form.getByRole("button", { name: "Add task" })
  await title.fill("Never saved")
  const { width } = (await add.boundingBox())!
  const color = await add.evaluate((one) => getComputedStyle(one).opacity)
  let asked = 0
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/tasks")) asked++
  })
  const saving = await holdSaving(page, "**/api/tasks")
  // Enter in the field sends it too.
  await title.press("Enter")
  await expect(add).toHaveAttribute("aria-busy", "true")
  await expect(form.getByRole("status")).toHaveText("Saving…")
  await expect(add).toHaveCSS("opacity", color)
  // The drawer may still be sliding, which rounds the width a little.
  expect((await add.boundingBox())!.width).toBeCloseTo(width, 1)
  // Neither a click, Enter nor the keyboard changes or sends anything.
  await add.click({ force: true, position: { x: width / 2, y: 10 } })
  await page.keyboard.press("Enter")
  await page.keyboard.type("more")
  await expect(title).toHaveValue("Never saved")
  await expect(form.getByRole("button", { name: "Cancel" })).toBeEnabled()

  saving.lose()
  await expect(form.getByRole("alert")).toContainText("Not saved")
  await expect(add).not.toHaveAttribute("aria-busy")
  await expect(title).toHaveValue("Never saved")
  await expect(title).toBeFocused()
  expect(asked).toBe(1)
  await title.fill("Can be changed again")
})

test("choosing an employee number", async ({ page }) => {
  await page.goto("/employees/new")
  const number = page.getByLabel("Employee ID")

  await expect(number).toHaveValue(/^[0-9]{4}$/)
  await number.fill("3")
  await expect(page.getByText("NG-0003 is already used.")).toBeVisible()
  await number.fill("250")
  await expect(page.getByText("is already used")).toHaveCount(0)
})

test("adding an employee", async ({ page, baseURL }, testInfo) => {
  // Both screen sizes share the made-up people, so each adds its own person.
  const number = testInfo.project.name === "phone" ? "0301" : "0302"
  await page.goto("/employees/new")
  await page.getByLabel("Employee ID").fill(number)
  await page.getByLabel("Full name").fill("Jamal Tryout")
  await page.getByLabel("Company email").fill(`person${number}@example.com`)
  await page.getByLabel("Primary mobile").fill("01000 000301")
  await page.getByLabel("Department").fill("it")
  await page.getByRole("option", { name: "IT", exact: true }).click()
  await page.getByLabel("Designation").fill("support")
  await page.getByRole("option", { name: "Support Engineer" }).click()
  await page.getByLabel("Reporting manager").fill("esha")
  await page.getByRole("option", { name: "Esha Demo" }).click()
  await page.getByLabel("Employment type").click()
  await page.getByRole("option", { name: "Contract" }).click()
  await page.getByLabel("Status").click()
  await page.getByRole("option", { name: "On probation" }).click()
  await setDate(page.getByLabel("Joining date"), "2026-02-01")
  await expect(
    page.getByRole("checkbox", { name: "Give a login" })
  ).toBeChecked()
  await page.getByRole("button", { name: "Add employee" }).click()

  await expect(page).toHaveURL(`/employees/NG-${number}`)
  await expect(
    page.getByRole("heading", { name: "Jamal Tryout", level: 1 })
  ).toBeVisible()
  await expect(page.getByText("Esha Demo")).toBeVisible()
  await expect(page.getByText("Contract", { exact: true })).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-6", url: baseURL }])
  await page.goto("/users")
  await page.getByLabel("Search users").fill(number)
  await expect(listRow(page, "Jamal Tryout")).toContainText("Invited")

  // Nothing happened to this person yet, so the record can go again.
  await page.context().clearCookies({ name: "sample-person" })
  await page.goto(`/employees/NG-${number}?tab=job`)
  await page.getByRole("button", { name: "Delete", exact: true }).click()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Delete record" }).click()
  await expect(page).toHaveURL("/employees")
  await page.getByLabel("Search employees").fill(number)
  await expect(page.getByText("Jamal Tryout")).toHaveCount(0)
})

test("editing a record", async ({ page }, testInfo) => {
  // Each screen size changes a different person.
  const code = testInfo.project.name === "phone" ? "NG-0002" : "NG-0004"
  await page.goto(`/employees/${code}`)

  await page.getByRole("link", { name: "Edit: Personal details" }).click()
  await page.getByLabel("Mother's name").fill("Sample Mother")
  await page.getByLabel("Blood group").click()
  await page.getByRole("option", { name: "AB+" }).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page).toHaveURL(`/employees/${code}`)
  await expect(page.getByText("Sample Mother")).toBeVisible()
  await expect(page.getByText("AB+")).toBeVisible()

  await page.getByRole("link", { name: "Edit: Emergency contacts" }).click()
  await page.getByLabel("Name").first().fill("Sample Relative")
  await page.getByLabel("Relationship").first().fill("Sister")
  await page.getByLabel("Phone").first().fill("01000 000099")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("Sample Relative, Sister")).toBeVisible()
})

test("planning a job change and cancelling it", async ({ page }, testInfo) => {
  const code = testInfo.project.name === "phone" ? "NG-0002" : "NG-0004"
  await page.goto(`/employees/${code}`)
  await page.getByRole("tab", { name: "Job" }).click()
  await page.getByRole("link", { name: "Change: Job history" }).click()
  await setDate(page.getByLabel("Starts on"), "2040-01-01")
  await expect(page.getByLabel("Reporting manager")).not.toHaveValue("")
  await page.getByLabel("Department").fill("oper")
  await page.getByRole("option", { name: "Operations" }).click()
  await page.getByRole("button", { name: "Save job change" }).click()

  await expect(page.getByText("Planned", { exact: true })).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: /^Cancel the change/ }).click()
  await answer(page, "Keep it")
  await expect(page.getByText("Planned", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: /^Cancel the change/ }).click()
  await answer(page, "Cancel the change")
  await expect(page.getByText("Planned", { exact: true })).toHaveCount(0)
})

test("saving, showing and removing an official ID", async ({
  page,
}, testInfo) => {
  const code = testInfo.project.name === "phone" ? "NG-0002" : "NG-0004"
  await page.goto(`/employees/${code}/edit/official-ids`)
  await page.getByLabel("NID number").fill("123")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("An NID number has")).toBeVisible()
  problems = [] // The browser reports the refusal above by itself.
  await page.getByLabel("NID number").fill("000 000 0000")
  await page.getByRole("button", { name: "Save changes" }).click()

  await expect(page).toHaveURL(`/employees/${code}?tab=documents`)
  await expect(page.getByText("0000000000")).toHaveCount(0)
  await page.getByRole("button", { name: "Show: NID number" }).click()
  await expect(page.getByText("0000000000")).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Hide: NID number" }).click()
  await expect(page.getByText("0000000000")).toHaveCount(0)

  await page.getByRole("link", { name: "Edit: Official IDs" }).click()
  await page.getByRole("checkbox").click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page).toHaveURL(`/employees/${code}?tab=documents`)
  await expect(
    page.getByRole("button", { name: "Show: NID number" })
  ).toHaveCount(0)
})

test("background, consent and HR notes", async ({ page }, testInfo) => {
  const code = testInfo.project.name === "phone" ? "NG-0002" : "NG-0004"
  const record = `/employees/${code}`
  await page.goto(`${record}/edit/background`)
  await page.getByRole("button", { name: "Add education" }).click()
  await page.getByRole("button", { name: "Add education" }).click()
  await page.getByLabel("Qualification").last().fill("Sample degree")
  await page.getByLabel("Institution").last().fill("Example University")
  await page.getByRole("button", { name: "Remove: Education 1" }).click()
  await page.getByRole("button", { name: "Add past employer" }).click()
  await page.getByLabel("Company").fill("Example Ltd")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page).toHaveURL(record)
  await expect(page.getByText("Sample degree")).toBeVisible()
  await expect(page.getByText("Example Ltd")).toBeVisible()

  await page.getByRole("tab", { name: "Documents" }).click()
  await page.getByRole("link", { name: "Add: Consent" }).click()
  await setDate(page.getByLabel("Given on"), "2026-01-04")
  await page.getByLabel("What they agreed to").fill("Sample wording")
  await page.getByRole("button", { name: "Save consent" }).click()
  await page.getByRole("link", { name: "Withdraw: Consent" }).click()
  await setDate(page.getByLabel("Withdrawn on"), "2026-02-01")
  await page.getByRole("button", { name: "Withdraw consent" }).click()
  await expect(page.getByText("withdrawn on 1 February 2026")).toBeVisible()

  await page.getByRole("tab", { name: "Notes" }).click()
  await page.getByRole("link", { name: "Add: HR notes" }).click()
  await page.getByRole("textbox", { name: "Note" }).fill("Sample note")
  await page.getByRole("button", { name: "Save note" }).click()
  await expect(page.getByText("Sample note")).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test("suggesting a change, and HR deciding", async ({
  page,
  baseURL,
}, testInfo) => {
  // Each screen size uses a different person, and gets a different answer.
  const isPhone = testInfo.project.name === "phone"
  const number = isPhone ? 5 : 2
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])

  await signInAs(number)
  await page.goto(`/employees/NG-000${number}`)
  await page
    .getByRole("link", { name: "Suggest a change: Personal details" })
    .click()
  const drawer = page.getByRole("dialog")
  await page
    .getByRole("textbox", { name: "Spouse's name" })
    .fill("Sample Spose")
  await page.getByRole("button", { name: "Send to HR" }).click()
  await expect(page).toHaveURL(/\/requests\/.+/)
  await expect(drawer.getByText("Waiting")).toBeVisible()
  await expectNoSidewaysScroll(page)

  // A mistake can still be corrected while it waits.
  await drawer.getByRole("link", { name: "Change it" }).click()
  await expect(
    page.getByRole("textbox", { name: "Spouse's name" })
  ).toHaveValue("Sample Spose")
  await expectNoSidewaysScroll(page)
  // Taking everything back withdraws it.
  await page.getByRole("textbox", { name: "Spouse's name" }).fill("")
  await page.getByRole("button", { name: "Send to HR" }).click()
  await expect(drawer.getByText("Withdrawn", { exact: true })).toBeVisible()

  await page.goto(`/employees/NG-000${number}/edit/personal`)
  await page
    .getByRole("textbox", { name: "Spouse's name" })
    .fill("Sample Spose")
  await page.getByRole("button", { name: "Send to HR" }).click()
  await drawer.getByRole("link", { name: "Change it" }).click()
  await page
    .getByRole("textbox", { name: "Spouse's name" })
    .fill("Sample Spouse")
  await page.getByRole("button", { name: "Send to HR" }).click()
  await expect(page).toHaveURL(/\/requests\/.+/)
  await expect(drawer.getByText("Sample Spouse")).toBeVisible()
  await expect(drawer.getByText("Waiting")).toBeVisible()
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0)
  const address = page.url()

  await signInAs(1)
  await page.goto(address)
  await expect(drawer.getByText("Sample Spouse")).toBeVisible()
  await expectNoSidewaysScroll(page)
  if (isPhone) {
    await drawer.getByRole("button", { name: "Approve" }).click()
    await confirmApproval(page)
    await expect(drawer.getByText("Approved", { exact: true })).toBeVisible()
    await page.goto(`/employees/NG-000${number}`)
    await expect(page.getByText("Sample Spouse")).toBeVisible()
  } else {
    await drawer.getByRole("button", { name: "Refuse" }).click()
    await page.getByLabel("Reason").fill("Please check the number")
    const question = page.getByRole("dialog", { name: "Refuse this request" })
    await question.getByRole("button", { name: "Refuse" }).click()
    await expect(question).toHaveCount(0)
    await expect(drawer.getByText("Refused", { exact: true })).toBeVisible()
    await expect(drawer.getByText("Please check the number")).toBeVisible()
  }
})

test("changing one's own contacts and photo at once", async ({
  page,
  context,
}, testInfo) => {
  const number = testInfo.project.name === "phone" ? 3 : 6
  await context.addCookies([
    {
      name: "sample-person",
      value: `sample-${number}`,
      url: "http://localhost:4173",
    },
  ])
  await page.goto(`/employees/NG-000${number}`)
  await page.getByRole("link", { name: "Edit: Personal contact" }).click()
  await page.getByLabel("Second mobile").fill("01000 000777")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("01000 000777")).toBeVisible()

  await openMore(page)
  await page.getByRole("link", { name: "Edit photo" }).click()
  await page.getByLabel("New photo").setInputFiles({
    name: "picture.png",
    mimeType: "image/png",
    buffer: await page.screenshot(),
  })
  await expect(page.locator("form img")).toBeVisible()
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(
    page.locator('main img[src^="/api/photos/"]').first()
  ).toBeVisible()

  await context.clearCookies({ name: "sample-person" })
  await page.goto("/")
  await page.getByRole("button", { name: /^Notifications/ }).click()
  const tray = page.getByRole("dialog", { name: "Notifications" })
  await expect(tray).toContainText("changed their photo")
  await expect(tray).toContainText("changed their contact details")
  await expectNoSidewaysScroll(page)
})

test("sending a document, and HR opening and accepting it", async ({
  page,
  baseURL,
}, testInfo) => {
  const number = testInfo.project.name === "phone" ? 3 : 6
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  const drawer = page.getByRole("dialog")

  await signInAs(number)
  await page.goto(`/employees/NG-000${number}?tab=documents`)
  await page.getByRole("link", { name: "Send to HR: Files" }).click()
  const file = drawer.getByLabel("File")
  await file.setInputFiles({
    name: "program.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("made up"),
  })
  await expect(drawer.getByText("Choose a PDF, photo,")).toBeVisible()
  await file.setInputFiles({
    name: "nid.png",
    mimeType: "image/png",
    buffer: await page.screenshot(),
  })
  await expect(
    drawer.getByRole("img", { name: "The photo as it will be saved" })
  ).toBeVisible()
  await drawer.getByRole("combobox", { name: "What it is" }).click()
  await page.getByRole("option", { name: "NID copy" }).click()
  await expectNoSidewaysScroll(page)
  await drawer.getByRole("button", { name: "Send to HR" }).click()
  await expect(drawer).toHaveCount(0)
  await expect(page.getByText(/^nid\.jpg, /)).toBeVisible()
  await expectNoSidewaysScroll(page)

  await signInAs(1)
  await page.goto("/")
  await page.getByRole("button", { name: /^Notifications/ }).click()
  await page
    .locator(`a[href^="/employees/NG-000${number}/documents/"]`)
    .first()
    .click()
  await expect(drawer.getByRole("img", { name: "nid.jpg" })).toBeVisible()
  await expect(
    page.getByRole("tab", { name: "Documents", includeHidden: true })
  ).toHaveAttribute("aria-selected", "true")
  await expectNoSidewaysScroll(page)
  const download = page.waitForEvent("download")
  await drawer.getByRole("link", { name: "Download" }).click()
  expect((await download).suggestedFilename()).toBe("nid.jpg")
  await drawer.getByRole("button", { name: "Accept" }).click()
  await answer(page, "Accept")
  await expect(drawer.getByText("Waiting for HR")).toHaveCount(0)

  await signInAs(number)
  await page.reload()
  await expect(drawer.getByRole("img", { name: "nid.jpg" })).toBeVisible()
  await expect(drawer.getByRole("button", { name: "Remove" })).toHaveCount(0)

  // HR removes it, so the test can run again.
  await signInAs(1)
  await page.reload()
  await drawer.getByRole("button", { name: "Remove" }).click()
  await answer(page, "Remove")
  await expect(page.getByText("No files yet")).toBeVisible()
})

test("suggesting education, and HR approving", async ({
  page,
  baseURL,
}, testInfo) => {
  const number = testInfo.project.name === "phone" ? 5 : 6
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])

  await signInAs(number)
  await page.goto(`/employees/NG-000${number}`)
  await page.getByRole("link", { name: "Suggest a change: Background" }).click()
  await page.getByRole("button", { name: "Add education" }).click()
  await page.getByLabel("Qualification").fill("Sample diploma")
  await page.getByLabel("Institution").fill("Example College")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Send to HR" }).click()
  await expect(page).toHaveURL(/\/requests\/.+/)

  const drawer = page.getByRole("dialog")
  await signInAs(1)
  await page.reload()
  await expect(drawer.getByText("Sample diploma")).toBeVisible()
  await expectNoSidewaysScroll(page)
  await drawer.getByRole("button", { name: "Approve" }).click()
  await confirmApproval(page)
  await expect(drawer.getByText("Approved", { exact: true })).toBeVisible()
  await page.goto(`/employees/NG-000${number}`)
  await expect(page.getByText("Sample diploma")).toBeVisible()
})

test("managing the department list", async ({ page }, testInfo) => {
  const name = `Department ${testInfo.project.name}`
  await openSettings(page, "Company lists")
  await page.getByRole("button", { name: "Add department" }).click()
  const form = page.getByRole("dialog", { name: "New department" })
  await form.getByLabel("Name").fill(name)
  await form.getByRole("button", { name: "Add department" }).click()

  const change = (which: string) =>
    listRow(page, which).getByRole("button", { name: `Change ${which}` })
  await change(name).click()
  await page.getByRole("menuitem", { name: "Rename" }).click()
  await page.getByLabel("Name", { exact: true }).fill(`${name} two`)
  await page.getByRole("button", { name: "Save name" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)

  await page.getByLabel("Search departments").fill("nothing like it")
  await page.getByRole("button", { name: "Reset filters" }).click()
  await page.getByLabel("Search departments").fill(`${name} TWO`)
  await expect(page.getByRole("button", { name: /^Change / })).toHaveCount(1)
  await change(`${name} two`).click()
  await page.getByRole("menuitem", { name: "Switch off" }).click()
  await answer(page, "Switch off")
  await expect(listRow(page, `${name} two`)).toContainText("Off")

  // The address keeps the list, also after a reload.
  if (testInfo.project.name === "phone") {
    await page.getByRole("combobox", { name: "List" }).click()
    await page.getByRole("option", { name: "Work locations" }).click()
  } else {
    await page.getByRole("tab", { name: /^Work locations/ }).click()
  }
  await expect(listRow(page, "Head office")).toContainText("On")
  await expect(page.getByLabel("Search work locations")).toHaveValue("")
  await page.reload()
  await expect(listRow(page, "Head office")).toBeVisible()
  await expect(page.getByRole("button", { name: "Add location" })).toBeVisible()
  await expectNoSidewaysScroll(page)
  // The tabs don't fit beside the menu on a tablet.
  await page.setViewportSize({ width: 768, height: 800 })
  await expect(page.getByRole("combobox", { name: "List" })).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page.goto("/employees/new")
  await page.getByLabel("Department").fill(name)
  await expect(page.getByText("No results found.")).toBeVisible()
})

test("a custom field appears on the record", async ({ page }, testInfo) => {
  const isPhone = testInfo.project.name === "phone"
  const name = isPhone ? "Shirt size" : "Locker size"
  const record = `/employees/${isPhone ? "NG-0002" : "NG-0004"}`
  await openSettings(page, "Custom fields")
  await page.getByRole("link", { name: "Add custom field" }).first().click()
  await page.getByLabel("Name", { exact: true }).fill(name)
  await page.getByLabel("Kind of answer").click()
  await page.getByRole("option", { name: "List to choose from" }).click()
  await page.getByLabel("Choices").fill("Small\nLarge")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Add custom field" }).click()
  await expect(page).toHaveURL("/settings/fields")
  await expect(listRow(page, name)).toContainText("HR only")

  await page.goto(record)
  await page.getByRole("link", { name: "Edit: More details" }).click()
  await page.getByLabel(name).click()
  await page.getByRole("option", { name: "Large" }).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  // The form also says "Large" while it closes.
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page.getByText("Large", { exact: true })).toBeVisible()
})

test("setting up leave", async ({ page, baseURL }, testInfo) => {
  const isPhone = testInfo.project.name === "phone"
  const name = isPhone ? "Study leave" : "Travel leave"
  await openSettings(page, "Leave")
  await expect(listRow(page, "14 days each calendar year")).toBeVisible()

  await page.getByRole("link", { name: "Add type" }).click()
  await page.getByLabel("Name", { exact: true }).fill(name)
  await page.getByLabel("How people get days").click()
  await page.getByRole("option", { name: "A fixed number each year" }).click()
  await page.getByLabel("Days each year").fill("2.5")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Add leave type" }).click()
  await expect(page).toHaveURL("/settings/leave")
  await page.getByRole("link", { name }).click()
  await page.getByRole("checkbox", { name: "In use" }).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(listRow(page, name)).toContainText("Off")

  const year = new Date().getFullYear() + (isPhone ? 1 : 2)
  await page.getByRole("link", { name: "Add holiday" }).click()
  await expect(page.getByRole("dialog", { name: "New holiday" })).toBeVisible()
  await page.getByLabel("Name", { exact: true }).fill("Sample feast")
  await setDate(page.getByLabel("First day"), `${year}-03-01`)
  await setDate(page.getByLabel("Last day"), `${year}-03-02`)
  await page.getByRole("button", { name: "Add holiday" }).click()
  await expect(page).toHaveURL("/settings/leave")
  await expect(listRow(page, `2 March ${year}`)).toBeVisible()

  // Everyone sees both days as one holiday.
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-3", url: baseURL }])
  await page.goto("/leave")
  await page.getByRole("tab", { name: "Holidays" }).click()
  await expect(page).toHaveURL("/leave?tab=holidays")
  await page.getByRole("combobox", { name: "Year" }).click()
  await page.getByRole("option", { name: String(year) }).click()
  await expect(listRow(page, "Sample feast")).toContainText(
    `1 to 2 March ${year}`
  )
  await expect(page.getByRole("status")).toHaveText("2 days")
  await expect(page.getByRole("link", { name: "Change holidays" })).toHaveCount(
    0
  )
  await expectNoSidewaysScroll(page)

  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-1", url: baseURL }])
  // The address that it had before leads to the tab.
  await page.goto("/leave/holidays")
  await expect(page).toHaveURL("/leave?tab=holidays")
  await openMore(page)
  await page.getByRole("link", { name: "Change holidays" }).click()
  await page
    .getByRole("button", { name: `Remove Sample feast, 1 March ${year}` })
    .click()
  await answer(page, "Remove holiday")
  await expect(listRow(page, `1 March ${year}`)).toHaveCount(0)
  await expectNoSidewaysScroll(page)
})

test("correcting a leave balance", async ({ page, baseURL }, testInfo) => {
  const number = testInfo.project.name === "phone" ? 2 : 4
  await page.goto(`/employees/NG-000${number}`)
  await openMore(page)
  await page.getByRole("link", { name: "Open: Leave" }).click()
  await openMore(page)
  await page.getByRole("link", { name: "Correct a balance" }).click()
  await page.getByLabel("Leave type").click()
  await page.getByRole("option", { name: "Annual leave" }).click()
  await page.getByLabel("Days left should be").fill("7.5")
  await page.getByLabel("Reason").fill("Balance from before this tool")
  await page.getByRole("button", { name: "Save balance" }).click()
  await expect(
    listRow(page, "Annual leave").filter({ hasText: "7.5 days" })
  ).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page
    .context()
    .addCookies([
      { name: "sample-person", value: `sample-${number}`, url: baseURL },
    ])
  await page.goto("/leave")
  await expect(
    listRow(page, "Annual leave").filter({ hasText: "7.5 days" })
  ).toBeVisible()
  await page.getByRole("tab", { name: "History" }).click()
  await filterBy(page, "Leave type", "Annual leave")
  await expect(page).toHaveURL("/leave?tab=history&type=Annual+leave")
  await expect(listRow(page, "Casual leave")).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  await expect(
    listRow(page, "Balance from before this tool").first()
  ).toBeVisible()
  await expect(page.getByRole("link", { name: /Correct/ })).toHaveCount(0)
})

test("requesting leave, and the manager deciding", async ({
  page,
  baseURL,
}, testInfo) => {
  // Both report to person 5, and each screen size uses another one.
  const isPhone = testInfo.project.name === "phone"
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  // A Sunday some weeks ahead, which is a working day.
  const day = new Date()
  day.setUTCDate(day.getUTCDate() + 28 - day.getUTCDay())
  const date = day.toISOString().slice(0, 10)

  await signInAs(isPhone ? 3 : 6)
  await page.goto("/leave")
  if (isPhone) await choosePlus(page, "Leave")
  else await page.getByRole("link", { name: "Request leave" }).click()
  await page.getByLabel("Leave type").click()
  await page.getByRole("option", { name: "Casual leave" }).click()
  await setDate(page.getByLabel("First day"), date)
  await expect(page.getByText("This uses 1 day.")).toBeVisible()
  await page.getByLabel("Part of the day").click()
  await page.getByRole("option", { name: "Morning only" }).click()
  await expect(page.getByText("This uses 0.5 days.")).toBeVisible()
  await page.getByLabel("Note (optional)").fill("Sample note")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Send request" }).click()
  await expect(page).toHaveURL(/\/requests\/.+/)
  const drawer = page.getByRole("dialog")
  await expect(
    drawer.getByText("Waiting for manager", { exact: true })
  ).toBeVisible()
  const address = page.url()

  await signInAs(5)
  await page.goto("/")
  await expect(
    page.getByRole("link", { name: /^Requests to approve \d+$/ })
  ).toHaveAttribute("href", "/approvals")
  await expectNoSidewaysScroll(page)
  // The buttons in its rows lie above the link of the row.
  await page.goto("/approvals")
  await expect(
    page.getByRole("button", { name: /^Approve/ }).first()
  ).toBeVisible()
  await expectToScrollUnderTopBar(page)
  // The link from the person's own list opens it among the approvals.
  await page.goto(address)
  await expect(drawer.getByText("Sample note")).toBeVisible()
  await expect(page).toHaveURL(/\/approvals\/.+/)
  await expectNoSidewaysScroll(page)
  await drawer.getByRole("button", { name: "Approve" }).click()
  await confirmApproval(page)
  await expect(
    drawer.getByText("Waiting for HR", { exact: true })
  ).toBeVisible()
  await expectNoSidewaysScroll(page)

  await signInAs(1)
  await page.goto("/approvals")
  await expectNoSidewaysScroll(page)
  await page.goto(address)
  await expect(drawer.getByText(/^Approved by the manager on/)).toBeVisible()
  await drawer.getByRole("button", { name: "Approve" }).click()
  await confirmApproval(page)
  await expect(drawer.getByText("Approved", { exact: true })).toBeVisible()

  await signInAs(isPhone ? 3 : 6)
  await page.goto(address)
  await page.goto("/away")
  // It opens with this month, which can already be the right one.
  await expect(page.getByRole("grid")).toBeVisible()
  const grid = page.getByRole("grid", { name: monthName(day) })
  if (!(await grid.isVisible())) {
    await page.getByRole("button", { name: /Next Month/ }).click()
  }
  await grid.getByRole("button", { name: dayName(day) }).click()
  await expect(page.getByText("Casual leave, morning")).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page.goto(address)
  await drawer.getByRole("button", { name: "Cancel leave: Casual" }).click()
  const question = page.getByRole("dialog", { name: "Cancel this leave?" })
  await question.getByRole("button", { name: "Cancel leave" }).click()
  await expect(question).toHaveCount(0)
  await expect(drawer.getByText("Cancelled", { exact: true })).toBeVisible()
})

test("employees can change only what is theirs to change", async ({
  page,
  baseURL,
}) => {
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-3", url: baseURL }])
  await page.goto("/employees/NG-0003")
  await expect(page.getByText("Personal details")).toBeVisible()
  await expect(
    page.getByRole("link", { name: /^(Edit|Change|Suggest a change):/ })
  ).toHaveCount(4)

  await page.goto("/employees/NG-0003/edit/work")
  await expect(page.getByText("Not available to you")).toBeVisible()
})

test("a colleague sees the directory without private details", async ({
  page,
  baseURL,
}) => {
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-2", url: baseURL }])
  await page.goto("/employees")
  await expect(
    page.getByRole("heading", { name: "Employees", level: 1 })
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Status" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Add employee" })).toHaveCount(0)

  await page.goto("/employees/NG-0003")
  await expect(page.getByText("person3@example.com")).toBeVisible()
  await expect(page.getByText("Personal details")).toHaveCount(0)
  await expect(page.getByText("Employment type")).toHaveCount(0)
})

test("searching a long list in a form", async ({ page }) => {
  await page.goto("/employees/new")
  await page.getByLabel("Designation").fill("support")
  await page.getByRole("option", { name: "Support Engineer" }).click()

  await expect(page.getByLabel("Designation")).toHaveValue("Support Engineer")

  await page.getByLabel("Reporting manager").fill("esha")
  await page.getByRole("option", { name: "Esha Demo" }).click()
  await expect(page.getByLabel("Reporting manager")).toHaveValue("Esha Demo")
})

test("the buttons at the top right", async ({ page }) => {
  await page.goto("/")
  if (isPhoneSize()) {
    await openMenu(page)
    await page.getByRole("tab", { name: "Dark" }).click()
  } else {
    await page.getByRole("button", { name: "Theme" }).click()
    await page.getByRole("menuitemradio", { name: "Dark" }).click()
  }
  await expect(page.locator("html")).toHaveClass(/dark/)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  await page.getByRole("button", { name: /^Notifications/ }).click()
  await expect(page.getByRole("dialog")).toContainText("Notifications")
  await page.keyboard.press("Escape")

  await signOut(page)
  await expect(page).toHaveURL("/sign-in")
})

test("every kind of request from the top bar, over any page", async ({
  page,
  baseURL,
}, testInfo) => {
  const number = testInfo.project.name === "phone" ? 3 : 6
  await page
    .context()
    .addCookies([
      { name: "sample-person", value: `sample-${number}`, url: baseURL },
    ])
  const drawer = page.getByRole("dialog", { name: "New request" })
  const choose = (type: string) => choosePlus(page, type)
  await page.goto("/employees?from=here")

  // The drawer opens over the page, and closing it changes nothing there.
  await choose("Work from home")
  await expect(drawer.getByText("Goes to your manager, then HR")).toBeVisible()
  await expect(drawer.getByLabel("First day")).toBeVisible()
  await expect(drawer.getByLabel("What should change?")).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  await drawer.getByRole("button", { name: "Cancel" }).click()
  await expect(drawer).toHaveCount(0)
  await expect(page).toHaveURL("/employees?from=here")

  // Another kind has fields of its own.
  await choose("Attendance correction")
  await expect(drawer.getByLabel("Started at")).toBeVisible()
  await drawer.getByRole("link", { name: "Change the kind of request" }).click()
  await drawer.getByRole("link", { name: /^IT help/ }).click()
  await expect(drawer.getByLabel("Started at")).toHaveCount(0)
  await expect(
    drawer.getByRole("link", { name: "Change the kind of request" })
  ).toBeFocused()
  await drawer.getByRole("button", { name: "Send request" }).click()
  await expect(drawer.locator("#subject")).toBeFocused()
  const subject = `Help on the ${testInfo.project.name}`
  await drawer.getByLabel("In a few words").fill(subject)
  await drawer.getByRole("button", { name: "Send request" }).click()
  await expect(page).toHaveURL(/\/requests\/office\/.+/)
  await expect(page.getByRole("dialog").getByText(subject)).toBeVisible()

  await page.goto("/leave")
  await choose("Change to my details")
  await expect(page).toHaveURL(/\/employees\/NG-\d+$/)
  await expect(drawer).toHaveCount(0)
})

test("creating something from the top bar, by role", async ({
  page,
  baseURL,
}) => {
  const openMenuAs = async (person: number) => {
    await page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
    await page.goto("/")
    await page
      .getByRole(isPhoneSize() ? "link" : "button", {
        name: "Create or request",
      })
      .click()
  }
  const items = page
    .getByRole("group", { name: "Create" })
    .getByRole(isPhoneSize() ? "link" : "menuitem")
  const everyone = ["New task", "New memo"]

  await openMenuAs(3)
  await expect(items).toHaveText(everyone)
  await openMenuAs(2)
  await expect(items).toHaveText([...everyone, "Add equipment"])
  await openMenuAs(1)
  await expect(items).toHaveText([...everyone, "Add employee", "New notice"])
  await expectNoSidewaysScroll(page)

  // The last request can still be reached on a phone.
  const last = page.getByRole(isPhoneSize() ? "link" : "menuitem", {
    name: "Change to my details",
  })
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport()

  await items.filter({ hasText: "New notice" }).click()
  await expect(page.getByRole("dialog", { name: "New notice" })).toBeVisible()
  await openMenuAs(1)
  await items.filter({ hasText: "Add employee" }).click()
  await expect(page).toHaveURL("/employees/new")
  await openMenuAs(2)
  await items.filter({ hasText: "Add equipment" }).click()
  await expect(
    page.getByRole("dialog", { name: "New equipment" })
  ).toBeVisible()
  await openMenuAs(3)
  await items.filter({ hasText: "New task" }).click()
  await expect(page.getByRole("dialog", { name: "New task" })).toBeVisible()
  await openMenuAs(3)
  await items.filter({ hasText: "New memo" }).click()
  await expect(page.getByRole("dialog", { name: "New memo" })).toBeVisible()
})

test("attendance on the home page, once a device sends punches", async ({
  page,
  baseURL,
}) => {
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  const today = officeToday()
  const missing = addDays(today, -1)
  // What the server says is tested without a browser.
  let attendance: HomeAttendance = {
    today: { firstAt: null, isNotIn: true, isAsked: false },
    missing: { date: missing, at: "09:02" },
    team: null,
    silentSince: null,
  }
  await page.route("**/api/home/attendance", (route) =>
    route.fulfill({ json: attendance })
  )

  await signInAs(3)
  await page.goto("/")
  const main = page.getByRole("main")
  await expect(main.getByRole("link", { name: "No punch today" })).toBeVisible()
  const urgent = page.getByRole("group", { name: "Urgent" })
  await expect(urgent).toContainText("Only one punch, at 9:02 am")
  await expectNoSidewaysScroll(page)
  await urgent.getByRole("link", { name: "Ask for a change" }).click()
  await expectDate(page.getByLabel("Day", { exact: true }), missing)
  await page.goto("/")
  await main
    .getByRole("link", { name: "Fix today's attendance" })
    .filter({ visible: true })
    .click()
  await expectDate(page.getByLabel("Day", { exact: true }), today)
  await expect(page.getByText("Finished at (optional)")).toBeVisible()

  attendance = {
    today: { firstAt: "08:57", isNotIn: false, isAsked: false },
    missing: null,
    team: { notIn: 3, late: 2, expected: 0 },
    silentSince: null,
  }
  await signInAs(1)
  await page.goto("/")
  await expect(main.getByText("Punched in at 8:57 am")).toBeVisible()
  await expect(
    main.getByRole("link", { name: "Fix today's attendance" })
  ).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  await page
    .getByRole("group", { name: "Today" })
    .getByRole("link", { name: "3 not in yet" })
    .click()
  await expect(page).toHaveURL("/attendance/team?status=notIn")
  if (isPhoneSize()) {
    await page.getByRole("link", { name: "Filter, in use" }).click()
    await expect(
      page.getByRole("checkbox", { name: "Not in yet" })
    ).toBeChecked()
  } else {
    await expect(page.getByRole("button", { name: "Status" })).toContainText(
      "Not in yet"
    )
  }
  await expectNoSidewaysScroll(page)
})

test("the home page leads to a record that needs details", async ({ page }) => {
  await page.goto("/")
  const card = page.getByRole("group", { name: "Coming up" })
  const records = card.getByRole("link", {
    name: /^Records with missing details \d+$/,
  })
  await records.click()
  const drawer = page.getByRole("dialog", {
    name: "Records with missing details",
  })
  await expect(drawer.getByRole("listitem").nth(5)).toBeVisible()
  await expectNoSidewaysScroll(page)
  await drawer.getByRole("button", { name: "Close" }).click()
  await expect(page).toHaveURL("/")
  await records.click()
  await drawer.getByRole("link", { name: /Champa Testwala/ }).click()
  await expect(page).toHaveURL("/employees/NG-0003")

  if (isPhoneSize())
    await page.getByRole("link", { name: "Back to Employees" }).click()
  else await page.getByRole("link", { name: "Employees" }).first().click()
  await expect(page.getByLabel("Search employees")).toBeVisible()
})

test("importing people from Excel", async ({ page }, testInfo) => {
  const first = testInfo.project.name === "phone" ? 501 : 601
  await page.goto("/employees/import")
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download template" }).click()
  const template = await readSheet(
    await readFile(await (await download).path())
  )
  const headers = template[0].map(String)

  const excel = async (answers: Record<string, string>[]) => ({
    name: "people.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      await (
        await makeExcel([
          {
            sheet: "Employees",
            widths: [],
            rows: [
              headers,
              ...answers.map((person) =>
                headers.map((header) => person[header] ?? "")
              ),
            ],
          },
        ])
      ).arrayBuffer()
    ),
  })
  const person = (number: number, changes = {}) => ({
    "Employee ID": `NG-0${number}`,
    "Full name": `Imported Sample ${number}`,
    "Company email": `import${number}@example.com`,
    "Primary mobile": "01000 000000",
    "Joining date": "31/01/2024",
    Department: "IT",
    Designation: `Tester ${first}`,
    "Employment type": "Permanent",
    Status: "Confirmed",
    ...changes,
  })

  await page
    .getByLabel("Excel file")
    .setInputFiles(await excel([person(first, { "Joining date": "soon" })]))
  await expect(
    page.getByText("Row 2: Joining date is missing or not valid.")
  ).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page
    .getByLabel("Excel file")
    .setInputFiles(await excel([person(first), person(first + 1)]))
  await expect(page.getByText(`Tester ${first}`)).toBeVisible()
  await expect(
    page.getByRole("checkbox", { name: "Give logins" })
  ).toBeChecked()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Import 2 people" }).click()

  await expect(page).toHaveURL("/employees")
  await page.getByLabel("Search employees").fill(`Imported Sample ${first + 1}`)
  await expect(page.getByRole("status")).toHaveText("1 person")
})

test("importing equipment from Excel, and exporting it", async ({
  page,
}, testInfo) => {
  const mark = testInfo.project.name
  await page.goto("/equipment")
  await openMore(page)
  await page.getByRole("link", { name: "Import" }).click()
  const template = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download template" }).click()
  const [headers] = await readSheet(
    await readFile(await (await template).path())
  )

  const excel = async (holder: string) => ({
    name: "equipment.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      await (
        await makeExcel([
          {
            sheet: "Equipment",
            widths: [],
            rows: [
              headers.map(String),
              headers.map((header) =>
                header === "Price in taka"
                  ? 85000
                  : ({
                      Name: `Imported laptop ${mark}`,
                      Type: `Type of ${mark}`,
                      "Sticker number": `X-${mark}`,
                      "Given to (employee ID)": holder,
                    }[String(header)] ?? "")
              ),
            ],
          },
        ])
      ).arrayBuffer()
    ),
  })
  await page.getByLabel("Excel file").setInputFiles(await excel("NG-0777"))
  await expect(
    page.getByText("Row 2: Given to (employee ID) is not someone who works")
  ).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByLabel("Excel file").setInputFiles(await excel("NG-0003"))
  await expect(page.getByText(`Type of ${mark}`)).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Import 1 item" }).click()
  await expect(page).toHaveURL("/equipment")

  await page.getByLabel("Search equipment").fill(`X-${mark}`)
  await expect(page.getByRole("status")).toHaveText("1 item")
  const file = page.waitForEvent("download")
  await openMore(page)
  await page.getByRole("button", { name: "Export" }).click()
  const rows = await readSheet(await readFile(await (await file).path()))
  expect(rows).toHaveLength(2)
  expect(rows[1]).toEqual(
    expect.arrayContaining([85000, "NG-0003", "Champa Testwala"])
  )
})

test("importing holidays from Excel", async ({ page }, testInfo) => {
  // Each width has a year of its own, because both share the database.
  const year = testInfo.project.name === "phone" ? 2041 : 2042
  const name = `Sample festival ${year}`
  await page.goto("/leave?tab=holidays")
  await openMore(page)
  await page.getByRole("link", { name: "Import" }).click()
  const excel = async (first: string) => ({
    name: "holidays.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      await (
        await makeExcel([
          {
            sheet: "Holidays",
            widths: [],
            rows: [
              ["Name", "First day", "Last day"],
              [name, first, `5/3/${year}`],
              ["Sample day", `26/3/${year}`, ""],
            ],
          },
        ])
      ).arrayBuffer()
    ),
  })
  await page.getByLabel("Excel file").setInputFiles(await excel("soon"))
  await expect(
    page.getByText("Row 2: First day is missing or not valid.")
  ).toBeVisible()
  await page.getByLabel("Excel file").setInputFiles(await excel(`3/3/${year}`))
  await expect(page.getByText(`${name}:`)).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Import 2 holidays" }).click()
  await expect(page).toHaveURL("/leave?tab=holidays")
  await page.goto(`/leave?tab=holidays&year=${year}`)
  await expect(listRow(page, name)).toContainText("3 days")
  await expectNoSidewaysScroll(page)
})

test("exporting requests to Excel", async ({ page }, testInfo) => {
  // Each width enters one of its own, so there is always one that is approved.
  const days = testInfo.project.name === "phone" ? 20 : 21
  const date = addDays(officeToday(), -days)
  const entered = await page.request.post(
    "/api/employees/NG-0004/attendance-corrections",
    { data: { kind: "home", date, note: "Sample" } }
  )
  expect(entered.ok()).toBe(true)
  for (const [path, name] of [
    ["/approvals", "requests"],
    ["/approvals?status=approved", "requests"],
  ]) {
    await page.goto(path)
    const download = page.waitForEvent("download")
    await openMore(page)
    await page.getByRole("button", { name: "Export" }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(new RegExp(`^${name}-`))
    const [headers, ...rows] = await readSheet(
      await readFile(await file.path())
    )
    expect(headers).toContain("Approved by manager")
    expect(rows.length).toBeGreaterThan(0)
    if (path.includes("approved")) {
      const status = headers.indexOf("Status")
      expect(new Set(rows.map((row) => row[status]))).toEqual(
        new Set(["Approved"])
      )
    }
  }
})

test("exporting people to Excel", async ({ page }) => {
  await page.goto("/employees")
  await openMore(page)
  await page.getByRole("link", { name: "Export" }).click()
  await page.getByRole("checkbox", { name: "Personal contact" }).click()
  const downloading = page.waitForEvent("download")
  await page.getByRole("button", { name: "Export" }).click()

  const file = await downloading
  expect(file.suggestedFilename()).toMatch(/^employees-\d{4}-\d\d-\d\d\.xlsx$/)
  const [headers, first] = await readSheet(await readFile(await file.path()))
  expect(headers).toContain("Primary mobile")
  expect(headers).not.toContain("Religion")
  expect(first.slice(0, 2)).toEqual(["NG-0001", "Ayesha Sample"])
})

test("an admin switches a login off and on, and gives a role", async ({
  page,
  baseURL,
}, testInfo) => {
  const isPhone = testInfo.project.name === "phone"
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-6", url: baseURL }])
  await page.goto("/users")
  await expect(listRow(page, "Dipu")).toBeVisible()
  await expectNoSidewaysScroll(page)
  // No other test signs in as these two, because their login goes off here.
  await page.getByLabel("Search users").fill(isPhone ? "hasan" : "dipu")
  await listRow(page, isPhone ? "Hasan" : "Dipu")
    .getByRole("link")
    .click()

  await page.getByRole("button", { name: "Switch off login" }).click()
  await answer(page, "Switch off login")
  const user = page.getByRole("dialog")
  await expect(user.getByText("Switched off")).toBeVisible()
  await page.getByRole("button", { name: "Switch on login" }).click()
  await answer(page, "Switch on login")
  await expect(user.getByText("Active", { exact: true })).toBeVisible()

  await page.getByRole("checkbox", { name: "Admin" }).click()
  await page.getByRole("button", { name: "Save roles" }).click()
  await expect(page.getByRole("button", { name: "Save roles" })).toBeDisabled()
  await expectNoSidewaysScroll(page)
  await page.reload()
  await expect(page.getByRole("checkbox", { name: "Admin" })).toBeChecked()

  // Not really sent, because the person signs in again in other tests.
  await page.route("**/api/users/*/email", (route) =>
    route.fulfill({ status: 204 })
  )
  const sent = page.waitForRequest("**/api/users/*/email")
  const email = page.getByLabel("Company email")
  const save = page.getByRole("button", { name: "Change email" })
  await expect(save).toBeDisabled()
  await email.fill("moved@example.com")
  await save.click()
  expect((await sent).postDataJSON()).toEqual({ email: "moved@example.com" })
  await expectNoSidewaysScroll(page)

  await page.goto("/activity")
  await expect(listRow(page, "Changed the roles: Admin").first()).toBeVisible()
  await expectNoSidewaysScroll(page)
  await filterBy(page, "Kind", "Settings")
  await expect(page.getByText("Changed the roles: Admin")).toHaveCount(0)
  await filterBy(page, "Kind", "Settings")

  await filterBy(page, "Person", /NG-0003/)
  await expect(page.getByText("Changed the roles: Admin")).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  await resetFilters(page)
  await expect(listRow(page, "Changed the roles: Admin").first()).toBeVisible()
  if (isPhoneSize()) await page.getByRole("link", { name: /^Filter/ }).click()
  await setDate(page.getByLabel("To", { exact: true }), "2026-01-01")
  if (isPhoneSize()) await showResults(page)
  await expect(page.getByText("matches these filters")).toBeVisible()
})

test("a phone has a bar at the bottom, and a way back instead of it", async ({
  page,
  context,
  baseURL,
}) => {
  test.skip(!isPhoneSize())
  const bar = page.getByRole("navigation", { name: "Main" })
  for (const [person, third] of [
    [3, "Requests"],
    [8, "Approvals"],
  ] as const) {
    await context.addCookies([
      { name: "sample-person", value: `sample-${person}`, url: baseURL },
    ])
    await page.goto("/")
    await expect(bar.getByRole("link")).toHaveText([
      /Home/,
      /Tasks/,
      "",
      new RegExp(third),
      "Menu",
    ])
    await expect(bar.getByRole("link", { name: "Home" })).toHaveAttribute(
      "aria-current",
      "page"
    )
  }

  // Closing a drawer leaves no step in the way of going back.
  await page.goto("/employees")
  await page.goto("/tasks")
  await openMenu(page)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page).toHaveURL("/tasks")
  // The back button closes one too, and keeps what was chosen in it.
  await page.getByRole("link", { name: /^Filter/ }).click()
  await page.getByRole("checkbox", { name: "Overdue" }).click()
  await expect(page).toHaveURL(/due=/)
  await page.goBack()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page).toHaveURL(/\/tasks\?.*due=[^&]+$/)
  await page.goBack()
  await expect(page).toHaveURL("/employees")

  // The menu opens a list without its filters, also the one that is open.
  await page.goto("/tasks?due=overdue")
  await openMenu(page)
  await page
    .getByRole("dialog", { name: "Menu" })
    .getByRole("link", { name: "My tasks" })
    .click()
  await expect(page).toHaveURL("/tasks")
  // On a list of tasks, the plus makes one for that list.
  await page.goto("/tasks/team")
  await choosePlus(page, "New task")
  await expect(page).toHaveURL("/tasks/team/new")

  // What opens from a list has the arrow back there, and no bar.
  await page.goto("/")
  await bar.getByRole("link", { name: "Menu" }).click()
  await page.getByRole("link", { name: "Employees" }).last().click()
  await expect(page).toHaveURL("/employees")
  await listRow(page, "Dipu").getByRole("link").first().click()
  await expect(page).toHaveURL("/employees/NG-0004")
  await expect(bar).toBeHidden()
  await expect(
    page.getByRole("button", { name: /^Notifications/ })
  ).toBeHidden()
  await page.getByRole("link", { name: "Back to Employees" }).click()
  await expect(page).toHaveURL("/employees")
  await expect(bar).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test("moving around with the menu", async ({ page }) => {
  await page.goto("/")
  await openMenu(page)
  await page.getByRole("link", { name: "Equipment" }).click()

  await expect(
    page.getByRole("heading", { name: "Equipment", level: 1 })
  ).toBeVisible()
  await expect(page.getByLabel("Search equipment")).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

test("another page starts at the top, and going back returns", async ({
  page,
}) => {
  // Little room, so that every page here is longer than the screen.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 400 })
  const top = () => page.evaluate(() => Math.round(window.scrollY))
  const title = (name: string) =>
    page.getByRole("heading", { name, level: 1, exact: true })
  await page.goto("/employees")
  const link = page
    .getByRole("link", { name: /Hasan/ })
    .filter({ visible: true })
    .first()
  await link.evaluate((row) => row.scrollIntoView({ block: "center" }))
  await expect.poll(top).toBeGreaterThan(100)
  const before = await top()

  await link.click()
  await expect(page).toHaveURL("/employees/NG-0008")
  await expect(page.getByRole("tab", { name: "Profile" })).toBeVisible()
  expect(await top()).toBe(0)

  // A drawer leaves the page behind it where it is.
  const edit = page.locator(
    'a[href="/employees/NG-0008/edit/emergency-contacts"]'
  )
  await edit.evaluate((button) => button.scrollIntoView({ block: "center" }))
  await expect.poll(top).toBeGreaterThan(50)
  const onRecord = await top()
  await edit.click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page).toHaveURL("/employees/NG-0008")
  expect(await top()).toBe(onRecord)

  // Reloading loads everything again, so the place is only there later.
  await page.reload()
  await expect.poll(top).toBe(onRecord)

  await page.goBack()
  await expect(page).toHaveURL("/employees/NG-0008")
  await page.goBack()
  await expect(title("Employees")).toBeVisible()
  await expect.poll(top).toBe(before)

  // An address that someone types is another page too.
  await page.goto("/employees/NG-0008")
  await expect(page.getByRole("tab", { name: "Profile" })).toBeVisible()
  expect(await top()).toBe(0)
  await page.goBack()
  await expect(title("Employees")).toBeVisible()
  await expect.poll(top).toBe(before)
})

test("finding someone in everyone's leave balances", async ({ page }) => {
  await page.goto("/leave/team")
  await expect(page.getByRole("status")).toContainText(/\d+ people/)
  await expect(page.getByRole("link", { name: /Gita Mockup/ })).toHaveCount(0)
  await filterBy(page, "Department", /Sales/)
  await page.getByLabel("Search employees").fill("hasan")
  await expect(page.getByRole("status")).toContainText("1 person")
  await expectNoSidewaysScroll(page)

  const download = page.waitForEvent("download")
  await openMore(page)
  await page.getByRole("button", { name: "Export" }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe("leave-balances.xlsx")
  // Only what the filters leave.
  const rows = await readSheet(await readFile(await file.path()))
  expect(rows.slice(1).map(([id]) => id)).toEqual(["NG-0008"])
  await page.getByRole("link", { name: /Hasan/ }).click()
  await expect(page).toHaveURL("/employees/NG-0008/leave")
})

test("importing leave balances from Excel", async ({ page }, testInfo) => {
  // Each width changes someone else, because both share the database.
  const number = testInfo.project.name === "phone" ? "NG-0004" : "NG-0008"
  await page.goto("/leave/team")
  await openMore(page)
  await page.getByRole("link", { name: "Import" }).click()
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download template" }).click()
  const [headers, ...people] = await readSheet(
    await readFile(await (await download).path())
  )
  const casual = headers.indexOf("Casual leave")
  expect(people.map(([id]) => id)).toContain(number)

  const file = async (days: string | number) => ({
    name: "balances.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      await (
        await makeExcel([
          {
            sheet: "Leave balances",
            widths: [],
            rows: [
              ["Employee ID", String(headers[casual])],
              [number, days],
            ],
          },
        ])
      ).arrayBuffer()
    ),
  })
  await page.getByLabel("Excel file").setInputFiles(await file("many"))
  await expect(
    page.getByText("Row 2: Casual leave must be a number of days")
  ).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page.getByLabel("Excel file").setInputFiles(await file(3.5))
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save 1 balance" }).click()
  await expect(page).toHaveURL("/leave/team")

  await page.goto(`/employees/${number}/leave?tab=history`)
  await expect(listRow(page, "Balance from Excel").first()).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test("a drawer stays open beside a form that someone filled in", async ({
  page,
}) => {
  const beside = { position: { x: 5, y: 5 } }
  const drawer = page.getByRole("dialog", { name: "New equipment" })
  const behind = page.locator("[data-slot=drawer-viewport]")
  await page.goto("/equipment/new")
  await expect(drawer.getByLabel("Name", { exact: true })).toBeVisible()
  await behind.click(beside)
  await expect(page).toHaveURL("/equipment")

  await page.getByRole("link", { name: "Add equipment" }).first().click()
  await drawer.getByLabel("Name", { exact: true }).fill("Sample")
  await behind.click(beside)
  await expect(drawer.getByLabel("Name", { exact: true })).toHaveValue("Sample")
  await drawer.getByRole("button", { name: "Cancel" }).click()
  await expect(page).toHaveURL("/equipment")
  await expect(drawer).toHaveCount(0)
})

test("setting up shifts", async ({ page }, testInfo) => {
  const name = `Shift ${testInfo.project.name}`
  await openSettings(page, "Attendance")
  await expectNoSidewaysScroll(page)
  await page.getByRole("link", { name: "Add shift" }).click()
  await page.getByLabel("Name").fill(name)
  await page.getByLabel("Starts at").fill("10:00")
  await page.getByLabel("Ends at").fill("19:00")
  await page.getByLabel("Late after, in minutes").fill("15")
  await page.getByLabel("Hours for a full day").fill("6.5")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Add shift" }).click()

  await page.getByRole("link", { name }).click()
  await page.getByRole("dialog").getByRole("link", { name: "Change" }).click()
  await setDate(page.getByLabel("From", { exact: true }), "2040-01-01")
  await page.getByLabel("Ends at").fill("16:00")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save working hours" }).click()
  await expect(page.getByText("10:00 am to 4:00 pm.")).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: /Cancel the change/ }).click()
  await answer(page, "Cancel the change")
  await expect(page.getByText("10:00 am to 4:00 pm.")).toBeHidden()

  const code = testInfo.project.name === "phone" ? "NG-0004" : "NG-0008"
  await page.goto(`/employees/${code}/edit/attendance`)
  await page.getByLabel("Device number").fill(code.slice(-1))
  const shift = page.getByRole("combobox", { name: "Shift", exact: true })
  await shift.click()
  await shift.fill(name)
  await page.getByRole("option", { name }).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("Choose the day the new shift")).toBeVisible()
  await setDate(page.getByLabel("Has this shift from"), "2026-02-01")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page).toHaveURL(`/employees/${code}?tab=job`)
  await expect(page.getByText(name)).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page.goto(`/employees/${code}/edit/attendance`)
  await page
    .getByRole("checkbox", { name: "Doesn't use the attendance device" })
    .click()
  await expectDate(page.getByLabel("Doesn't use it from"), /\d/)
  await setDate(page.getByLabel("Doesn't use it from"), "2026-02-01")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("Doesn't use it from")).toBeVisible()
  // This month can start with a weekend, and have no working day so far.
  await page.goto(`/employees/${code}/attendance`)
  await page.getByRole("button", { name: "Previous month" }).click()
  await expect(
    listRow(page, "Doesn't use the attendance device").first()
  ).toBeVisible()
})

test("the attendance device sends punches by itself", async ({
  page,
  request,
}, testInfo) => {
  // There is one device for the whole office, so one screen size is enough.
  test.skip(testInfo.project.name === "phone")
  const yesterday = addDays(officeToday(), -1)
  const attlog = (path: string) =>
    request.post(`${path}/iclock/cdata?SN=SAMPLE1&table=ATTLOG&Stamp=5`, {
      data: `903\t${yesterday} 09:01:00\t0\t15\t\t0\t0\n903\t2999-01-01 09:00:00\t0\t15\n`,
      headers: { "Content-Type": "text/plain" },
    })

  await page.goto("/settings/attendance")
  const card = page.getByRole("group", { name: "Attendance device" })
  await expect(card).toContainText("Not set up")
  await card.getByRole("link", { name: "Set up" }).click()
  await page.getByRole("button", { name: "Make the address" }).click()
  const shown = page.getByText(/\/d\/\d{12}$/)
  const address = (await shown.textContent())!
  const path = new URL(address).pathname

  // Without the secret address, nothing gets in.
  for (const wrong of ["", "/d/000000000000"]) {
    expect((await attlog(wrong)).status()).toBe(403)
  }
  const settings = await request.get(`${path}/iclock/cdata?SN=SAMPLE1`)
  expect(await settings.text()).toContain("ATTLOGStamp=0\n")
  expect(await (await attlog(path)).text()).toBe("OK: 2")
  // It can send the same punches twice.
  expect(await (await attlog(`${path}/`)).text()).toBe("OK: 2")
  const poll = await request.get(`${path}/iclock/getrequest?SN=SAMPLE1`)
  expect(await poll.text()).toBe("OK")
  const next = await request.get(`${path}/iclock/cdata?SN=SAMPLE1`)
  expect(await next.text()).toContain("ATTLOGStamp=5\n")

  await page.getByRole("button", { name: "Check again" }).click()
  const now = page.getByRole("region", { name: "Now" })
  await expect(now.getByText("Connected", { exact: true })).toBeVisible()
  await expect(page.getByText("Device SAMPLE1")).toBeVisible()
  await expect(page.getByText(/called with a wrong address/)).toBeVisible()
  await expect(
    page.getByText(/It sent punches with an unreadable time/)
  ).toBeVisible()
  await page.setViewportSize({ width: 360, height: 740 })
  await expectNoSidewaysScroll(page)

  await page.goto("/attendance/team/import")
  await expect(page.getByRole("link", { name: "Number 903" })).toContainText(
    "1 punch,"
  )

  await page.goto("/settings/attendance/device/replace")
  await page.getByRole("button", { name: "Replace address" }).click()
  await expect(page).toHaveURL("/settings/attendance/device")
  await expect(shown).toBeVisible()
  await expect(shown).not.toHaveText(address)
  expect((await attlog(path)).status()).toBe(403)

  // A page from before the address was made can't replace it.
  const current = await shown.textContent()
  const late = { data: { oldKey: null } }
  await request.post("/api/attendance-device/address", late)
  await page.reload()
  await expect(shown).toHaveText(current!)
})

test("importing punches and matching a number", async ({ page }, testInfo) => {
  const isPhone = testInfo.project.name === "phone"
  const number = isPhone ? "901" : "902"
  const name = isPhone ? "Champa Testwala" : "Esha Demo"
  await page.goto("/attendance/team")
  await openMore(page)
  await page.getByRole("link", { name: "Import" }).click()
  await setDate(page.getByLabel("Leave out punches before"), "2026-02-01")
  await page.getByLabel("File from the attendance device").setInputFiles({
    name: "attlog.dat",
    mimeType: "text/plain",
    buffer: Buffer.from(
      [
        `\t${number}\t2026-01-31 09:00:00\t1\t0`,
        `\t${number}\t2026-02-01 08:58:00\t1\t0`,
        `\t${number}\t2026-02-01 18:02:00\t1\t1`,
        "nonsense",
      ].join("\r\n")
    ),
  })
  await expect(page.getByText("1 line left out")).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Import 2 punches" }).click()
  await expect(page.getByText("2 punches are new")).toBeVisible()

  await page.getByRole("link", { name: `Number ${number}` }).click()
  await page.getByLabel("Whose number is this?").click()
  await page.getByLabel("Whose number is this?").fill(name)
  await page.getByRole("option", { name }).click()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save number" }).click()
  await expect(page).toHaveURL("/attendance/team/import")
  await expect(
    page.getByRole("link", { name: `Number ${number}` })
  ).toBeHidden()

  const code = isPhone ? "NG-0003" : "NG-0005"
  await page.goto(`/employees/${code}/edit/attendance`)
  await expect(page.getByLabel("Device number")).toHaveValue(number)
  await page.getByLabel("Device number").fill("")
  await expect(page.getByText("stay with this person")).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test("seeing one's own days, and a manager the team's", async ({
  page,
  baseURL,
}) => {
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  await signInAs(6)
  await page.goto("/attendance")
  await expect(page.getByRole("group", { name: "Summary" })).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Previous month" }).click()
  await expect(page.getByRole("button", { name: "Next month" })).toBeEnabled()
  // A year ago, and back to this month, which is the last one to choose.
  const [year, month] = officeToday().split("-")
  const choose = async (name: "Month" | "Year", option: string) => {
    await page.getByRole("combobox", { name }).click()
    await page.getByRole("option", { name: option }).click()
  }
  await choose("Year", String(Number(year) - 1))
  await choose("Month", "January")
  await expect(
    page.getByText("No days are counted in this month")
  ).toBeVisible()
  await choose("Month", "December")
  await choose("Year", year)
  await expect(page.getByRole("combobox", { name: "Month" })).toContainText(
    monthName(new Date(`${year}-${month}-01`)).split(" ")[0]
  )
  await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled()

  await signInAs(5)
  await page.goto("/attendance/team")
  await expect(listRow(page, "Farid Specimen")).toBeVisible()
  await expect(listRow(page, "Babul Example")).toHaveCount(0)
  await page.getByRole("button", { name: "Previous day" }).click()
  const row = listRow(page, "Farid Specimen")
  await expect(row).toContainText("9:25 am to 6:05 pm")
  await expectNoSidewaysScroll(page)
  // Today and back again, from the calendar.
  const pick = async (date: string) => {
    await page
      .getByRole("button", { name: /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), / })
      .click()
    await expectNoSidewaysScroll(page)
    const [chosenYear, chosenMonth] = date.split("-")
    await page
      .getByRole("combobox", { name: "Choose the Year" })
      .selectOption(chosenYear)
    await page
      .getByRole("combobox", { name: "Choose the Month" })
      .selectOption(String(Number(chosenMonth) - 1))
    await page.getByRole("button", { name: dayName(new Date(date)) }).click()
  }
  await pick(officeToday())
  await expect(page.getByRole("button", { name: "Next day" })).toBeDisabled()
  await pick(addDays(officeToday(), -1))
  await expect(row).toContainText("9:25 am to 6:05 pm")

  await row.click()
  await expect(page).toHaveURL("/employees/NG-0006/attendance")
  await expectNoSidewaysScroll(page)
})

test("answering requests from the list", async ({
  page,
  baseURL,
}, testInfo) => {
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  // Working days two weeks ahead. Each width takes others, because both share
  // the database.
  const sunday = new Date()
  sunday.setUTCDate(sunday.getUTCDate() + 14 - sunday.getUTCDay())
  const firstDay = testInfo.project.name === "phone" ? 0 : 2
  const days = [firstDay, firstDay + 1].map((add) =>
    addDays(sunday.toISOString().slice(0, 10), add)
  )

  await signInAs(3)
  for (const day of days) {
    await page.goto("/attendance/change")
    await page.getByLabel("What should change?").click()
    await page.getByRole("option", { name: "Work from home" }).click()
    await setDate(page.getByLabel("First day"), day)
    await page.getByLabel("Reason").fill("Sample repair")
    await page.getByRole("button", { name: "Send request" }).click()
    await expect(page).toHaveURL(/\/requests\/.+/)
  }
  const [one, other] = days.map((day) => {
    const date = new Date(day).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    })
    return `Champa Testwala, Work from home, ${date}`
  })

  await signInAs(5)
  await page.goto("/approvals")
  await expect(page.getByRole("checkbox")).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  for (const request of [one, other]) {
    await page.getByRole("button", { name: `Approve ${request}` }).click()
    await expect(
      page.getByRole("dialog", { name: "Approve this request?" })
    ).toContainText("Champa Testwala")
    await confirmApproval(page)
    await expect(page.getByRole("button", { name: request })).toHaveCount(0)
  }

  await signInAs(1)
  await page.goto("/approvals")
  await page.getByRole("button", { name: `Approve ${one}` }).click()
  await page.getByRole("button", { name: "Go back" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.getByRole("button", { name: `Approve ${one}` }).click()
  await confirmApproval(page)
  await expect(page.getByRole("button", { name: one })).toHaveCount(0)
  await page.getByRole("button", { name: `Refuse ${other}` }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Reason").fill("We need you here")
  await dialog.getByRole("button", { name: "Refuse" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole("button", { name: other })).toHaveCount(0)

  await signInAs(3)
  await page.goto("/requests")
  const rowOf = (words: string) => listRow(page, words.split(", ").at(-1)!)
  await expect(rowOf(one)).toContainText("Approved")
  await expect(rowOf(other)).toContainText("Refused")
  await expect(page.getByRole("main")).not.toContainText("Champa Testwala")
  await expectNoSidewaysScroll(page)
})

test("asking to correct a day, and the manager deciding", async ({
  page,
  baseURL,
}, testInfo) => {
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  // Each width takes another day, because both share the database.
  const today = officeToday()
  const date = addDays(today, testInfo.project.name === "phone" ? -3 : -5)

  // Today isn't over, so the end can stay empty.
  await signInAs(6)
  await page.goto(`/attendance/change?date=${today}`)
  const finished = page.getByLabel(/^Finished at/)
  await expect(page.getByText("Finished at (optional)")).toBeVisible()
  await expect(finished).not.toHaveAttribute("required")
  await setDate(page.getByLabel("Day", { exact: true }), date)
  await expect(finished).toHaveAttribute("required")
  await expectNoSidewaysScroll(page)

  await page.goto("/attendance")
  if (isPhoneSize()) await choosePlus(page, "Attendance correction")
  else await page.getByRole("link", { name: "Ask for a change" }).click()
  await setDate(page.getByLabel("Day", { exact: true }), date)
  await page.getByLabel("Started at").fill("09:00")
  await page.getByLabel("Finished at").fill("17:30")
  await page.getByLabel("Reason").fill("The device was off")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Send request" }).click()
  await expect(page).toHaveURL(/\/requests\/.+/)
  await expect(
    page.getByRole("dialog").getByText("9:00 am to 5:30 pm")
  ).toBeVisible()
  await expectNoSidewaysScroll(page)
  const request = page.url()

  const drawer = page.getByRole("dialog")
  await signInAs(5)
  await page.goto(request)
  await expect(drawer.getByText("This day now")).toBeVisible()
  await expectNoSidewaysScroll(page)
  await drawer.getByRole("button", { name: "Approve" }).click()
  await confirmApproval(page)
  await expect(
    drawer.getByText("Waiting for HR", { exact: true })
  ).toBeVisible()
  await signInAs(1)
  await page.goto(request)
  await drawer.getByRole("button", { name: "Approve" }).click()
  await confirmApproval(page)
  await expect(drawer.getByText("Approved", { exact: true })).toBeVisible()

  await page.goto("/employees/NG-0006/attendance")
  if (date.slice(0, 7) !== today.slice(0, 7)) {
    await page.getByRole("button", { name: "Previous month" }).click()
  }
  await listRow(page, /9:00 am to 5:30 pm.*Corrected/)
    .first()
    .click()
  await expect(page).toHaveURL(/\/requests\//)
})

test("asking for a day at a client's office", async ({
  page,
  baseURL,
}, testInfo) => {
  // Each width uses another person, because both share the database.
  const number = testInfo.project.name === "phone" ? 2 : 6
  await page
    .context()
    .addCookies([
      { name: "sample-person", value: `sample-${number}`, url: baseURL },
    ])
  await page.goto("/attendance/change")
  await page.getByLabel("What should change?").click()
  await page.getByRole("option", { name: "Office visit or field work" }).click()
  await expect(page.getByLabel("Started at")).toHaveCount(0)
  await setDate(page.getByLabel("First day"), addDays(officeToday(), 3))
  await setDate(page.getByLabel(/^Last day/), addDays(officeToday(), 5))
  await page.getByLabel("Reason").fill("Meeting at a client's office")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Send request" }).click()
  await expect(page).toHaveURL(/\/requests\/.+/)
  const drawer = page.getByRole("dialog", {
    name: "Office visit or field work",
  })
  await expect(drawer.getByText("Days", { exact: true })).toBeVisible()
  await expect(
    drawer.getByText("Waiting for manager", { exact: true })
  ).toBeVisible()
  await expectNoSidewaysScroll(page)

  // Closed, it can be taken back from the list too.
  await drawer.getByRole("button", { name: "Close" }).first().click()
  await expect(page).toHaveURL("/requests")
  const row = listRow(page, "Office visit or field work").filter({
    hasText: "Waiting",
  })
  await row.getByRole("button", { name: "Withdraw" }).click()
  await page.getByRole("button", { name: "Withdraw request" }).click()
  await expect(
    listRow(page, "Office visit or field work").first()
  ).toContainText("Withdrawn")
  await expect(page).toHaveURL("/requests")
  await expectNoSidewaysScroll(page)
})

test("asking for part of a day outside the office", async ({
  page,
  baseURL,
}, testInfo) => {
  // Each width uses another person, because both share the database.
  const number = testInfo.project.name === "phone" ? 2 : 6
  await page
    .context()
    .addCookies([
      { name: "sample-person", value: `sample-${number}`, url: baseURL },
    ])
  await page.goto("/requests?new=visit")
  await expect(page.getByLabel(/^Last day/)).toBeVisible()
  await page.getByLabel("How much of the day?").click()
  await page.getByRole("option", { name: "Part of the day" }).click()
  await expect(page.getByLabel(/^Last day/)).toHaveCount(0)
  await setDate(
    page.getByLabel("Day", { exact: true }),
    addDays(officeToday(), 8)
  )
  await page.getByLabel("From").fill("09:00")
  await page.getByLabel("To", { exact: true }).fill("11:00")
  await page.getByLabel("Reason").fill("Meeting at a client's office")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Send request" }).click()
  await expect(page).toHaveURL(/\/requests\/.+/)
  const drawer = page.getByRole("dialog", {
    name: "Office visit or field work",
  })
  await expect(drawer.getByText("9:00 am to 11:00 am")).toBeVisible()
  await expectNoSidewaysScroll(page)
  await drawer.getByRole("button", { name: "Withdraw" }).click()
  await page.getByRole("button", { name: "Withdraw request" }).click()
  await expect(drawer.getByText("Withdrawn", { exact: true })).toBeVisible()
})

test("HR enters leave and corrects a day for someone", async ({
  page,
}, testInfo) => {
  // Each width has its own person, because both share the database.
  const code = testInfo.project.name === "phone" ? "NG-0002" : "NG-0004"
  const today = officeToday()
  let date = addDays(today, 60)
  while ([5, 6].includes(new Date(date).getUTCDay())) date = addDays(date, 1)

  await page.goto(`/employees/${code}/leave`)
  await page.getByRole("link", { name: "Enter leave" }).click()
  await page.getByLabel("Leave type").click()
  await page.getByRole("option", { name: "Casual leave" }).click()
  await setDate(page.getByLabel("First day"), date)
  await setDate(page.getByLabel("Last day"), addDays(date, 3))
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Enter leave" }).click()
  await expect(
    page.getByRole("dialog").getByText("Approved", { exact: true })
  ).toBeVisible()
  const drawer = page.getByRole("dialog")
  await expect(drawer.getByText(/^Entered on/)).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Came back early" }).click()
  await setDate(page.getByLabel("Last day of leave"), date)
  await page.getByRole("button", { name: "Shorten leave" }).click()
  // A click on what is behind it is lost while it closes.
  await expect(
    page.getByRole("dialog", { name: "Shorten this leave" })
  ).toHaveCount(0)
  await expect(drawer.getByText("1 day", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Cancel this leave" }).click()
  await page
    .getByRole("dialog", { name: "Cancel this leave?" })
    .getByRole("button", { name: "Cancel leave" })
    .click()
  await expect(drawer.getByText("Cancelled", { exact: true })).toBeVisible()

  await page.goto(`/employees/${code}/attendance`)
  await page.getByRole("link", { name: "Correct a day" }).click()
  await setDate(page.getByLabel("Day", { exact: true }), addDays(today, -2))
  await page.getByLabel("Started at").fill("09:00")
  await page.getByLabel("Finished at").fill("17:30")
  await page.getByLabel("Reason").fill("The device was off")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save correction" }).click()
  await expect(page.getByText(/^Entered on/)).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test("the monthly attendance report", async ({ page }) => {
  await page.goto("/attendance/team")
  await openMore(page)
  await page.getByRole("link", { name: "Monthly report" }).click()
  await expect(
    page.getByRole("heading", { name: "Monthly attendance report" })
  ).toBeVisible()
  await page.getByRole("button", { name: "Previous month" }).click()
  await expect(listRow(page, "Farid Specimen")).toBeVisible()
  await expectNoSidewaysScroll(page)
  const download = page.waitForEvent("download")
  await openMore(page)
  await page.getByRole("button", { name: "Export" }).click()
  const [headers, first] = await readSheet(
    await readFile(await (await download).path())
  )
  expect(headers.slice(0, 3)).toEqual(["Employee ID", "Full name", "Present"])
  expect(first[0]).toBe("NG-0001")
})

test("changing the template for people who leave", async ({
  page,
  baseURL,
}, testInfo) => {
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  // Only admins make and change templates.
  await signInAs(6)
  const title = `Return the ${testInfo.project.name} key`
  await openSettings(page, "Project templates")
  await listRow(page, "Leaving").getByRole("link").click()
  await page.getByRole("link", { name: "Add task" }).click()
  const form = page.getByRole("dialog", { name: "New task" })
  await form.getByLabel("Task", { exact: true }).fill(title)
  await form.getByRole("combobox", { name: "Who does it" }).click()
  await page.getByRole("option", { name: "A certain person" }).click()
  await form.getByLabel("Person", { exact: true }).fill("Farid")
  await page.getByRole("option", { name: /Farid Specimen/ }).click()
  await form.getByRole("combobox", { name: "When" }).click()
  await page.getByRole("option", { name: "Before the last day" }).click()
  await form.getByLabel("Days before").fill("2")
  await expectNoSidewaysScroll(page)
  await form.getByRole("button", { name: "Add task" }).click()

  const task = listRow(page, title)
  await expect(task).toContainText("2 days before the last day")
  await expect(task).toContainText("Farid Specimen")
  await expectNoSidewaysScroll(page)

  await task.getByRole("link").click()
  await page.getByRole("button", { name: "Remove task" }).click()
  await answer(page, "Remove from template")
  await expect(task).toHaveCount(0)
})

test("a template of one's own, and a project from it", async ({
  page,
  baseURL,
}, testInfo) => {
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  // Only admins make and change templates.
  await signInAs(6)
  const name = `Picnic on the ${testInfo.project.name}`
  await page.goto("/settings/templates")
  await page.getByRole("link", { name: "New template" }).first().click()
  await page.getByLabel("Name", { exact: true }).fill(name)
  await page.getByRole("button", { name: "Add template" }).click()
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible()
  await page.getByRole("link", { name: "Add task" }).click()
  await page.getByLabel("Task", { exact: true }).fill("Book the bus")
  await page.getByRole("button", { name: "Add task" }).click()
  await expect(listRow(page, "Book the bus")).toContainText(
    "Whoever starts the project"
  )

  // Everyone else only uses them.
  await signInAs(2)
  await page.goto("/settings/templates")
  await expect(page.getByText("Not available to you")).toBeVisible()
  await page.goto("/projects")
  await page.getByRole("link", { name: "New project" }).first().click()
  const form = page.getByRole("dialog", { name: "New project" })
  await form.getByLabel("Name", { exact: true }).fill(`${name} 2027`)
  await expectNoSidewaysScroll(page)
  await form.getByRole("tab", { name: "From a template" }).click()
  await form.getByRole("button", { name: "Start project" }).click()
  await expect(page.locator("#template-problem")).toBeVisible()
  await expect(page.locator("#date-problem")).toBeVisible()
  await form.getByLabel("Template", { exact: true }).fill("Leaving")
  await expect(page.getByText("No results found.")).toBeVisible()
  await form.getByLabel("Template", { exact: true }).fill(name)
  await page.getByRole("option", { name }).click()
  await setDate(
    form.getByLabel("Ends", { exact: true }),
    addDays(officeToday(), 9)
  )
  await expect(form.getByText("starts with its 1 task.")).toBeVisible()
  await expectNoSidewaysScroll(page)
  await form.getByRole("button", { name: "Start project" }).click()
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/)
  await expect(
    page.getByRole("heading", { name: `${name} 2027`, level: 1 })
  ).toBeVisible()
  await expect(listRow(page, "Book the bus")).toBeVisible()

  await signInAs(6)
  await page.goto("/settings/templates")
  await listRow(page, name).getByRole("link").click()
  await openMore(page)
  await page.getByRole("button", { name: "Remove" }).click()
  await answer(page, "Remove template")
  await expect(page).toHaveURL("/settings/templates")
  await expect(listRow(page, name)).toHaveCount(0)
})

test("a project for someone who leaves", async ({
  page,
  baseURL,
}, testInfo) => {
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  // Each width takes another person, because both share the database.
  const [name, fullName] =
    testInfo.project.name === "phone"
      ? ["Champa", "Champa Testwala"]
      : ["Farid", "Farid Specimen"]
  const lastDay = addDays(officeToday(), 20)

  await page.goto("/projects/new")
  const form = page.getByRole("dialog", { name: "New project" })
  await form.getByRole("tab", { name: "From a template" }).click()
  await form.getByLabel("Template", { exact: true }).fill("Leaving")
  await page.getByRole("option", { name: "Leaving" }).click()
  await form.getByLabel("Employee", { exact: true }).fill(name)
  await page.getByRole("option", { name: fullName }).click()
  // A name to start with, which can be changed.
  await expect(form.getByLabel("Name", { exact: true })).toHaveValue(
    `Leaving: ${fullName}`
  )
  await setDate(form.getByLabel("Last day"), lastDay)
  await expectNoSidewaysScroll(page)
  await form.getByRole("button", { name: "Start project" }).click()
  await expect(
    page.getByRole("heading", { name: `Leaving: ${fullName}`, level: 1 })
  ).toBeVisible()
  await expect(page.getByText(/^0 of \d+ tasks done$/)).toBeVisible()
  await expectNoSidewaysScroll(page)
  const project = page.url()

  // Their manager sees only what is theirs to do.
  await signInAs(5)
  await page.goto("/tasks")
  const task = listRow(page, "Agree who takes over their work").filter({
    hasText: fullName,
  })
  await task.getByRole("link").first().click()
  const details = page.getByRole("main")
  await expect(details).toContainText(`Leaving: ${fullName}`)
  await expect(details.getByRole("link", { name: /^Leaving/ })).toHaveCount(0)
  await details.getByRole("button", { name: "Done", exact: true }).click()
  await answer(page, "Done")
  await page.goto("/projects")
  await expect(page.getByLabel("Loading")).toHaveCount(0)
  await expect(listRow(page, `Leaving: ${fullName}`)).toHaveCount(0)

  await signInAs(1)
  await page.goto(project)
  await expect(page.getByText(/^1 of \d+ tasks done$/)).toBeVisible()
  await openMore(page)
  await page.getByRole("link", { name: "Change date" }).click()
  await setDate(page.getByLabel("Last day"), addDays(lastDay, 1))
  await page.getByRole("button", { name: "Save date" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await openMore(page)
  await page.getByRole("link", { name: "Edit" }).click()
  await page.getByLabel("Name", { exact: true }).fill(`Goodbye ${name}`)
  await expect(page.getByLabel("Owner")).toHaveCount(0)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(
    page.getByRole("heading", { name: `Goodbye ${name}`, level: 1 })
  ).toBeVisible()
  await openMore(page)
  await page.getByRole("button", { name: "Close project" }).click()
  await answer(page, "Close project")
  await expect(page.getByText("Closed", { exact: true })).toBeVisible()
  await expect(page.getByText(/^1 of 1 task done$/)).toBeVisible()
})

test("IT looks after equipment and its types, and admins only look", async ({
  page,
  baseURL,
}) => {
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  await signInAs(2)
  await page.goto("/equipment")
  if (isPhoneSize())
    await page.getByRole("link", { name: "Create or request" }).click()
  await expect(
    page.getByRole("link", { name: "Add equipment" }).first()
  ).toBeVisible()
  await openSettings(page, "Company lists")
  await expect(
    page.getByRole("button", { name: "Add equipment type" })
  ).toBeVisible()
  await expect(listRow(page, "Laptop")).toBeVisible()
  await expect(page.getByRole("tab")).toHaveCount(0)
  await expect(page.getByRole("combobox", { name: "List" })).toHaveCount(0)
  await expectNoSidewaysScroll(page)

  await signInAs(6)
  await page.goto("/equipment")
  await expect(page.getByLabel("Search equipment")).toBeVisible()
  await expect(page.getByLabel("Loading")).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Add equipment" })).toHaveCount(0)
})

test("giving equipment to someone and taking it back", async ({
  page,
}, testInfo) => {
  const { name: width } = testInfo.project
  const name = `Sample laptop from the ${width}`
  await page.goto("/equipment")
  await page.getByRole("link", { name: "Add equipment" }).first().click()
  await page.getByLabel("Name", { exact: true }).fill(name)
  await page.getByLabel("Type", { exact: true }).fill("Lap")
  await page.getByRole("option", { name: "Laptop" }).click()
  await page.getByLabel("Sticker number").fill(`IT-${width}`)
  await page.getByRole("button", { name: "Add equipment" }).click()
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible()
  await expect(page.getByText("Available", { exact: true })).toBeVisible()

  await page.getByRole("link", { name: "Give to someone" }).first().click()
  await page.getByLabel("Person", { exact: true }).fill("Hasan")
  await page.getByRole("option", { name: /Hasan/ }).click()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Give", exact: true }).click()
  await expect(page.getByText("Given out", { exact: true })).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page.getByRole("link", { name: /Hasan/ }).click()
  await page.getByRole("tab", { name: "Job" }).click()
  await page.getByRole("link", { name: new RegExp(name) }).click()
  await page.getByRole("link", { name: "Take back" }).click()
  await page.getByLabel("Note").fill("In good order")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Take back" }).click()
  await expect(listRow(page, "In good order")).toBeVisible()

  await page.getByRole("link", { name: "Send to repair" }).click()
  await page.getByLabel("Problem").fill("The screen flickers")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Add repair" }).click()
  await expect(
    page.getByText("In repair", { exact: true }).first()
  ).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.getByRole("link", { name: "Finish repair" }).click()
  await setDate(page.getByLabel("Came back on"), officeToday())
  await page.getByLabel("Cost in taka").fill("125000")
  await page.getByRole("button", { name: "Save repair" }).click()
  await expect(listRow(page, "1,25,000 taka")).toBeVisible()
  await expectNoSidewaysScroll(page)

  await openMore(page)
  await page.getByRole("link", { name: "Edit" }).click()
  await page.getByLabel("Price in taka").fill("85000")
  await setDate(page.getByLabel("Warranty until"), addDays(officeToday(), 10))
  await page.getByRole("combobox", { name: "Condition" }).click()
  await page.getByRole("option", { name: "Not in use" }).click()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page.getByText("Not in use", { exact: true })).toBeVisible()
  await expect(page.getByText("85,000 taka", { exact: true })).toBeVisible()

  await page
    .getByRole("navigation", { name: "breadcrumb" })
    .getByRole("link", { name: "Equipment" })
    .first()
    .click()
  await page.getByLabel("Search equipment").fill(name)
  // What isn't in use any more is hidden at first.
  await expect(page.getByText("0 items", { exact: true })).toBeVisible()
  await filterBy(page, "Status", "Not in use")
  await expect(page.getByText("1 item", { exact: true })).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test("asking for equipment, and getting it from IT", async ({
  page,
  baseURL,
}, testInfo) => {
  const { name: width } = testInfo.project
  // Both report to person 5, and each screen size uses another one.
  const asker = width === "phone" ? 3 : 6
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  const subject = `A laptop for the ${width}`
  const tag = `OFFICE-${width}`
  const drawer = page.getByRole("dialog")
  const status = (label: string) =>
    expect(drawer.getByText(label, { exact: true })).toBeVisible()

  await signInAs(asker)
  await page.goto("/requests")
  if (isPhoneSize()) {
    await choosePlus(page, "New equipment")
  } else {
    await page.getByRole("link", { name: "New request" }).first().click()
    await drawer.getByRole("link", { name: /^New equipment/ }).click()
  }
  await expect(drawer.getByText("Goes to your manager, then IT")).toBeVisible()
  await page.getByLabel("In a few words").fill(subject)
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Send request" }).click()
  await expect(page).toHaveURL(/\/requests\/office\/.+/)
  await status("Waiting for manager")
  const [, id] = /office\/(.+)$/.exec(page.url())!

  await signInAs(5)
  await page.goto("/approvals")
  await listRow(page, subject)
    .getByRole("button", { name: /^Approve/ })
    .click()
  await confirmApproval(page)
  await expect(
    listRow(page, subject).getByText("New", { exact: true })
  ).toBeVisible()

  await signInAs(2)
  await page.goto("/equipment/new")
  await page.getByLabel("Name", { exact: true }).fill("Sample laptop")
  await page.getByLabel("Type", { exact: true }).fill("Lap")
  await page.getByRole("option", { name: "Laptop" }).click()
  await page.getByLabel("Sticker number").fill(tag)
  await page.getByRole("button", { name: "Add equipment" }).click()
  await expect(
    page.getByRole("heading", { name: "Sample laptop", level: 1 })
  ).toBeVisible()

  await page.goto("/office-requests")
  await expectNoSidewaysScroll(page)
  await listRow(page, subject)
    .getByRole("button", { name: /^In progress/ })
    .click()
  await answer(page, "In progress")
  await expect(
    listRow(page, subject).getByRole("button", { name: /^In progress/ })
  ).toHaveCount(0)
  await page.goto(`/office-requests/${id}`)
  await status("In progress")
  await drawer.getByLabel("Message", { exact: true }).fill("Is 14 inches fine?")
  await drawer.getByRole("button", { name: "Send" }).click()
  await expect(drawer.getByLabel("Message", { exact: true })).toHaveValue("")
  await expect(drawer.getByText("Is 14 inches fine?")).toBeVisible()
  await expectNoSidewaysScroll(page)

  await signInAs(asker)
  await page.goto("/")
  await page.getByRole("button", { name: /^Notifications, / }).click()
  await page
    .locator('[data-slot="popover-content"]')
    .getByRole("link", { name: subject })
    .first()
    .click()
  await drawer.getByLabel("Message", { exact: true }).fill("Yes, thank you")
  await drawer.getByRole("button", { name: "Send" }).click()
  await expect(drawer.getByText("Yes, thank you")).toBeVisible()

  await signInAs(2)
  await page.goto(`/office-requests/${id}/give`)
  await page.getByLabel("Equipment", { exact: true }).fill(tag)
  await page.getByRole("option", { name: new RegExp(tag) }).click()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Give", exact: true }).click()
  await expect(page).toHaveURL(`/office-requests/${id}`)
  await status("Done")

  await signInAs(asker)
  await page.goto(`/requests/office/${id}`)
  await expect(drawer.getByText(`Sample laptop, ${tag}`)).toBeVisible()
  await drawer.getByRole("button", { name: "Still not solved" }).click()
  const question = page.getByRole("dialog", { name: /^Open this/ })
  await question.getByLabel("What is still wrong").fill("It has no charger")
  await question.getByRole("button", { name: "Open again" }).click()
  await expect(question).toHaveCount(0)
  await status("New")

  await signInAs(2)
  await page.goto(`/office-requests/${id}`)
  await drawer.getByRole("button", { name: /^Done/ }).click()
  const finish = page.getByRole("dialog", { name: "Mark this as done?" })
  await finish.getByRole("button", { name: "Done" }).click()
  await expect(finish).toHaveCount(0)
  await status("Done")
})

test("writing a letter from a template", async ({ page }, testInfo) => {
  // Each width takes another person, because both share the database.
  const code = testInfo.project.name === "phone" ? "NG-0008" : "NG-0004"
  await page.goto(`/employees/${code}`)
  await page.getByRole("tab", { name: "Documents" }).click()
  await page.getByRole("link", { name: "Write: Letters" }).click()
  await page.getByLabel("Kind of letter").fill("Confirm")
  await page.getByRole("option", { name: "Confirmation letter" }).click()
  await page.getByRole("button", { name: "Continue" }).click()

  const text = page.getByLabel("Text", { exact: true })
  await expect(text).toHaveValue(/^Dear .+,$/m)
  await expect(
    page.getByText(/Before saving, replace \[Confirmed/)
  ).toBeVisible()
  const save = page.getByRole("button", { name: "Save letter" })
  await save.click()
  await expect(page.locator("[data-field=body]")).toContainText(
    "Before saving, replace"
  )
  await expectNoSidewaysScroll(page)
  await text.fill((await text.inputValue()).replaceAll(/\[[^\]]+\]/g, "Sample"))
  await save.click()
  await expect(page.getByText(/You have completed/).first()).toBeVisible()
  await expectNoSidewaysScroll(page)

  // On paper there is only the letter.
  await page.emulateMedia({ media: "print" })
  await expect(page.getByRole("banner")).toBeHidden()
  await expect(page.getByRole("button", { name: /Print/ })).toBeHidden()
  await expect(page.getByText(/You have completed/).last()).toBeVisible()
  await page.emulateMedia({ media: "screen" })

  await openMore(page)
  await page.getByRole("button", { name: "Remove" }).click()
  await page.getByRole("button", { name: "Keep it" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await openMore(page)
  await page.getByRole("button", { name: "Remove" }).click()
  await page.getByRole("button", { name: "Remove letter" }).click()
  await expect(page).toHaveURL(`/employees/${code}?tab=documents`)
  await expect(page.getByText("No letters yet")).toBeVisible()
})

test("signing in, with a first or forgotten password", async ({ page }) => {
  await page.goto("/sign-in")
  await expect(page.getByRole("img", { name: "Nazihar Group" })).toBeVisible()
  await page
    .getByRole("link", { name: "First time here, or forgot your password?" })
    .click()
  // Both pages have an email field, so wait until the first one is gone.
  await expect(page.getByLabel("Password")).toHaveCount(0)
  await page.getByLabel("Company email").fill("person2@example.com")
  await page.getByRole("button", { name: "Email me a code" }).click()
  await page.getByLabel("Code").fill("123456")
  await page.getByLabel("New password").fill("made-up password")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save and sign in" }).click()
  await expect(page).toHaveURL("/")

  await expectAccount(page, "Babul Example")
  await signOut(page)
  await expect(page).toHaveURL("/sign-in")

  await page.getByLabel("Company email").fill("person5@example.com")
  await page.getByLabel("Password").fill("made-up password")
  await page.getByRole("button", { name: "Sign in" }).click()
  await expectAccount(page, "Esha Demo")
})

test("an admin signs in on a new device with an emailed code", async ({
  page,
  context,
}, testInfo) => {
  // Only the latest code of a person works, so the two sizes can't share one.
  test.skip(testInfo.project.name !== "phone")
  await page.goto("/sign-in")
  const signIn = async () => {
    await page.getByLabel("Company email").fill("person6@example.com")
    await page.getByLabel("Password").fill("made-up password")
    await page.getByRole("button", { name: "Sign in" }).click()
  }
  await signIn()
  await expect(page.getByText("Check your email")).toBeVisible()
  // A phone can forget the page while someone reads the email.
  await page.reload()
  await signIn()
  await expect(page.getByText("Check your email")).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByLabel("Code").fill("111111")
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page.getByText(/code is wrong/)).toBeVisible()
  await page.getByLabel("Code").fill("123456")
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page).toHaveURL("/")

  // The browser writes down both refusals, which are meant to happen.
  problems = problems.filter((text) => !/status of 4(01|22)/.test(text))

  // Only once on this device.
  await context.clearCookies({ name: "__Host-session" })
  await page.goto("/sign-in")
  await signIn()
  await expect(page).toHaveURL("/")
})

test("an admin sees the free limits and backups", async ({ page, context }) => {
  await context.addCookies([
    { name: "sample-person", value: "sample-6", url: "http://localhost:4173" },
  ])
  await page.goto("/")
  await expect(page.getByText("The nightly backup is missing")).toBeVisible()
  await openSettings(page, "Limits and backups")
  await expect(page.getByText("Database running time")).toBeVisible()
  await expect(page.getByText("Data sent by file storage")).toBeVisible()
  await expect(
    page.getByRole("group", { name: "Space for files" })
  ).toBeVisible()
  await expect(page.getByText("Not read yet").first()).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test("an admin manages the record of someone in HR", async ({
  page,
  context,
}) => {
  await context.addCookies([
    { name: "sample-person", value: "sample-6", url: "http://localhost:4173" },
  ])
  await page.goto("/employees/NG-0001")
  await openMore(page)
  await expect(page.getByRole("link", { name: "Edit photo" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expectNoSidewaysScroll(page)
  for (const form of [
    "edit/work",
    "edit/job",
    "leave/correct",
    "letters/new",
  ]) {
    await page.goto(`/employees/NG-0001/${form}`)
    await expect(page.locator("main form, [role=dialog] form")).toBeVisible()
    await expectNoSidewaysScroll(page)
  }

  await page.goto("/employees/NG-0002")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByRole("link", { name: "Edit photo" })).toHaveCount(0)
})

test("HR adds a photo and removes it", async ({ page }, testInfo) => {
  // The two sizes run at the same moment, so each has its own person.
  const code = testInfo.project.name === "phone" ? "NG-0002" : "NG-0004"
  await page.goto(`/employees/${code}`)
  await openMore(page)
  await page.getByRole("link", { name: "Edit photo" }).click()

  const file = page.getByLabel("New photo")
  await file.setInputFiles({
    name: "notes.png",
    mimeType: "image/png",
    buffer: Buffer.from("not a picture"),
  })
  await expect(page.getByText("This picture can't be opened.")).toBeVisible()

  await file.setInputFiles({
    name: "picture.png",
    mimeType: "image/png",
    buffer: await page.screenshot(),
  })
  await expect(page.locator("form img")).toBeVisible()
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page).toHaveURL(new RegExp(`/employees/${code}$`))
  const photo = page.locator('main img[src^="/api/photos/"]').first()
  await expect(photo).toBeVisible()
  await expectNoSidewaysScroll(page)

  await openMore(page)
  await page.getByRole("link", { name: "Edit photo" }).click()
  await page.getByRole("button", { name: "Remove photo" }).click()
  await expect(page.locator("form img")).toHaveCount(0)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page).toHaveURL(new RegExp(`/employees/${code}$`))
  await openMore(page)
  await expect(page.getByRole("link", { name: "Edit photo" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(photo).toHaveCount(0)
})

test("asking for leave from the home page, also for an absent day", async ({
  page,
  baseURL,
}) => {
  // Nobody changes this person's photo, which is on every page, meanwhile.
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-3", url: baseURL }])
  await page.goto("/")
  const leave = page.getByRole("group", { name: "Your leave" })
  await expect(leave).toContainText("Casual leave")
  await expect(leave).toContainText("days left")
  await expectNoSidewaysScroll(page)
  if (isPhoneSize()) {
    await choosePlus(page, "Leave")
  } else {
    await page.getByRole("link", { name: "New request" }).click()
    await page.getByRole("link", { name: /^Leave/ }).click()
  }

  // Leave in the next year has the balance of that year.
  const year = Number(officeToday().slice(0, 4)) + 1
  await page.getByRole("combobox", { name: "Leave type" }).click()
  await page.getByRole("option", { name: "Casual leave" }).click()
  await setDate(page.getByLabel("First day"), `${year}-01-10`)
  await expect(page.getByText(`left in ${year}.`)).toBeVisible()

  const date = addDays(officeToday(), -4)
  await page.goto(`/attendance/change?date=${date}`)
  await expectNoSidewaysScroll(page)
  await page.getByRole("link", { name: "Request leave" }).click()
  await expectDate(page.getByLabel("First day"), date)
})

test("the menu keeps one's own things apart from others'", async ({
  page,
  baseURL,
}) => {
  const own = [
    "Home",
    "My attendance",
    "My leave",
    "My requests",
    "My tasks",
    "Projects",
    "Memos",
    "Employees",
  ]
  const team = ["Approvals", "Team attendance", "Team leave", "Team tasks"]
  const hr = [
    "Approvals",
    "Attendance",
    "Leave",
    "Team tasks",
    "Equipment",
    "Settings",
  ]
  for (const [person, links, heading] of [
    [3, own, null],
    [5, [...own, ...team], "My team"],
    [1, [...own, ...hr], "HR"],
    [2, [...own, "Office requests", "Equipment", "Settings"], "IT"],
    [6, [...own, "Approvals", "Equipment", "Settings"], "Admin"],
  ] as const) {
    await page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
    await page.goto("/requests")
    if (isPhoneSize()) {
      await openMenu(page)
      const menu = page.getByRole("dialog", { name: "Menu" })
      const groups = heading ? ["", heading] : [""]
      for (const label of groups) {
        const found = links.slice(...(label ? [own.length] : [0, own.length]))
        await expect(
          menu
            .getByRole("group", { name: label || "Pages", exact: true })
            .getByRole("link")
        ).toHaveText(found)
      }
      continue
    }
    const menu = page.locator('[data-sidebar="content"]').first()
    await expect(menu.getByRole("link")).toHaveText([...links])
    await expect(menu.locator('[data-sidebar="group-label"]')).toHaveText(
      heading ? [heading] : []
    )
    await expect(menu.locator("[data-active]")).toHaveText("My requests")
  }
})

test("a sick note is for HR, and the manager doesn't learn about it", async ({
  page,
  baseURL,
}, testInfo) => {
  const isPhone = testInfo.project.name === "phone"
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  const day = addDays(officeToday(), isPhone ? 150 : 170)
  const { types } = (await (
    await page.request.get("/api/leave-settings")
  ).json()) as { types: { id: string; grant: string }[] }
  await signInAs(3)
  const sent = await page.request.post("/api/leave-requests", {
    data: {
      typeId: types.find(({ grant }) => grant === "none")!.id,
      startsOn: day,
      endsOn: addDays(day, 3),
      halfDay: null,
      note: null,
    },
  })
  expect(sent.status()).toBe(201)
  const { id } = (await sent.json()) as { id: string }

  await page.goto(`/requests/${id}`)
  const files = page.getByRole("group", { name: "Files" })
  await files.getByRole("button", { name: "Add file" }).click()
  const form = page.getByRole("dialog", { name: "Add a file" })
  await form.getByLabel("File").setInputFiles({
    name: "sick-note.png",
    mimeType: "image/png",
    buffer: await page.screenshot(),
  })
  await expect(form.getByRole("img")).toBeVisible()
  await expectNoSidewaysScroll(page)
  await form.getByRole("button", { name: "Add file" }).click()
  await expect(form).toHaveCount(0)
  await expect(files.getByText("sick-note.jpg")).toBeVisible()
  await expectNoSidewaysScroll(page)

  await signInAs(5)
  const asked = page.waitForResponse(`**/api/files/leave/${id}`)
  await page.goto(`/approvals/${id}`)
  expect(await (await asked).json()).toBeNull()
  await expect(
    page.getByRole("button", { name: "Approve", exact: true })
  ).toBeVisible()
  await expect(files).toHaveCount(0)

  await signInAs(1)
  await page.goto(`/approvals/${id}`)
  await files.getByRole("button", { name: /sick-note/ }).click()
  const note = page.getByRole("dialog", { name: "sick-note.jpg" })
  await expect(note.getByRole("img", { name: "sick-note.jpg" })).toBeVisible()
  await expectNoSidewaysScroll(page)
  await note.getByRole("button", { name: "Remove" }).click()
  await answer(page, "Remove")
  await expect(files.getByText("No files yet")).toBeVisible()
})

test("HR writes a notice, and everyone sees it until they read it", async ({
  page,
  baseURL,
}, testInfo) => {
  const title = `Office hours during Eid on the ${testInfo.project.name}`
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  await page.goto("/")
  const card = page.getByRole("group", { name: "Notices" })
  await card.getByRole("link", { name: "New notice" }).click()
  await page.getByRole("button", { name: "Publish notice" }).click()
  await expect(page.locator("#title-problem")).toBeVisible()
  await expect(page.locator("#body-problem")).toBeVisible()
  await page.getByLabel("Title").fill(title)
  await page.getByLabel("Text", { exact: true }).fill("It closes at 3 pm.")
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Publish notice" }).click()
  await expect(listRow(page, title)).toContainText("On the home page")
  await expectNoSidewaysScroll(page)
  if (testInfo.project.name === "computer") {
    // The narrowest table still fits.
    await page.setViewportSize({ width: 768, height: 800 })
    const table = page.locator("[data-slot=table-container]")
    expect(
      await table.evaluate((box) => box.scrollWidth - box.clientWidth)
    ).toBe(0)
    await page.setViewportSize({ width: 1280, height: 800 })
  }

  // Someone else has it on the home page and under the bell, until it is read.
  await signInAs(3)
  await page.goto("/")
  // The newest one stands on top, and goes to the others once it is read.
  const newest = page
    .getByRole("main")
    .getByRole("link", { name: /New notice$/ })
  const unread = page
    .getByRole("main")
    .getByRole("link", { name: new RegExp(`${title} New`) })
  const row = card.getByRole("listitem").filter({ hasText: title })
  await expect(newest).toBeVisible()
  await expect(unread).toBeVisible()
  await expectNoSidewaysScroll(page)
  await expect(card.getByRole("link", { name: "New notice" })).toHaveCount(0)
  const bell = page.getByRole("button", { name: /^Notifications/ })
  await bell.click()
  await page
    .getByRole("dialog")
    .getByRole("link", { name: new RegExp(title) })
    .click()
  const drawer = page.getByRole("dialog", { name: title })
  await expect(drawer).toContainText("It closes at 3 pm.")
  await expect(drawer.getByRole("link", { name: "Edit" })).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  await drawer.getByRole("button", { name: "Close" }).last().click()
  await expect(drawer).toHaveCount(0)
  await expect(page).toHaveURL("/notices")
  // A phone has the way back in the place of the bell.
  if (isPhoneSize()) await page.getByRole("link", { name: /^Back to/ }).click()
  await bell.click()
  // It stays there, but isn't new anymore.
  const inTray = page
    .getByRole("dialog", { name: "Notifications" })
    .getByRole("listitem")
    .filter({ hasText: title })
  await expect(inTray).toBeVisible()
  await expect(inTray.getByText("New", { exact: true })).toHaveCount(0)
  await page.goto("/")
  await expect(row).toBeVisible()
  await expect(row).not.toContainText("New")

  // HR changes it, tells everyone again, and removes it.
  await signInAs(1)
  await page.goto("/notices")
  await listRow(page, title).getByRole("link").first().click()
  await drawer.getByRole("link", { name: "Edit" }).click()
  await page.getByLabel("Text", { exact: true }).fill("It closes at 4 pm.")
  await page.getByRole("checkbox", { name: "Show as new again" }).click()
  await expectNoSidewaysScroll(page)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(drawer).toContainText("It closes at 4 pm.")
  await signInAs(3)
  await page.goto("/")

  // Opened by its address, while the bell is still loading.
  await unread.click()
  await expect(drawer).toBeVisible()
  await signInAs(5)
  await page.route("**/api/news", async (route) => {
    const response = await route.fetch()
    await new Promise((resolve) => setTimeout(resolve, 1000))
    await route.fulfill({ response })
  })
  await page.reload()
  await expect(drawer).toContainText("It closes at 4 pm.")
  await drawer.getByRole("button", { name: "Close" }).last().click()
  await expect(drawer).toHaveCount(0)
  if (isPhoneSize()) await page.getByRole("link", { name: /^Back to/ }).click()
  await bell.click()
  await expect(inTray).toBeVisible()
  await expect(inTray.getByText("New", { exact: true })).toHaveCount(0)
  await page.waitForLoadState("networkidle")
  await page.unroute("**/api/news")

  await signInAs(1)
  await page.goto("/notices")
  await listRow(page, title).getByRole("link").first().click()
  await drawer.getByRole("button", { name: "Remove" }).click()
  await page.getByRole("button", { name: "Remove notice" }).click()
  await expect(drawer).toHaveCount(0)
  await expect(listRow(page, title)).toHaveCount(0)
})

test("the bell lists what others did until it is read, and a page keeps it", async ({
  page,
  baseURL,
}, { project }) => {
  const person = project.name === "phone" ? 2 : 4
  const titles = ["one", "two"].map(
    (number) => `Count the chairs, ${number}, on the ${project.name}`
  )
  for (const title of titles) {
    const given = await page.request.post("/api/tasks", {
      data: {
        title,
        details: null,
        person: `NG-000${person}`,
        team: null,
        dueOn: null,
        priority: "medium",
        needsCheck: false,
        isPrivate: false,
        repeats: null,
        steps: [],
        followers: [],
        projectId: null,
      },
    })
    expect(given.status()).toBe(201)
  }

  await page
    .context()
    .addCookies([
      { name: "sample-person", value: `sample-${person}`, url: baseURL },
    ])
  await page.goto("/employees")
  const bell = page.getByRole("button", { name: /^Notifications, \d+ new$/ })
  await bell.click()
  const tray = page.getByRole("dialog", { name: "Notifications" })
  const today = tray.getByRole("list", { name: "Today" })
  await expect(today).toContainText(titles[0])
  await expectNoSidewaysScroll(page)
  await today.getByRole("link", { name: new RegExp(titles[0]) }).click()
  await expect(tray).toHaveCount(0)
  await expect(
    page.getByRole("heading", { name: titles[0], level: 1 })
  ).toBeVisible()

  // Everything stands on the page, and the filters find it.
  if (isPhoneSize()) await page.getByRole("link", { name: /^Back to/ }).click()
  await page.getByRole("button", { name: /^Notifications/ }).click()
  await tray.getByRole("link", { name: "See all notifications" }).click()
  await expect(page).toHaveURL("/notifications")
  await expect(tray).toHaveCount(0)
  const isNew = (title: string) =>
    listRow(page, title).getByText("New", { exact: true })
  await expect(listRow(page, titles[0])).toBeVisible()
  await expect(isNew(titles[0])).toHaveCount(0)
  await expect(isNew(titles[1])).toHaveCount(1)
  await page.getByLabel("Search notifications").fill(titles[1])
  await expect(listRow(page, titles[0])).toHaveCount(0)
  await untilSaved(page, "/news/read", () =>
    page.getByRole("button", { name: "Mark all as read" }).click()
  )
  await expect(isNew(titles[1])).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Notifications", exact: true })
  ).toBeVisible()
  await page.reload()
  await expect(listRow(page, titles[1])).toBeVisible()
  await expect(isNew(titles[1])).toHaveCount(0)
  await expectNoSidewaysScroll(page)
})

test("people choose their own notifications, over any page", async ({
  page,
  baseURL,
}, { project }) => {
  await page.context().addCookies([
    {
      name: "sample-person",
      value: project.name === "phone" ? "sample-3" : "sample-4",
      url: baseURL,
    },
  ])
  await page.goto("/employees")
  const drawer = page.getByRole("dialog", { name: "Notification settings" })
  const followed = drawer.getByRole("checkbox", { name: "Tasks I only follow" })
  await page.getByRole("button", { name: /^Notifications/ }).click()
  await page.getByRole("link", { name: "Settings", exact: true }).last().click()
  await expect(followed).toBeChecked()
  await expect(
    drawer.getByRole("checkbox", { name: "Morning email" })
  ).toBeChecked()
  await expectNoSidewaysScroll(page)
  await followed.click()
  await drawer.getByRole("button", { name: "Save changes" }).click()
  await expect(drawer).toHaveCount(0)
  await expect(page).toHaveURL("/employees")

  // The page with all of them leads there too.
  await page.goto("/notifications")
  await openMore(page)
  await page
    .getByRole("main")
    .or(page.getByRole("dialog"))
    .getByRole("link", { name: "Settings", exact: true })
    .last()
    .click()
  await expect(followed).not.toBeChecked()

  // The settings for the whole company are for admins only.
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-3", url: baseURL }])
  await page.goto("/settings/notifications")
  await expect(page.getByText("Not available to you")).toBeVisible()
  problems = problems.filter((problem) => !problem.includes("403"))
})

test("admins choose what is emailed", async ({ page, baseURL }, {
  project,
}) => {
  const [kind, search] =
    project.name === "phone"
      ? ["project_joined", "Added to a project"]
      : ["task_named", "comment"]
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-6", url: baseURL }])
  await openSettings(page, "Notifications")
  const company = page.getByRole("group", { name: "Whole company" })
  await expect(company).toContainText("After 2 working days")
  await expect(company).toContainText(/\d+ of \d+ sent/)
  await expectNoSidewaysScroll(page)

  await page.goto(`/settings/notifications/${kind}?search=${search}`)
  const dialog = page.getByRole("dialog", { name: "Email for this news" })
  await dialog.getByRole("combobox", { name: "Email" }).click()
  await page.getByRole("option", { name: "No email" }).click()
  await expectNoSidewaysScroll(page)
  await dialog.getByRole("button", { name: "Save changes" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/search=/)
  await page.reload()
  await expect(listRow(page, "No email").first()).toBeVisible()

  await page.goto("/settings/notifications/company")
  const drawer = page.getByRole("dialog", { name: "Whole company" })
  await expectNoSidewaysScroll(page)
  await drawer.getByLabel("Working days until a reminder").fill("20")
  await drawer.getByRole("button", { name: "Save changes" }).click()
  await expect(drawer.getByText("Enter a number from 1 to 10.")).toBeVisible()
})

test("only those who answer requests can open the approvals", async ({
  page,
  baseURL,
}) => {
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-3", url: baseURL }])
  await page.goto("/approvals")
  await expect(page.getByText("Not available to you")).toBeVisible()
})

test("managers see their own team's leave", async ({ page, baseURL }) => {
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-5", url: baseURL }])
  await page.goto("/leave/team")
  await expect(page.getByRole("status")).toContainText("2 people")
  await expect(listRow(page, "Farid Specimen")).toBeVisible()
  await expect(page.getByRole("button", { name: /Export/ })).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  await openMore(page)
  await page.getByRole("link", { name: "Who is away" }).click()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Who is away"
  )
})

test("the tool can be added to a home screen", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" })
  await page.goto("/")
  const color = page.locator('meta[name="theme-color"]')
  await expect(color).toHaveAttribute("content", "#0a0a0a")
  await page.emulateMedia({ colorScheme: "light" })
  await expect(color).toHaveAttribute("content", "#ffffff")

  const found = await page.request.get("/manifest.webmanifest")
  expect(found.headers()["content-type"]).toContain("manifest")
  const { icons } = (await found.json()) as { icons: { src: string }[] }
  for (const { src } of icons) {
    const icon = await page.request.get(src)
    expect(icon.headers()["content-type"]).toBe("image/png")
  }
  // The browser itself finds nothing that is in the way.
  const browser = await page.context().newCDPSession(page)
  const { errors } = await browser.send("Page.getAppManifest")
  expect(errors).toEqual([])
})

test("the tool can be installed, and a phone offers it until someone closes that", async ({
  page,
}) => {
  // What Chrome does by itself after a while.
  const offer = (outcome = "accepted") =>
    page.evaluate((outcome) => {
      const event = new Event("beforeinstallprompt", { cancelable: true })
      const prompt = () => {
        document.body.dataset.asked = "yes"
        return Promise.resolve({ outcome })
      }
      window.dispatchEvent(Object.assign(event, { prompt }))
      return event.defaultPrevented
    }, outcome)
  const card = page.getByRole("group", { name: "Install the app" })
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeAttached()
  await expect(card).toHaveCount(0)
  const account = page.getByRole("button", { name: "Your account" })
  const option = page.getByRole("menuitem", { name: "Install the app" })
  if (!isPhoneSize()) {
    await account.click()
    await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible()
    await expect(option).toHaveCount(0)
    await page.keyboard.press("Escape")
  }
  expect(await offer()).toBe(true)
  if (!isPhoneSize()) {
    await expect(card).toHaveCount(0)
    await account.click()
    await option.click()
    await expect(page.locator("body")).toHaveAttribute("data-asked", "yes")
    await account.click()
    await expect(option).toHaveCount(0)
    return
  }
  await expect(card).toBeVisible()
  await expectNoSidewaysScroll(page)
  await card.getByRole("button", { name: "Install", exact: true }).click()
  await expect(page.locator("body")).toHaveAttribute("data-asked", "yes")
  await expect(card).toHaveCount(0)

  // A no to the browser's question counts only for this visit.
  await offer("dismissed")
  await card.getByRole("button", { name: "Install", exact: true }).click()
  await expect(card).toHaveCount(0)
  await offer()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole("heading", { level: 1 })).toBeAttached()

  await offer()
  await card.getByRole("button", { name: "Don't offer this again" }).click()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole("heading", { level: 1 })).toBeAttached()
  await offer()
  await openMenu(page)
  await expect(
    page.getByRole("button", { name: "Install the app" })
  ).toBeVisible()
  await expect(card).toHaveCount(0)
})

test("the sidebar shows how many wait, as the bar of a phone does", async ({
  page,
  baseURL,
}) => {
  await page
    .context()
    .addCookies([{ name: "sample-person", value: "sample-3", url: baseURL }])
  // Made up here, because other tests change what really waits.
  let waiting = 3
  await page.route("**/api/tasks/waiting", (route) =>
    route.fulfill({ json: Array.from({ length: waiting }, () => ({})) })
  )
  await page.clock.install()
  await page.goto("/employees")
  const link = page.getByRole("link", { name: /tasks, 3 waiting$/i })
  await expect(link).toBeVisible()
  if (isPhoneSize()) return
  const badge = page.locator('[data-sidebar="menu-badge"]')
  await expect(badge).toHaveText("3")
  // Another page asks again, once it is a minute old.
  waiting = 4
  await page.clock.fastForward("02:00")
  await page.getByRole("link", { name: "Projects" }).click()
  await expect(badge).toHaveText("4")
  await page.getByRole("button", { name: "Toggle Sidebar" }).click()
  await expect(badge).toBeHidden()
  await page.getByRole("link", { name: "My tasks" }).hover()
  await expect(
    page.locator('[data-slot="tooltip-content"]', { hasText: "4 waiting" })
  ).toBeVisible()
})

test("the minimized sidebar shows icons, also after reloading", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A phone opens it as a sheet")
  await page.goto("/requests")
  const menu = page.locator('[data-slot="sidebar-container"]').first()
  const link = menu.getByRole("link", { name: "Approvals" })
  const width = async () => (await menu.boundingBox())!.width
  expect(await width()).toBeGreaterThan(200)

  await page.getByRole("button", { name: "Toggle Sidebar" }).click()
  await expect.poll(width).toBeLessThan(80)
  await page.reload()
  await expect(link).toBeVisible()
  expect(await width()).toBeLessThan(80)

  await link.hover()
  await expect(
    page.locator('[data-slot="tooltip-content"]', { hasText: "Approvals" })
  ).toBeVisible()
  await link.click()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Approvals")
})

test("the approvals show the answered ones too, behind a filter", async ({
  page,
}) => {
  await page.goto("/approvals")
  await filterBy(page, "Status", /^Approved/)
  await expect(listRow(page, "Approved").first()).toBeVisible()
  await expect(page.getByRole("button", { name: /^Refuse / })).toHaveCount(0)
  await listRow(page, "Approved").first().click()
  await expect(page).toHaveURL(/\/approvals\/.+/)
  await expect(
    page.getByRole("dialog").getByText(/^(Approved|Entered) on/)
  ).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close" })
    .first()
    .click()
  await expect(page).toHaveURL("/approvals?status=approved")
})

test("every list is a table from the same width on, and fits", async ({
  page,
}) => {
  const lists = ["/employees", "/requests", "/approvals", "/leave/team"]
  for (const path of [...lists, "/projects", "/settings/leave"]) {
    await page.setViewportSize({ width: 768, height: 900 })
    await page.goto(path)
    const table = page.locator("[data-slot=table-container]").first()
    // An empty list has no table at any width.
    const empty = page.locator("[data-slot=empty]").first()
    await expect(table.or(empty).first()).toBeVisible()
    await expect(page.getByLabel("Loading")).toHaveCount(0)
    if (await empty.isVisible()) continue
    expect(
      await table.evaluate((box) => box.scrollWidth - box.clientWidth),
      path
    ).toBe(0)

    await page.setViewportSize({ width: 767, height: 900 })
    await expect(table).toBeHidden()
  }
})

test("a task goes to someone, back and forth, until it is checked", async ({
  page,
  baseURL,
}, testInfo) => {
  const title = `Order chairs on the ${testInfo.project.name}`
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])
  const main = page.getByRole("main")
  const facts = page.getByRole("group", { name: "About this task" })
  const heading = page.getByRole("heading", { name: title, level: 1 })

  // Giving it.
  await page.goto("/tasks")
  if (isPhoneSize()) await choosePlus(page, "New task")
  else await page.getByRole("link", { name: "New task" }).first().click()
  const form = page.getByRole("dialog", { name: "New task" })
  await form.getByRole("button", { name: "Add task" }).click()
  await expect(page.locator("#title-problem")).toBeVisible()
  await form.getByLabel("Task", { exact: true }).fill(title)
  await form
    .getByLabel("Details (optional)")
    .fill("See https://example.com/chairs.")
  await expect(
    form.getByRole("checkbox", { name: "Show this to my manager" })
  ).toBeVisible()
  await form.getByRole("combobox", { name: "Responsible" }).fill("Babul")
  await page.getByRole("option", { name: "Babul Example" }).click()
  await setDate(form.getByLabel("Due (optional)"), officeToday())
  await form.getByRole("combobox", { name: "Followers (optional)" }).fill("Fa")
  await page.getByRole("option", { name: "Farid Specimen" }).click()
  await form.getByLabel("Steps (optional)").fill("Ask for a price\nOrder them")
  await form.getByRole("checkbox", { name: "I want to check this" }).click()
  await expectNoSidewaysScroll(page)
  await form.getByRole("button", { name: "Give task" }).click()
  await expect(form).toHaveCount(0)
  await expect(page).toHaveURL(/list=given/)
  await expect(listRow(page, title)).toContainText("Babul Example")

  // The person who does it hears about it, and works on it.
  await signInAs(2)
  await page.goto("/")
  await page.getByRole("button", { name: /^Notifications, / }).click()
  await page.getByRole("link", { name: title }).last().click()
  await expect(facts).toContainText("To do")
  await expect(
    main.getByRole("link", { name: "https://example.com/chairs" })
  ).toBeVisible()
  await expectNoSidewaysScroll(page)
  // Steps change before the server has answered, and go back if that fails.
  const price = main.getByRole("checkbox", { name: "Ask for a price" })
  const newStep = main.getByLabel("New step")
  const adding = main.getByRole("button", { name: "Add step" })
  const steps = main.getByRole("group", { name: "Steps" })
  const removing = await holdSaving(page, "**/steps/*", "DELETE")
  await main.getByRole("button", { name: "Remove step: Order them" }).click()
  await expect(main.getByText("0 of 1 done")).toBeVisible()
  removing.lose()
  await expect(main.getByText("0 of 2 done")).toBeVisible()
  await expect(steps.getByRole("alert")).toBeVisible()
  await removing.reconnect()
  await newStep.fill("Put them in the room")
  const saving = await holdSaving(page, "**/steps")
  await adding.click()
  await expect(main.getByText("0 of 3 done")).toBeVisible()
  await expect(newStep).toHaveValue("")
  saving.lose()
  await expect(newStep).toHaveValue("Put them in the room")
  await expect(main.getByText("0 of 2 done")).toBeVisible()
  await saving.reconnect()
  await adding.click()
  await main.getByRole("checkbox", { name: "Put them in the room" }).click()
  await price.click()
  await expect(main.getByText("2 of 3 done")).toBeVisible()
  await expect(steps.getByRole("alert")).toHaveCount(0)
  const files = main.getByRole("group", { name: "Files" })
  await files.getByRole("button", { name: "Add file" }).click()
  const addingFile = page.getByRole("dialog", { name: "Add a file" })
  await addingFile.getByLabel("File").setInputFiles({
    name: "price.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(`Made-up price on the ${testInfo.project.name}`),
  })
  await addingFile.getByRole("button", { name: "Add file" }).click()
  await expect(addingFile).toHaveCount(0)
  await files.getByRole("button", { name: /price\.pdf/ }).click()
  const opened = page.getByRole("dialog", { name: "price.pdf" })
  await expect(opened.getByRole("link", { name: "Download" })).toBeVisible()
  await expectNoSidewaysScroll(page)
  await opened.getByRole("button", { name: "Close" }).click()
  await expect(opened).toHaveCount(0)
  await main.getByRole("button", { name: "In progress" }).click()
  await expect(facts).toContainText("In progress")
  await main.getByRole("button", { name: "Send to check" }).click()
  await answer(page, "Send to check")
  await expect(facts).toContainText("To check")

  // It comes back once, with a word for someone else.
  await signInAs(1)
  await page.goto("/tasks?list=given")
  await listRow(page, title).getByRole("link", { name: title }).click()
  await main.getByRole("button", { name: "Send back" }).click()
  const question = page.getByRole("dialog", { name: "Send this back?" })
  await question.getByRole("button", { name: "Send back" }).click()
  await expect(page.locator("#message-problem")).toBeVisible()
  await question.getByLabel("Message").fill("One is still missing")
  await question.getByRole("button", { name: "Send back" }).click()
  await expect(question).toHaveCount(0)
  await expect(main.getByText("One is still missing")).toBeVisible()
  const comment = main.getByLabel("Comment", { exact: true })
  await comment.pressSequentially("Please help, @cha")
  await expect(page.getByRole("option")).toHaveText([/Champa Testwala/])
  await expectNoSidewaysScroll(page)
  await comment.press("Enter")
  await expect(comment).toHaveValue("Please help, @Champa Testwala ")
  await comment.press("Enter")
  await expect(comment).toHaveValue("")
  await expect(main.getByText("Please help, @Champa Testwala")).toHaveCount(1)
  await expect(facts).toContainText("Champa Testwala")

  // The giver can also decide that it is done, and changes what it asks for.
  await openMore(page)
  await page.getByRole("link", { name: "Edit" }).click()
  const edit = page.getByRole("dialog", { name: "Edit task" })
  await edit.getByRole("combobox", { name: "Priority" }).click()
  await page.getByRole("option", { name: "High" }).click()
  await edit.getByRole("button", { name: "Save changes" }).click()
  await expect(edit).toHaveCount(0)
  await expect(facts).toContainText("High")
  await main.getByRole("button", { name: "Done" }).click()
  await answer(page, "Done")
  await expect(main.getByRole("button", { name: "Open again" })).toBeVisible()
  await page
    .getByRole("navigation", { name: "breadcrumb" })
    .getByRole("link", { name: "My tasks" })
    .click()
  await expect(heading).toHaveCount(0)
  await expect(page).toHaveURL(/list=given/)

  // Nobody else sees it.
  await signInAs(4)
  await page.goto("/tasks?list=following")
  await expect(page.getByText("Nothing to follow")).toBeVisible()
})

test("a manager sees the tasks of the team, and gives one", async ({
  page,
}, testInfo) => {
  const title = `Call the client on the ${testInfo.project.name}`
  await page.goto("/tasks/team/new?person=NG-0008")
  const form = page.getByRole("dialog", { name: "New task" })
  await form.getByLabel("Task", { exact: true }).fill(title)
  await form.getByRole("button", { name: "Give task" }).click()
  await expect(form).toHaveCount(0)
  await listRow(page, title).getByRole("link", { name: title }).click()
  await expect(
    page.getByRole("heading", { name: title, level: 1 })
  ).toBeVisible()
  await page.getByRole("link", { name: "Give to someone else" }).click()
  const assign = page.getByRole("dialog", { name: "Give to someone else" })
  await assign.getByRole("combobox", { name: "Responsible" }).fill("Esha")
  await page.getByRole("option", { name: "Esha Demo" }).click()
  await assign.getByRole("button", { name: "Give task" }).click()
  await expect(assign).toHaveCount(0)
  await expect(page.getByText(/^Gave it to Esha Demo/)).toBeVisible()
  await expectNoSidewaysScroll(page)
  await openMore(page)
  await page.getByRole("button", { name: "Cancel task" }).click()
  await answer(page, "Cancel task")
  await expect(page.getByRole("button", { name: "Open again" })).toBeVisible()
  await page.goto("/tasks/team?view=board")
  await expect(page.getByLabel("Loading")).toHaveCount(0)
  await openMore(page)
  await expect(page.getByRole("tab", { name: "Board" })).toBeVisible()
  if (isPhoneSize()) await page.keyboard.press("Escape")
  await expect(
    page.getByRole("dialog", { name: "More for this page" })
  ).toHaveCount(0)
  await expect(page.getByRole("link", { name: title })).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  await chooseView(page, "List")
  await expect(listRow(page, title)).toHaveCount(0)
})

test("an own task needs no questions", async ({ page }, testInfo) => {
  const title = `Read the rules on the ${testInfo.project.name}`
  await page.goto("/tasks/new")
  const form = page.getByRole("dialog", { name: "New task" })
  await form.getByLabel("Task", { exact: true }).fill(title)
  await form.getByRole("button", { name: "Add task" }).click()
  await expect(form).toHaveCount(0)
  await expectNoSidewaysScroll(page)

  // On the board, it moves without a question too.
  await chooseView(page, "Board")
  await page.getByRole("button", { name: `Move: ${title}` }).click()
  await untilSaved(page, "/status", () =>
    page.getByRole("menuitem", { name: "In progress" }).click()
  )
  if (testInfo.project.name === "phone") {
    await page.getByRole("tab", { name: "In progress" }).click()
    await expect(page.getByRole("link", { name: title })).toBeVisible()
  } else {
    await expect(
      page.getByRole("region", { name: "In progress" })
    ).toContainText(title)
  }
  await expectNoSidewaysScroll(page)
  await chooseView(page, "List")

  const row = listRow(page, title)
  const finishing = await holdSaving(page, "**/status")
  await row.getByRole("button", { name: "Done" }).click()
  await expect(row).toHaveCount(0)
  finishing.lose()
  await expect(row.getByRole("alert")).toBeVisible()
  await finishing.reconnect()
  await row.getByRole("button", { name: "Done" }).click()
  await expect(row).toHaveCount(0)
  await resetFilters(page)
  await expect(listRow(page, title)).toContainText("Done")
})

test("a task that repeats comes back, and the list goes to Excel", async ({
  page,
}, testInfo) => {
  const title = `Water the plants on the ${testInfo.project.name}`
  await page.goto("/tasks/new")
  const form = page.getByRole("dialog", { name: "New task" })
  await form.getByLabel("Task", { exact: true }).fill(title)
  await form.getByRole("combobox", { name: "Repeats" }).click()
  await page.getByRole("option", { name: "Every week" }).click()
  await form.getByRole("button", { name: "Add task" }).click()
  await expect(page.locator("#dueOn-problem")).toBeVisible()
  await setDate(form.getByLabel("Due", { exact: true }), officeToday())
  await expectNoSidewaysScroll(page)
  await form.getByRole("button", { name: "Add task" }).click()
  await expect(form).toHaveCount(0)

  const row = listRow(page, title)
  await expect(row).toContainText("Every week")
  await expectNoSidewaysScroll(page)
  await row.getByRole("button", { name: /^Done/ }).click()
  await expect(row).toContainText(formatDate(addDays(officeToday(), 7)))

  const download = page.waitForEvent("download")
  await openMore(page)
  await page.getByRole("button", { name: "Export" }).click()
  const [headers, ...rows] = await readSheet(
    await readFile(await (await download).path())
  )
  expect(headers.slice(0, 3)).toEqual(["Task", "Project", "Responsible"])
  expect(rows.map(([task]) => task)).toContain(title)
})

test("the filters of tasks are still there after a task", async ({
  page,
}, testInfo) => {
  await page.goto("/tasks/team/new?person=NG-0008")
  const title = "Sort the old invoices"
  const form = page.getByRole("dialog", { name: "New task" })
  await form.getByLabel("Task", { exact: true }).fill(title)
  await form.getByRole("button", { name: "Give task" }).click()
  await expect(form).toHaveCount(0)

  await page.goto("/tasks/team")
  const search = page.getByLabel("Search tasks")
  await search.pressSequentially("old invoices")
  await expect(search).toHaveValue("old invoices")
  await filterBy(page, "Person", /Hasan/)
  await listRow(page, title).getByRole("link").first().click()
  await expect(
    page.getByRole("heading", { name: title, level: 1 })
  ).toBeVisible()
  await page.goBack()
  await expect(search).toHaveValue("old invoices")
  if (isPhoneSize())
    await expect(
      page.getByRole("link", { name: "Filter, in use" })
    ).toBeVisible()
  else
    await expect(page.getByRole("button", { name: /^Person/ })).toContainText(
      "Hasan"
    )
  await expectNoSidewaysScroll(page)

  // The menu starts again without them.
  if (testInfo.project.name === "phone") return
  await page
    .getByRole("link", { name: "Team tasks", exact: true })
    .first()
    .click()
  await expect(search).toHaveValue("")
})

test("a project shows its tasks as a list, a board and a calendar", async ({
  page,
  baseURL,
}, testInfo) => {
  const isPhone = testInfo.project.name === "phone"
  const name = `Paint the office on the ${testInfo.project.name}`
  const signInAs = (person: number) =>
    page
      .context()
      .addCookies([
        { name: "sample-person", value: `sample-${person}`, url: baseURL },
      ])

  // Starting it.
  await page.goto("/projects")
  await page.getByRole("link", { name: "New project" }).first().click()
  const form = page.getByRole("dialog", { name: "New project" })
  await form.getByRole("button", { name: "Start project" }).click()
  await expect(page.locator("#name-problem")).toBeVisible()
  await form.getByLabel("Name", { exact: true }).fill(name)
  await form.getByRole("combobox", { name: "Members (optional)" }).fill("Babul")
  await page.getByRole("option", { name: "Babul Example" }).click()
  await form.getByRole("button", { name: "Start project" }).click()
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible()
  await expect(form).toHaveCount(0)

  // A task in it, which belongs to the project from the start.
  const give = async (title: string, doer?: string) => {
    await page.getByRole("link", { name: "New task" }).first().click()
    const task = page.getByRole("dialog", { name: "New task" })
    await task.getByLabel("Task", { exact: true }).fill(title)
    if (doer) {
      await task.getByRole("combobox", { name: "Responsible" }).fill(doer)
      await page.getByRole("option", { name: doer }).click()
    }
    await setDate(task.getByLabel("Due (optional)"), officeToday())
    await expect(
      task.getByRole("combobox", { name: "Project (optional)" })
    ).toHaveValue(name)
    await task.getByRole("button", { name: /^(Add|Give) task$/ }).click()
    await expect(task).toHaveCount(0)
    await expect(listRow(page, title)).toBeVisible()
  }
  await give("Choose a color")
  await give("Buy the paint", "Babul Example")
  await expectNoSidewaysScroll(page)

  // An own task moves at once, by dragging or from its menu.
  await chooseView(page, "Board")
  const column = (label: string) =>
    isPhone
      ? page.getByRole("tabpanel", { name: label })
      : page.getByRole("region", { name: label })
  const show = async (label: string) => {
    if (isPhone) await page.getByRole("tab", { name: label }).click()
  }
  await expect(column("To do")).toContainText("Choose a color")
  if (isPhone) {
    await page.getByRole("button", { name: "Move: Choose a color" }).click()
    await page.getByRole("menuitem", { name: "In progress" }).click()
  } else {
    await page
      .getByRole("link", { name: "Choose a color" })
      .dragTo(column("In progress"), { steps: 10 })
  }
  await show("In progress")
  await expect(column("In progress")).toContainText("Choose a color")
  await expect(page).toHaveURL(/view=board/)
  await expectNoSidewaysScroll(page)

  // Moving someone else's asks first, because they hear about it.
  await show("To do")
  await page.getByRole("button", { name: "Move: Buy the paint" }).click()
  await page.getByRole("menuitem", { name: "Done" }).click()
  await answer(page, "Done")
  await show("Done")
  await expect(column("Done")).toContainText("Buy the paint")

  // The calendar, and a task from it and back.
  await chooseView(page, "Calendar")
  await expectNoSidewaysScroll(page)
  await page.getByRole("link", { name: "Choose a color" }).click()
  await expect(
    page.getByRole("heading", { name: "Choose a color", level: 1 })
  ).toBeVisible()
  await page
    .getByRole("navigation", { name: "breadcrumb" })
    .getByRole("link", { name })
    .click()
  await expect(page).toHaveURL(/projects.*view=calendar/)

  // A member can add tasks, but only the owner changes the project.
  await signInAs(2)
  await page.reload()
  await expect(page.getByRole("link", { name: "New task" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0)
  await signInAs(4)
  await page.goto("/projects")
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible()
  await expect(page.getByText(name)).toHaveCount(0)

  // Closing it.
  await signInAs(1)
  await page.goto("/projects")
  await listRow(page, name).getByRole("link").click()
  await openMore(page)
  await page.getByRole("button", { name: "Close project" }).click()
  await answer(page, "Close project")
  await expect(page.getByRole("button", { name: "Open again" })).toBeVisible()
  await expect(page.getByRole("link", { name: "New task" })).toHaveCount(0)
})

test("every list keeps its filters in the address", async ({ page }) => {
  const params = () => new URL(page.url()).searchParams
  await page.goto("/")
  await page.goto("/employees")
  const search = page.getByLabel("Search employees")
  await search.fill("sample")
  await search.fill("hasan")
  await expect.poll(() => params().getAll("search")).toEqual(["hasan"])

  // A record and back.
  await listRow(page, "Hasan").getByRole("link").first().click()
  await expect(search).toHaveCount(0)
  await page.goBack()
  await expect(search).toHaveValue("hasan")

  // Each choice takes the place of the earlier ones.
  await resetFilters(page)
  await expect(search).toHaveValue("")
  await expect.poll(() => params().getAll("search")).toEqual([])
  await expect.poll(() => params().getAll("status")).toEqual(["all"])
  await filterBy(page, "Status", /Confirmed/)
  await expect.poll(() => params().getAll("status")).toEqual(["confirmed"])
  await page.reload()
  if (isPhoneSize()) {
    await expect(
      page.getByRole("link", { name: "Filter, in use" })
    ).toBeVisible()
  } else {
    await expect(page.getByRole("button", { name: /^Status/ })).toContainText(
      "Confirmed"
    )
  }
  await expectNoSidewaysScroll(page)

  // None of it is in the way of going back.
  await page.goBack()
  await expect(page).toHaveURL(/:4173\/$/)
})

test("the day and filters of attendance stay", async ({ page }) => {
  const yesterday = addDays(officeToday(), -1)
  const address = new RegExp(`date=${yesterday}.*search=hasan`)
  await page.goto(`/attendance/team?date=${yesterday}`)
  await page.getByLabel("Search employees").fill("hasan")
  await expect(page).toHaveURL(address)
  await listRow(page, "Hasan").getByRole("link").first().click()
  await page.goBack()
  await expect(page).toHaveURL(address)
  await expect(page.getByLabel("Search employees")).toHaveValue("hasan")
  await expectNoSidewaysScroll(page)

  await page.goto(`/attendance/team/report?month=${yesterday.slice(0, 7)}`)
  await page.getByLabel("Search employees").fill("hasan")
  await expect(listRow(page, "Hasan")).toBeVisible()
  await expect(page.getByText("1 person")).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test("a date is chosen from a calendar on a computer", async ({ page }) => {
  test.skip(isPhoneSize(), "Phones keep their own way to choose a date")
  const today = officeToday()
  await page.goto("/equipment/new")
  const bought = page.getByLabel("Bought on")
  const calendar = page.locator("[data-slot=calendar]")
  await expect(bought).toHaveText("Pick a date")

  await setDate(bought, today)
  // The keyboard goes back to the field, and the date can be taken away.
  await expect(bought).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(calendar).toBeVisible()
  await page.getByRole("button", { name: "Clear", exact: true }).click()
  await expect(bought).toHaveText("Pick a date")
  await bought.click()
  await page.keyboard.press("Escape")
  await expect(calendar).toHaveCount(0)
  await expect(page).toHaveURL(/\/equipment\/new$/)

  // A day that doesn't exist, from a broken link, counts as empty.
  for (const day of ["2026-13-01", "2026-02-31"]) {
    await page.goto(`/projects/new?date=${day}`)
    await expect(
      page.getByRole("combobox", { name: /^(Starts|Ends)/ })
    ).toHaveText("Pick a date")
  }

  // A date that is needed says so, until there is one. Days that the field
  // doesn't allow can't be chosen.
  await page.goto("/leave/new")
  const first = page.getByLabel("First day")
  const last = page.getByLabel("Last day", { exact: true })
  await page.getByRole("button", { name: "Send request" }).click()
  await expect(page.locator("#startsOn-problem")).toHaveText("Choose a date.")
  // Not the first of a month: the calendar shows one month, and the day before
  // has to be in it.
  const tomorrow = addDays(today, 1)
  const start = tomorrow.endsWith("-01") ? addDays(today, 2) : tomorrow
  await setDate(first, start)
  await expect(page.locator("#startsOn-problem")).toHaveCount(0)
  await last.click()
  await expect(
    calendar.locator(`td[data-day="${addDays(start, -1)}"] button`)
  ).toBeDisabled()
})
