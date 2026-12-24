import { expect, test } from "@playwright/test"

test("the site opens and fits the screen", async ({ page }) => {
  const problems: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text())
  })

  await page.goto("/")

  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible()
  await expect(page.getByText("Server is running")).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  )
  expect(overflow).toBeLessThanOrEqual(0)
  expect(problems).toEqual([])
})
