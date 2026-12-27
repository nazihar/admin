import { join } from "node:path"

import { expect, test } from "@playwright/test"

const madeUpMemo = join(import.meta.dirname, "made-up-memo.docx")

let problems: string[]
test.beforeEach(({ page }) => {
  problems = []
  page.on("console", (message) => {
    // LibreOffice writes its own notes as errors.
    const isConverter = message.location().url.includes("/converter/")
    if (message.type() === "error" && !isConverter) {
      problems.push(message.text())
    }
  })
  page.on("pageerror", (error) => problems.push(error.message))
})
test.afterEach(() => {
  expect(problems).toEqual([])
})

test("turns a Word file into a PDF in the browser", async ({ page }, {
  project,
}) => {
  test.skip(project.name === "phone", "It needs the memory of a computer")
  test.setTimeout(90_000)
  await page.goto("/memos/try")
  await page.getByLabel("Word file").setInputFiles(madeUpMemo)
  const firstPage = page.getByRole("group", { name: /^Page 1 of/ })
  await expect(firstPage).toBeVisible({ timeout: 80_000 })
  await expect(firstPage).toContainText("Memo", { ignoreCase: true })
})
