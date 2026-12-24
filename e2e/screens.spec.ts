import { expect, test, type Page } from "@playwright/test"

let problems: string[]

test.beforeEach(({ page }) => {
  problems = []
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text())
  })
  page.on("pageerror", (error) => problems.push(error.message))
})

test.afterEach(() => {
  expect(problems).toEqual([])
})

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

for (const path of ["/", "/employees/new", "/employees/NZ-0008", "/sign-in"]) {
  test(`${path} fits the screen`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole("button").first()).toBeVisible()
    await expectNoSidewaysScroll(page)
  })
}

test("finding an employee", async ({ page }) => {
  await page.goto("/")
  await page.getByLabel("Search employees").fill("champa")

  await expect(page.getByRole("status")).toHaveText("1 person")
  await expect(
    page.getByText("Champa Testwala").filter({ visible: true })
  ).toHaveCount(1)

  await page.getByLabel("Search employees").fill("")
  await page.getByRole("button", { name: "Department" }).click()
  await page.getByRole("option", { name: "Accounts" }).click()
  await page.getByRole("option", { name: "Sales" }).click()
  await expect(page.getByRole("status")).toHaveText("4 people")

  const filter = page.getByRole("button", { name: "Department" })
  await expect(filter).toContainText("AccountsSales")
  await page.getByRole("option", { name: "IT" }).click()
  await expect(filter).toContainText("3 selected")
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Reset" }).click()
  await expect(page.getByRole("status")).toHaveText("8 people")
})

test("opening a person from anywhere on their row", async ({
  page,
}, testInfo) => {
  await page.goto("/")
  const row =
    testInfo.project.name === "phone"
      ? page.getByRole("listitem").filter({ hasText: "NZ-0003" })
      : page.getByRole("row").filter({ hasText: "NZ-0003" })
  const box = (await row.boundingBox())!
  await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2)

  await expect(page).toHaveURL("/employees/NZ-0003")
  await page.getByRole("button", { name: "Approve" }).click()
  await expect(page.getByText("Approved")).toBeVisible()
})

test("choosing an employee number", async ({ page }) => {
  await page.goto("/employees/new")
  const number = page.getByLabel("Employee ID")

  await expect(number).toHaveValue("0009")
  await number.fill("3")
  await expect(page.getByText("NZ-0003 is already used.")).toBeVisible()
  await number.fill("250")
  await expect(page.getByText("is already used")).toHaveCount(0)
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
  await page.getByRole("button", { name: "Theme" }).click()
  await page.getByRole("menuitemradio", { name: "Dark" }).click()
  await expect(page.locator("html")).toHaveClass(/dark/)
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Notifications" }).click()
  await expect(page.getByText("Nothing new.")).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Your account" }).click()
  await page.getByRole("menuitem", { name: "Sign out" }).click()
  await expect(page).toHaveURL("/sign-in")
})

test("moving around with the menu", async ({ page }, testInfo) => {
  await page.goto("/")
  if (testInfo.project.name === "phone") {
    await page.getByRole("button", { name: "Toggle Sidebar" }).click()
  }
  await page.getByRole("link", { name: "New employee" }).click()

  await expect(
    page.getByRole("heading", { name: "New employee" })
  ).toBeVisible()
  await expect(page.getByLabel("Full name")).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(0)
})
