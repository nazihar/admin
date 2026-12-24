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

for (const path of ["/", "/employees/new", "/sign-in"]) {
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
  await page.getByLabel("Department").click()
  await page.getByRole("option", { name: "Accounts" }).click()
  await expect(page.getByRole("status")).toHaveText("2 people")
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
