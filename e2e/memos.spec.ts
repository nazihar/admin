import { join } from "node:path"

import { expect, test, type Page } from "@playwright/test"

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

/** A made-up signature on gray paper, as someone would photograph it. */
const signaturePhoto = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = 900
    canvas.height = 600
    const context = canvas.getContext("2d")!
    const paper = context.createLinearGradient(0, 0, 900, 0)
    paper.addColorStop(0, "#f2f0ea")
    paper.addColorStop(1, "#a8a69f")
    context.fillStyle = paper
    context.fillRect(0, 0, 900, 600)
    context.strokeStyle = "#1b2a6b"
    context.lineWidth = 7
    context.beginPath()
    context.moveTo(300, 330)
    context.bezierCurveTo(360, 180, 400, 420, 470, 280)
    context.bezierCurveTo(500, 220, 540, 400, 620, 270)
    context.stroke()
    return canvas.toDataURL("image/png").split(",")[1]
  })

test("saves a drawn signature, then one from a photo", async ({
  page,
  context,
  baseURL,
}, { project }) => {
  // Someone else on each device, because both tests run at the same time.
  const person = project.name === "phone" ? 5 : 6
  await context.addCookies([
    { name: "sample-person", value: `sample-${person}`, url: baseURL },
  ])
  await page.goto("/employees")
  await page.getByRole("button", { name: "Your account" }).click()
  await page.getByRole("menuitem", { name: "My signature" }).click()
  const drawer = page.getByRole("dialog", { name: "My signature" })
  await drawer.getByRole("button", { name: "Save signature" }).click()
  await expect(drawer.getByText("Add your signature first.")).toBeVisible()

  const pad = drawer.getByLabel("Sign here")
  await pad.scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await pad.boundingBox())!
  await page.mouse.move(x + width * 0.3, y + height * 0.6)
  await page.mouse.down()
  for (const [across, down] of [
    [0.4, 0.3],
    [0.5, 0.7],
    [0.6, 0.35],
    [0.7, 0.6],
  ]) {
    await page.mouse.move(x + width * across, y + height * down, { steps: 5 })
  }
  await page.mouse.up()
  await drawer.getByRole("button", { name: "Save signature" }).click()
  await expect(drawer).toBeHidden()
  await expect(page).toHaveURL("/employees")

  await page.goto("/employees?signature")
  const saved = drawer.getByAltText("Your signature now")
  await expect(saved).toBeVisible()
  // The empty space around it is gone.
  const drawn = await saved.evaluate((image: HTMLImageElement) => [
    image.naturalWidth,
    image.naturalHeight,
  ])
  expect(drawn[0]).toBeLessThan(550)
  expect(drawn[1]).toBeLessThan(300)

  await drawer.getByRole("tab", { name: "Use a photo" }).click()
  await drawer.getByLabel("Photo of your signature").setInputFiles({
    name: "signature.png",
    mimeType: "image/png",
    buffer: Buffer.from(await signaturePhoto(page), "base64"),
  })
  const frame = drawer.getByLabel("Frame around your signature")
  await expect(frame).toBeVisible()
  await frame.focus()
  const before = (await frame.boundingBox())!
  await page.keyboard.press("Shift+ArrowRight")
  await expect
    .poll(async () => (await frame.boundingBox())!.width)
    .toBeGreaterThan(before.width)
  await drawer.getByRole("button", { name: "Save signature" }).click()
  await expect(drawer).toBeHidden()

  await page.goto("/employees?signature")
  await drawer.getByRole("button", { name: "Remove" }).click()
  await page
    .getByRole("dialog", { name: "Remove your signature?" })
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(saved).toBeHidden()
})
