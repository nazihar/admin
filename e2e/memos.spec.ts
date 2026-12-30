import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { PDFDocument } from "@cantoo/pdf-lib"
import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test"
import { holdSaving, untilSaved } from "./lost-connection"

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

/** Everyone has their own window, and signs in as themselves. */
async function openAs(browser: Browser, baseURL: string, person: number) {
  const { name, use } = test.info().project
  const context = await browser.newContext({
    baseURL,
    viewport: use.viewport,
    isMobile: name === "phone",
    hasTouch: name === "phone",
  })
  await context.addCookies([
    { name: "sample-person", value: `sample-${person}`, url: baseURL },
  ])
  return context.newPage()
}

/** Stands in for a PDF that someone saved from Word. */
async function makePdf(browser: Browser, words: string) {
  const page = await browser.newPage()
  await page.setContent(
    `<h1>Memo</h1><p>${words}</p><p style="break-before: page">Page two</p>`
  )
  const buffer = await page.pdf({ format: "A4" })
  await page.close()
  return { name: "Memo.pdf", mimeType: "application/pdf", buffer }
}

test("turns a Word file into a PDF in the browser", async ({ page }, {
  project,
}) => {
  test.skip(project.name === "phone", "It needs the memory of a computer")
  test.setTimeout(90_000)
  const pieces = "**/converter/**/*.bin"
  let start = () => {}
  const isSeen = new Promise<void>((resolve) => (start = resolve))
  await page.route(pieces, async (route) => {
    await isSeen
    await route.continue()
  })
  await page.goto("/memos/new")
  // It comes in advance, while people fill in the rest.
  await expect(page.getByText("Getting the converter.")).toBeVisible()
  start()
  await page.getByLabel("Subject").fill("Made-up memo")
  await expect(page.getByText("Getting the converter.")).toBeHidden({
    timeout: 40_000,
  })
  // From here on it has to be on this computer, also after another visit.
  await page.unroute(pieces)
  await page.route(pieces, (route) => route.abort())
  // Not a reload, which opens the draft if it was saved by now.
  await page.goto("/memos/new")
  const dropped = await page.evaluateHandle(
    (bytes) => {
      const content = Uint8Array.from(atob(bytes), (one) => one.charCodeAt(0))
      const transfer = new DataTransfer()
      transfer.items.add(new File([content], "made-up-memo.docx"))
      return transfer
    },
    await readFile(madeUpMemo, "base64")
  )
  const dropArea = page.locator("[data-slot=empty]")
  await expect(dropArea).toBeVisible()
  const before = await dropArea.boundingBox()
  await page
    .getByText("Drop your Word file here")
    .dispatchEvent("drop", { dataTransfer: dropped })
  // The name stays right, also if someone changes it in the meantime.
  // While the file loads, everything has the size and place it had.
  const pages = page.getByRole("group", { name: "Pages" })
  const { height, ...place } = (await pages.boundingBox())!
  expect(place).toEqual({ x: before!.x, y: before!.y, width: before!.width })
  expect(height).toBeGreaterThanOrEqual(before!.height)
  await expect(page.getByLabel("Subject")).toHaveValue("made-up-memo")
  await page.getByLabel("Subject").fill("Another name")
  await expect(page.getByRole("group", { name: "Page 1 of 1" })).toBeVisible({
    timeout: 80_000,
  })
  await expect(page.getByLabel("Subject")).toHaveValue("Another name")
})

test("gets the converter soon after sign-in for people who write memos", async ({
  page,
}, { project }) => {
  let asked = 0
  await page.route("**/converter/**/*.bin", (route) => {
    asked++
    return route.abort()
  })
  let writesMemos = false
  await page.route("**/api/me", async (route) => {
    const response = await route.fetch()
    const me = (await response.json()) as object
    await route.fulfill({ response, json: { ...me, writesMemos } })
  })
  await page.clock.install()
  const waitOnHome = async () => {
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await page.clock.runFor(11_000)
  }

  await waitOnHome()
  writesMemos = true
  await waitOnHome()
  // Not on phones, and not for people who never wrote one.
  const pieces = project.name === "phone" ? 0 : 5
  await expect.poll(() => asked).toBe(pieces)
})

async function addSignature(page: Page, dialog: Locator) {
  await dialog.getByRole("tab", { name: "Use a photo" }).click()
  await dialog.getByLabel("Photo of your signature").setInputFiles({
    name: "signature.png",
    mimeType: "image/png",
    buffer: Buffer.from(await signaturePhoto(page), "base64"),
  })
  await expect(dialog.getByLabel("Frame around your signature")).toBeVisible()
}

async function sign(page: Page, title: string, button: string) {
  const dialog = page.getByRole("dialog", { name: title })
  await expect(dialog.getByLabel("Your password")).toBeVisible()
  if ((await dialog.getByAltText("Your signature").count()) === 0) {
    await addSignature(page, dialog)
  }
  await dialog.getByLabel("Your password").fill("made-up password")
  await dialog.getByRole("button", { name: button, exact: true }).click()
  await expect(dialog).toBeHidden()
}

/** Attachments open in the place of the memo, and only for reading. */
async function readAttachments(page: Page, isPhone: boolean) {
  const memo = page.getByRole("tab", { name: "Memo", exact: true })
  const first = page.getByRole("group", { name: "Page 1 of 2" })
  const marking = page.getByRole("button", { name: "Draw", exact: true })
  await expect(marking).toBeVisible()
  // On a phone the tabs are only at the top of the page.
  const left = isPhone ? 0 : 500
  await page.evaluate((top) => window.scrollTo(0, top), left)
  await page.getByRole("tab", { name: "Offer.pdf" }).click()
  await expect(first).toContainText("Printers for 40,000 taka.")
  await expect(first).toBeInViewport()
  await expect(marking).toBeHidden()
  await page.getByRole("tab", { name: "Prices.xlsx" }).click()
  const waiting = page.waitForEvent("download")
  await page.getByRole("button", { name: /^Download/ }).click()
  expect((await waiting).suggestedFilename()).toBe("Prices.xlsx")
  await memo.click()
  await expect(first).toContainText("We need two printers.")
  await expect(marking).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(left)
}

/**
 * Clicks these words right after the next mark is saved, before the page shows
 * the ID that it got.
 */
const clickOnceSaved = (words: Locator) =>
  words.evaluate((line) => {
    const { fetch } = window
    window.fetch = async (input, init) => {
      const answer = await fetch(input, init)
      if (init?.method !== "POST" || !String(input).endsWith("/marks")) {
        return answer
      }
      window.fetch = fetch
      const { left, top, width } = line.getBoundingClientRect()
      const read = answer.json.bind(answer)
      answer.json = async () => {
        const content = await read()
        void (async () => {
          // What waits for the answer goes first, but nothing is drawn yet.
          for (let step = 0; step < 100; step++) await null
          line.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              clientX: left + width * 0.6,
              clientY: top + 3,
            })
          )
        })()
        return content
      }
      return answer
    }
  })

/** An approver marks the memo, and its writer answers. */
async function review(approver: Page, writer: Page, isPhone: boolean) {
  const tools = approver.getByRole("group", { name: "Mark the page" })
  const form = approver.getByRole("form", { name: "New comment" })

  await tools.getByRole("button", { name: "Comment" }).click()
  await approver
    .getByRole("button", { name: "Comment on page 1" })
    .click({ position: { x: 120, y: 140 } })
  await form.getByRole("button", { name: "Comment" }).click()
  await expect(form.getByText("Fill this in.")).toBeVisible()
  await form.getByLabel("Your comment").fill("Which room is it for?")
  if (isPhone) {
    // Its Enter key starts a new line, so the button sends.
    await form.getByLabel("Your comment").press("Enter")
    await expect(form.getByLabel("Your comment")).toHaveValue(/\n$/)
  }
  await untilSaved(approver, "/marks", () =>
    isPhone
      ? form.getByRole("button", { name: "Comment" }).click()
      : form.getByLabel("Your comment").press("Enter")
  )
  await expect(form).toBeHidden()

  await tools.getByRole("button", { name: "Draw" }).click()
  const paper = approver.getByLabel("Draw on page 1")
  await paper.scrollIntoViewIfNeeded()
  const { x, y } = (await paper.boundingBox())!
  await approver.mouse.move(x + 60, y + 200)
  await approver.mouse.down()
  await approver.mouse.move(x + 160, y + 220, { steps: 5 })
  await approver.mouse.up()
  await form.getByRole("checkbox", { name: "Only for me" }).click()
  await untilSaved(approver, "/marks", () =>
    form.getByRole("button", { name: "Save drawing" }).click()
  )
  await expect(form).toBeHidden()
  await expect(
    approver.getByRole("button", { name: "Your own drawing", exact: true })
  ).toBeVisible()

  // Words are enough, without a tool.
  const words = approver.getByText("We need two printers.")
  await words.evaluate((line) => line.scrollIntoView({ block: "center" }))
  const actions = approver.getByRole("group", { name: "The selected words" })
  if (isPhone) {
    // As when someone holds a finger on them.
    await words.evaluate((line) =>
      window.getSelection()!.selectAllChildren(line)
    )
  } else {
    const line = (await words.boundingBox())!
    await approver.mouse.move(line.x + 2, line.y + line.height / 2)
    await approver.mouse.down()
    await approver.mouse.move(
      line.x + line.width * 0.7,
      line.y + line.height / 2,
      { steps: 5 }
    )
    await approver.mouse.up()
  }
  const highlight = approver.getByRole("button", { name: /^Highlight 2 by/ })
  const highlighting = await holdSaving(approver, "**/marks")
  await actions.getByRole("button", { name: "Highlight" }).click()
  // It is there before the server has answered, and the words are let go.
  await expect(highlight).toBeVisible()
  await expect(actions).toBeHidden()
  // If that was wrong, the same words are selected again.
  highlighting.lose()
  await expect(highlight).toBeHidden()
  await expect(actions).toBeVisible()
  await expect(approver.getByRole("alert")).toContainText("Not saved")
  await highlighting.reconnect()
  await clickOnceSaved(words)
  await actions.getByRole("button", { name: "Highlight" }).click()
  await expect(highlight).toHaveAttribute("aria-pressed", "true")
  await expect(actions).toBeHidden()

  // The words themselves open it, not only its number.
  const second = approver.getByRole("group", { name: "Comment 2", exact: true })
  await expect(second).toBeVisible()
  if (isPhone) {
    await approver.getByRole("button", { name: "Close", exact: true }).click()
  } else await approver.keyboard.press("Escape")
  await expect(highlight).toHaveAttribute("aria-pressed", "false")
  const { width } = (await words.boundingBox())!
  await words.click({ position: { x: width * 0.6, y: 3 } })
  await expect(highlight).toHaveAttribute("aria-pressed", "true")
  await expect(second).toBeVisible()
  if (isPhone) {
    await approver.getByRole("button", { name: "Close", exact: true }).click()
  } else await approver.keyboard.press("Escape")
  await expect(highlight).toHaveAttribute("aria-pressed", "false")
  // A drawing opens on its line, and not beside it.
  const drawing = approver.getByRole("button", {
    name: "Your own drawing",
    exact: true,
  })
  const first = approver.getByRole("group", { name: "Page 1 of 2" })
  await drawing.scrollIntoViewIfNeeded()
  const start = (await drawing.boundingBox())!
  const paperPlace = (await first.boundingBox())!
  const nextTo = (across: number, down: number) =>
    first.click({
      position: {
        x: start.x + start.width / 2 - paperPlace.x + across,
        y: start.y + start.height / 2 - paperPlace.y + down,
      },
    })
  await nextTo(50, 40)
  await expect(drawing).toHaveAttribute("aria-pressed", "false")
  await nextTo(50, 10)
  await expect(drawing).toHaveAttribute("aria-pressed", "true")
  if (isPhone) {
    await approver.getByRole("button", { name: "Close", exact: true }).click()
  }

  // Until someone answers, they can still change their mind.
  await approver.getByRole("button", { name: /^Comment 1 by/ }).click()
  const own = approver.getByRole("group", { name: "Comment 1", exact: true })
  await own.getByRole("button", { name: "Change 1" }).click()
  await approver.getByRole("menuitem", { name: "Edit" }).click()
  await own.getByLabel("Your comment").fill("Which room are they for?")
  const editing = await holdSaving(approver, "**/marks/*", "PUT")
  await own.getByRole("button", { name: "Save" }).click()
  await expect(own.getByLabel("Your comment")).toBeHidden()
  await expect(own.getByText("Which room are they for?")).toBeVisible()
  editing.lose()
  await expect(own.getByRole("alert")).toBeVisible()
  await expect(own.getByLabel("Your comment")).toHaveValue(
    "Which room are they for?"
  )
  await editing.reconnect()
  await own.getByRole("button", { name: "Save" }).click()
  await expect(own.getByText("Which room are they for?")).toBeVisible()
  await highlight.click()
  await second.getByRole("button", { name: "Change 2" }).click()
  await approver.getByRole("menuitem", { name: "Delete" }).click()
  await approver
    .getByRole("dialog", { name: "Delete this?" })
    .getByRole("button", { name: "Delete" })
    .click()
  await expect(highlight).toBeHidden()

  await writer.reload()
  await writer.getByRole("button", { name: /^Comment 1 by/ }).click()
  const comment = writer.getByRole("group", { name: "Comment 1", exact: true })
  await expect(comment).toContainText("Which room are they for?")
  const reply = comment.getByLabel("Reply to 1")
  const replies = comment.getByLabel("Replies to 1")
  await reply.fill("For the front desk")
  if (isPhone) await comment.getByRole("button", { name: "Reply" }).click()
  else {
    // It is there before the server has answered.
    let answer = () => {}
    const isSeen = new Promise<void>((resolve) => (answer = resolve))
    await writer.route("**/replies", async (route) => {
      await isSeen
      await route.abort()
    })
    await reply.press("Enter")
    await expect(replies).toContainText("For the front desk")
    await expect(reply).toHaveValue("")
    // Without a connection, nobody loses what they wrote.
    answer()
    await expect(reply).toHaveValue("For the front desk")
    await expect(replies).toBeHidden()
    await writer.unroute("**/replies")
    await reply.press("Shift+Enter")
    await expect(reply).toHaveValue("For the front desk\n")
    await reply.press("Enter")
  }
  await expect(replies).toContainText("For the front desk")
  const resolving = await holdSaving(writer, "**/resolve")
  await comment.getByRole("button", { name: "Mark 1 as done" }).click()
  await expect(comment).toBeHidden()
  resolving.lose()
  await expect(comment.getByRole("alert")).toBeVisible()
  await resolving.reconnect()
  await untilSaved(writer, "/resolve", () =>
    comment.getByRole("button", { name: "Mark 1 as done" }).click()
  )
  await expect(comment).toBeHidden()

  // It is in the other list then, which a phone shows in a drawer.
  if (isPhone) {
    await writer.getByRole("link", { name: "Comments, 0 open" }).click()
  }
  await writer.getByRole("button", { name: "Done 1" }).click()
  // The approver's page asks for it soon after this.
  await untilSaved(writer, "/resolve", () =>
    comment.getByRole("button", { name: "Open 1 again" }).click()
  )
  await expect(writer.getByRole("button", { name: "Done 0" })).toBeVisible()
  // What the approver keeps to themselves stays with them.
  await expect(writer.getByText("Only me")).toHaveCount(0)
  await expect(writer.getByRole("button", { name: /drawing/ })).toHaveCount(0)
  if (isPhone) {
    const drawer = writer.getByRole("dialog", { name: "Comments" })
    await drawer.getByRole("button", { name: "Close" }).click()
    await expect(drawer).toBeHidden()
  }
}

test("a memo goes from its writer to everyone who signs it", async ({
  browser,
  baseURL,
}, { project }) => {
  test.setTimeout(90_000)
  const isPhone = project.name === "phone"
  const subject = `Two printers from the ${project.name}`
  // Others on each device, because both tests run at the same time.
  const [writer, approver] = isPhone ? [3, 2] : [4, 8]
  const names = { 2: "Babul Example", 8: "Hasan Dummyname-Longsurname" }
  const name = names[approver as 2 | 8]
  const titles = { 2: "Accountant", 8: "Regional Sales Manager" }

  const page = await openAs(browser, baseURL!, writer)
  // So people add the PDF themselves, also where the converter could do it.
  await page.route("**/converter/**", (route) => route.abort())
  await page.goto("/memos")
  await expect(page.getByText("Nothing waits for you")).toBeVisible()
  await expect(
    page.getByRole("tab", { name: "Waiting for me" })
  ).toHaveAttribute("aria-selected", "true")
  if (isPhone) {
    await page.getByRole("link", { name: "Create or request" }).click()
    await page
      .getByRole("dialog", { name: "New", exact: true })
      .getByRole("link", { name: "New memo" })
      .click()
  } else {
    await page.getByRole("link", { name: "New memo" }).first().click()
  }
  await page.getByRole("button", { name: /^Blank/ }).click()
  await expect(page.getByText("Start with your Word file")).toBeVisible()
  await page.getByRole("button", { name: "Sign and publish" }).click()
  await expect(
    page.getByText("Still missing: the Word file.", { exact: true })
  ).toBeVisible()
  await page.getByLabel("Word file").setInputFiles(madeUpMemo)
  await expect(page.getByLabel("Subject")).toHaveValue("made-up-memo")
  await page.getByLabel("Subject").fill(subject)
  await page
    .getByLabel("PDF from Word")
    .setInputFiles(await makePdf(browser, "We need two printers."))
  await expect(page.getByRole("group", { name: "Page 1 of 2" })).toBeVisible()
  if (isPhone) {
    // The draft has its own address by now, and the page stays as it is.
    await expect(page).toHaveURL(/\/memos\/[^/]+\/prepare$/)
    const field = await page.getByLabel("Subject").elementHandle()
    await page.getByRole("link", { name: "More for this page" }).click()
    await page.getByRole("button", { name: "Delete draft" }).click()
    await page.getByRole("button", { name: "Go back" }).click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect(page).toHaveURL(/\/memos\/[^/]+\/prepare$/)
    expect(await field!.evaluate((element) => element.isConnected)).toBe(true)
  }
  await page
    .getByLabel("Attachments")
    .first()
    .setInputFiles([
      {
        ...(await makePdf(browser, "Printers for 40,000 taka.")),
        name: "Offer.pdf",
      },
      {
        name: "Prices.xlsx",
        mimeType: "",
        buffer: Buffer.from("PK made up"),
      },
    ])
  // They open in the place of the memo, also before they are sent.
  await page.getByRole("tab", { name: "Offer.pdf" }).click()
  await expect(page.getByRole("group", { name: "Page 1 of 2" })).toContainText(
    "Printers for 40,000 taka."
  )
  await page.getByRole("tab", { name: "Prices.xlsx" }).click()
  const pages = page.getByRole("group", { name: "Pages" })
  await expect(pages.getByRole("button", { name: /^Download/ })).toHaveCount(1)
  await page.getByRole("tab", { name: "Memo", exact: true }).click()
  const secondPage = page.getByRole("button", { name: "Sign on page 2" })
  const clickAt = async (across: number) => {
    await secondPage.scrollIntoViewIfNeeded()
    const { width, height } = (await secondPage.boundingBox())!
    await secondPage.click({
      position: { x: width * across, y: height * 0.3 },
    })
  }
  await clickAt(0.2)
  await expect(secondPage).toBeHidden()
  await page.getByRole("button", { name: "Add approver" }).click()
  await page.getByLabel("Approver", { exact: true }).fill(name.slice(0, 5))
  await page.getByRole("option", { name }).click()
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(
    page.getByText(new RegExp(`(Click|Tap) the place where ${name} signs`))
  ).toBeVisible()
  await expect(page.getByText(/^Still missing: a place for/)).toBeVisible()
  await clickAt(0.7)
  await expect(page.getByLabel(`Where ${name} signs`)).toBeVisible()
  // Beside each name is the designation from their record.
  const signers = page.getByRole("list", { name: "Who signs" })
  await expect(signers.getByText(/^Writer · \w/)).toBeVisible()
  await expect(signers.getByText(titles[approver as 2 | 8])).toBeVisible()
  await expect(page.getByText("Ready to sign and publish")).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)

  // It saves by itself, and waits until its writer goes on with it.
  await expect(page.getByText(/^Saved \d/)).toBeVisible()
  await expect(page).toHaveURL(/\/memos\/[^/]+\/prepare$/)
  await page.getByRole("button", { name: "Save draft" }).click()
  await page
    .getByRole("link", { name: subject })
    .filter({ visible: true })
    .click()
  await expect(page.getByLabel(`Where ${name} signs`)).toBeVisible()
  await expect(page.getByRole("tab", { name: "Offer.pdf" })).toHaveCount(1)
  const renamed = `Renamed on the ${project.name}`
  await page.getByLabel("Subject").fill(renamed)
  await page.getByRole("button", { name: "Save draft" }).click()
  await page
    .getByRole("link", { name: renamed })
    .filter({ visible: true })
    .click()
  await expect(page.getByLabel("Subject")).toHaveValue(renamed)
  await page.getByLabel("Subject").fill(subject)
  await page.getByRole("button", { name: "Sign and publish" }).click()
  await sign(page, "Sign and publish", "Sign and publish")
  await expect(
    page.getByText(`Published. ${name} got an email and signs next.`)
  ).toBeVisible()
  const address = page.url().split("?")[0]

  const other = await openAs(browser, baseURL!, approver)
  await other.goto("/")
  await expect(
    other.getByRole("button", { name: /^Notifications, \d+ new/ })
  ).toBeVisible()
  await other
    .getByRole("group", { name: "Waiting for you" })
    .getByRole("link", { name: /^Memos that need you/ })
    .click()
  await other
    .getByRole("link", { name: new RegExp(subject) })
    .filter({ visible: true })
    .first()
    .click()
  await expect(other.getByRole("heading", { name: subject })).toBeVisible()
  await expect(other.getByText("You sign here")).toBeVisible()
  expect(
    await other.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await readAttachments(other, isPhone)
  await review(other, page, isPhone)
  await other
    .getByRole("link", { name: "Return" })
    .filter({ visible: true })
    .click()
  // The comment already says why.
  const returning = other.getByRole("dialog", { name: "Return this memo" })
  await expect(returning.getByLabel("Your comments")).toContainText(
    "Which room are they for?"
  )
  await expect(returning.getByLabel(/^Anything to add/)).toBeVisible()
  await returning.getByRole("button", { name: "Return memo" }).click()
  await expect(
    other.getByText(/^Returned\. .* prepares version 2/)
  ).toBeVisible()

  await page.reload()
  await page.getByRole("link", { name: "Prepare version 2" }).click()
  await expect(page.getByRole("group", { name: /returned it$/ })).toContainText(
    "Which room are they for?"
  )
  await expect(page.getByText("We need two printers.")).toBeVisible()
  await page.getByLabel("Word file").setInputFiles(madeUpMemo)
  await page
    .getByLabel("PDF from Word")
    .setInputFiles(await makePdf(browser, "We need one printer."))
  await expect(page.getByText(/^Check that the signature boxes/)).toBeVisible()
  await page.getByLabel("2. Say what changed").fill("Only one printer")
  await expect(page.getByLabel(`Where ${name} signs`)).toBeVisible()
  await page.getByRole("button", { name: "Sign and publish" }).click()
  await sign(page, "Sign and publish", "Sign and publish")

  await other.goto(address)
  await expect(other.getByText("Only one printer").first()).toBeVisible()
  await expect(other.getByRole("group", { name: "Page 1 of 2" })).toContainText(
    "We need one printer."
  )
  await other
    .getByRole("link", { name: "Sign", exact: true })
    .filter({ visible: true })
    .click()
  const signing = other.getByRole("dialog", { name: "Sign this memo" })
  await signing.getByRole("button", { name: "Show it" }).click()
  await expect(signing).toBeHidden()
  await expect(
    other.getByRole("group", { name: "Comment 1", exact: true })
  ).toBeVisible()
  if (isPhone) {
    const all = other.getByRole("dialog", { name: "Comments" })
    await all.getByRole("button", { name: "Close" }).click()
    await expect(all).toBeHidden()
  }
  await other
    .getByRole("link", { name: "Sign", exact: true })
    .filter({ visible: true })
    .click()
  await sign(other, "Sign this memo", "Sign")
  await expect(other.getByText(/^Signed\. The memo is approved/)).toBeVisible()
  await expect(other.getByText("Approved", { exact: true })).toBeVisible()
  await expect(other.getByAltText(`Signature of ${name}`)).toBeVisible()

  await other.getByRole("button", { name: "Print or download" }).click()
  const printed = other.getByRole("dialog", { name: /^NZ-MEMO-.* version 2/ })
  const waiting = other.waitForEvent("download")
  await printed.getByRole("link", { name: "Download" }).click()
  const file = await (await waiting).path()
  // Its two pages, and the one that lists who signed.
  expect(
    await PDFDocument.load(await readFile(file)).then((pdf) =>
      pdf.getPageCount()
    )
  ).toBe(3)
  await other.keyboard.press("Escape")
  await expect(printed).toBeHidden()

  // The first version stays as it was.
  await other.getByRole("combobox", { name: "Version" }).click()
  await other.getByRole("option", { name: "Version 1" }).click()
  await expect(other.getByRole("group", { name: "Page 1 of 2" })).toContainText(
    "We need two printers."
  )

  // Not even HR can open it.
  const hr = await openAs(browser, baseURL!, 1)
  await hr.goto(address)
  await expect(hr.getByText("Not found")).toBeVisible()
})

test("a memo is approved without a signature, or signed on paper", async ({
  browser,
  baseURL,
}, { project }) => {
  test.setTimeout(90_000)
  const isPhone = project.name === "phone"
  const [writer, approver] = isPhone ? [5, 1] : [1, 5]
  const name = isPhone ? "Ayesha Sample" : "Esha Demo"
  const page = await openAs(browser, baseURL!, writer)
  const other = await openAs(browser, baseURL!, approver)
  await page.route("**/converter/**", (route) => route.abort())
  const pdf = await makePdf(browser, "Keep this for the audit.")
  const fits = (page: Page) =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )

  /** From the empty page to the published memo. Gives its address. */
  async function publish(subject: string, kind: string) {
    await page.goto("/memos/new")
    await page.getByLabel("Word file").setInputFiles(madeUpMemo)
    await page.getByLabel("Subject").fill(subject)
    await page.getByLabel("PDF from Word").setInputFiles(pdf)
    await expect(page.getByRole("group", { name: "Page 1 of 2" })).toBeVisible()
    await page.getByLabel("How it is approved").click()
    await page.getByRole("option", { name: kind }).click()
    await page.getByRole("button", { name: "Add approver" }).click()
    await page.getByLabel("Approver", { exact: true }).fill(name.slice(0, 5))
    await page.getByRole("option", { name: new RegExp(name) }).click()
    await page.getByRole("button", { name: "Add", exact: true }).click()
    await expect(page.getByText("Ready to publish")).toBeVisible()
    expect(await fits(page)).toBe(true)
    await page.getByRole("button", { name: "Publish", exact: true }).click()
    const drawer = page.getByRole("dialog", { name: "Publish" })
    await expect(drawer.getByText("Gets an email at once")).toBeVisible()
    await expect(drawer.getByLabel("Your password")).toBeHidden()
    await drawer.getByRole("button", { name: "Publish" }).click()
    await expect(
      page.getByText(/^Published\. .* answers next\.$/)
    ).toBeVisible()
    return new URL(page.url()).pathname
  }

  async function approve(address: string) {
    await other.goto(address)
    await other
      .getByRole("button", { name: "Approve" })
      .filter({ visible: true })
      .click()
    const question = other.getByRole("dialog", { name: "Approve this memo?" })
    await expect(question.getByText(/You are the last one/)).toBeVisible()
    await question.getByRole("button", { name: "Approve" }).click()
    await expect(question).toBeHidden()
  }

  await approve(await publish(`Tea on the ${project.name}`, "Approve only"))
  await expect(
    other.getByText(/^Approved\. The memo is approved/)
  ).toBeVisible()

  const address = await publish(
    `Audit papers on the ${project.name}`,
    "Sign on paper"
  )
  await approve(address)
  await expect(
    other.getByText(/^Approved\. .* collects the signatures\.$/)
  ).toBeVisible()
  await other.goto(address)
  await expect(
    other.getByText(/now collects the signatures on paper, also yours/)
  ).toBeVisible()

  await page.goto(address)
  await expect(page.getByText("Waiting for signed paper")).toBeVisible()
  await page.getByRole("button", { name: "Print", exact: true }).click()
  const printed = page.getByRole("dialog", { name: /^NZ-MEMO-/ })
  await expect(printed.getByText(/^To sign on paper/)).toBeVisible()
  await page.keyboard.press("Escape")
  expect(await fits(page)).toBe(true)
  await page.getByRole("link", { name: "Add signed paper" }).click()
  const drawer = page.getByRole("dialog", { name: "Add signed paper" })
  await drawer.getByRole("button", { name: "Add signed paper" }).click()
  await expect(drawer.getByText("Add the scan or photos first.")).toBeVisible()
  await drawer.getByLabel("Signed paper", { exact: true }).setInputFiles([
    { name: "Notes.docx", mimeType: "", buffer: await readFile(madeUpMemo) },
    { name: "Broken.pdf", mimeType: "", buffer: Buffer.from("made up") },
    { ...pdf, name: "Scan.pdf" },
  ])
  await expect(
    drawer.getByText(/Notes\.docx isn't a PDF or photo\./)
  ).toBeVisible()
  await expect(drawer.getByText(/Broken\.pdf can't be opened\./)).toBeVisible()
  await expect(drawer.getByText("Scan.pdf")).toBeVisible()
  await drawer.getByLabel(/^Where the paper is kept/).fill("Made-up shelf")
  await drawer.getByRole("button", { name: "Add signed paper" }).click()
  await expect(page.getByText(/^Signed paper added\./)).toBeVisible()

  await other.goto(address)
  await other.getByRole("tab", { name: "Signed paper" }).click()
  await expect(other.getByRole("group", { name: "Page 1 of 2" })).toContainText(
    "Keep this for the audit."
  )
  if (!isPhone) await other.getByRole("tab", { name: "Details" }).click()
  await expect(other.getByText("Made-up shelf")).toBeVisible()
  await expect(
    other.getByRole("link", { name: "Change signed paper" })
  ).toBeHidden()
  expect(await fits(other)).toBe(true)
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
  if (project.name === "phone") {
    await page.getByRole("link", { name: "Menu" }).click()
    await page.getByRole("link", { name: "My signature" }).click()
  } else {
    await page.getByRole("button", { name: "Your account" }).click()
    await page.getByRole("menuitem", { name: "My signature" }).click()
  }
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

test("a template fills in new memos, and so does an earlier memo", async ({
  browser,
  baseURL,
}, { project }) => {
  test.skip(
    project.name === "phone",
    "One admin prepares one new template at a time. The writer has a phone"
  )
  test.setTimeout(90_000)
  const fits = async (page: Page) =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
    ).toBeLessThanOrEqual(0)
  const placeOn = async (page: Page, across: number) => {
    const paper = page.getByRole("button", { name: /on page 1$/ })
    await paper.scrollIntoViewIfNeeded()
    const { width } = (await paper.boundingBox())!
    await paper.click({ position: { x: width * across, y: 300 } })
  }

  const admin = await openAs(browser, baseURL!, 6)
  await admin.route("**/converter/**", (route) => route.abort())
  await admin.goto("/settings/memos")
  await admin.getByRole("link", { name: "New template" }).first().click()
  await expect(
    admin.getByText("Whoever writes the memo", { exact: true })
  ).toBeVisible()
  await admin.getByLabel("Word file").setInputFiles(madeUpMemo)
  await admin
    .getByLabel("PDF from Word")
    .setInputFiles(await makePdf(browser, "Internet bill for (month)."))
  await admin.getByLabel("Subject").fill("Internet bill")
  await placeOn(admin, 0.2)
  // An admin can approve too, but then somebody else has to write it.
  await admin.getByRole("button", { name: "Add approver" }).click()
  await admin.getByLabel("Approver", { exact: true }).fill("Babul")
  await admin.getByRole("option", { name: "Babul Example" }).click()
  await admin.getByRole("button", { name: "Add", exact: true }).click()
  await placeOn(admin, 0.7)
  await expect(admin.getByText("Ready to save")).toBeVisible()
  await fits(admin)
  await admin.getByRole("button", { name: "Save template" }).click()
  await expect(admin).toHaveURL("/settings/memos")
  const row = admin.getByRole("link", { name: "Internet bill" })

  // What isn't saved changes nothing, and is asked about.
  await row.click()
  await admin.getByLabel("Subject").fill("Another name")
  await admin.getByRole("button", { name: "Cancel" }).click()
  await admin
    .getByRole("dialog", { name: "Leave without saving?" })
    .getByRole("button", { name: "Discard changes" })
    .click()
  await expect(row).toBeVisible()
  await row.click()
  await expect(admin.getByLabel("Subject")).toHaveValue("Internet bill")
  // Unfinished work is still there after another page.
  await admin.getByLabel("Subject").fill("Monthly internet bill")
  await admin.getByRole("link", { name: "Memo templates" }).first().click()
  await admin.getByRole("link", { name: "Internet bill" }).click()
  await expect(
    admin.getByText("You didn't save this template last time")
  ).toBeVisible()
  await expect(admin.getByLabel("Subject")).toHaveValue("Monthly internet bill")
  await admin.getByRole("button", { name: "Save template" }).click()
  await expect(
    admin.getByRole("link", { name: "Monthly internet bill" })
  ).toBeVisible()

  const context = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
  })
  await context.addCookies([
    { name: "sample-person", value: "sample-1", url: baseURL },
  ])
  const writer = await context.newPage()
  await writer.goto("/memos?list=mine")
  await writer.getByRole("link", { name: "Create or request" }).click()
  await writer
    .getByRole("dialog", { name: "New", exact: true })
    .getByRole("link", { name: "New memo" })
    .click()
  await expect(writer.getByRole("dialog", { name: "New memo" })).toBeVisible()
  await writer.keyboard.press("Escape")
  await expect(writer).toHaveURL(/\/memos\?list=mine$/)
  await writer.getByRole("link", { name: "Create or request" }).click()
  await writer
    .getByRole("dialog", { name: "New", exact: true })
    .getByRole("link", { name: "New memo" })
    .click()
  await writer.getByRole("button", { name: /^From a template/ }).click()
  await writer.getByLabel("Search templates").fill("babul")
  await fits(writer)
  await writer.getByRole("button", { name: /^Monthly internet bill/ }).click()
  await expect(
    writer.getByText("From the template Monthly internet bill")
  ).toBeVisible()
  await expect(
    writer.getByText("The text is still the template's")
  ).toBeVisible()
  await fits(writer)
  await writer.getByLabel("Subject").fill("Internet bill for May")
  await writer.getByRole("button", { name: "Sign and publish" }).click()
  await writer
    .getByRole("dialog", { name: "Publish with the same text?" })
    .getByRole("button", { name: "Publish anyway" })
    .click()
  await sign(writer, "Sign and publish", "Sign and publish")
  await expect(writer.getByText(/^Published\. Babul/)).toBeVisible()

  await writer.getByRole("link", { name: "More for this page" }).click()
  await writer.getByRole("button", { name: "Use again" }).click()
  await expect(writer.getByText(/^From your memo NZ\/MEMO/)).toBeVisible()
  await expect(writer.getByLabel("Subject")).toHaveValue(
    "Internet bill for May"
  )
  await fits(writer)

  // Going back leads to the memo, and not to the drawer.
  await writer.goBack()
  await expect(writer.getByRole("heading", { level: 1 })).toHaveText(
    "Internet bill for May"
  )
  await expect(writer.getByRole("dialog")).toHaveCount(0)
  const address = writer.url()

  // It is also in the list to start from.
  await writer.goto("/memos/start")
  await writer.getByRole("button", { name: /^From a previous memo/ }).click()
  await expect(
    writer.getByRole("button", { name: /^Internet bill for May/ })
  ).toHaveCount(1)

  // The drawer closes, although its button goes away with the change.
  await writer.goto(address)
  await writer.getByRole("link", { name: "More for this page" }).click()
  await writer.getByRole("button", { name: "Cancel memo" }).click()
  await writer.getByRole("button", { name: "Cancel the memo" }).click()
  await expect(writer.getByText("Cancelled").first()).toBeVisible()
  await expect(writer.getByRole("dialog")).toHaveCount(0)

  await admin.getByRole("link", { name: "Monthly internet bill" }).click()
  await admin.getByRole("button", { name: "Delete template" }).click()
  await admin
    .getByRole("dialog", { name: "Delete this template?" })
    .getByRole("button", { name: "Delete template" })
    .click()
  await expect(admin.getByText("No memo templates yet")).toBeVisible()
})

test("the page follows what Word saves", async ({ page }, { project }) => {
  test.skip(project.name === "phone", "Edit in Word is only on computers")
  test.setTimeout(150_000)
  await page.goto("/memos/new")
  await page.getByLabel("Word file").setInputFiles(madeUpMemo)
  const paper = page.getByRole("group", { name: "Page 1 of 1" })
  await expect(paper).toBeVisible({ timeout: 60_000 })
  await page.getByLabel("Subject").fill("Changed in Word")

  // The test does what Word would do with the address.
  const opening = page.waitForResponse(
    (answer) =>
      answer.url().endsWith("/in-word") && answer.request().method() === "POST"
  )
  await page.getByRole("button", { name: "Edit in Word" }).click()
  const { path } = (await (await opening).json()) as { path: string }
  const word = (method: string, headers = {}, data?: Buffer | string) =>
    page.request.fetch(path, { method, headers, data })
  await expect(page.getByText(/^Waiting for Word/)).toBeVisible()
  // First Word only shows it, until someone clicks Enable Editing.
  expect((await word("GET")).status()).toBe(200)
  await expect(page.getByText(/click Enable Editing/)).toBeVisible({
    timeout: 10_000,
  })
  const locked = await word("LOCK", {}, "<lockinfo/>")
  expect(locked.status()).toBe(200)
  const token = locked.headers()["lock-token"]
  await expect(page.getByText(/^Open in Word\. Press Save there/)).toBeVisible({
    timeout: 10_000,
  })
  await expect(page.getByRole("button", { name: "Open again" })).toBeVisible()
  await page.getByRole("button", { name: "Not working?" }).click()
  await expect(page.getByText(/If Word shows "View Only"/)).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Add changed file" })
  ).toBeVisible()
  await page.getByRole("button", { name: "Not working?" }).click()

  // The same memo with a note at the end of the file, so it isn't the same.
  const note = Buffer.from("changed")
  const before = await readFile(madeUpMemo)
  const changed = Buffer.concat([before, note])
  changed.writeUInt16LE(note.length, before.length - 2)
  const made = page.waitForResponse(
    (answer) => /\/pdf\/[^/]+\/finish$/.test(answer.url()),
    { timeout: 60_000 }
  )
  const saved = await word("PUT", { If: `(${token})` }, changed)
  expect(saved.status()).toBe(204)
  expect((await made).status()).toBe(204)
  await expect(page.getByText(/Last saved at/)).toBeVisible()
  await expect(paper).toBeVisible()

  await word("UNLOCK", { "Lock-Token": token })
  await expect(page.getByText(/^Saved from Word at/)).toBeVisible({
    timeout: 10_000,
  })
  await expect(page.getByRole("button", { name: "Edit in Word" })).toBeVisible()

  // Opened and closed in Word before the page asks again.
  await page.getByRole("button", { name: "Edit in Word" }).click()
  await expect(page.getByText(/^Waiting for Word/)).toBeVisible()
  await word("GET")
  const short = await word("LOCK", {}, "<lockinfo/>")
  await word("UNLOCK", { "Lock-Token": short.headers()["lock-token"] })
  await expect(page.getByText(/^Saved from Word at/)).toBeVisible({
    timeout: 10_000,
  })

  // What Word saves while the page is closed gets its pages at the next visit.
  await page.goto("/memos?list=mine")
  expect((await word("PUT", {}, before)).status()).toBe(204)
  await page
    .getByRole("link", { name: "Changed in Word" })
    .filter({ visible: true })
    .click()
  await expect(paper).toBeVisible({ timeout: 60_000 })
  await expect(page.getByLabel("Subject")).toHaveValue("Changed in Word")

  // With an approver and both places, only Word is in the way of publishing.
  const id = /\/memos\/([^/]+)\//.exec(page.url())![1]
  const people = (await (
    await page.request.get("/api/memos/people")
  ).json()) as { code: string }[]
  const box = { page: 1, x: 0.1, y: 0.8, width: 0.2, height: 0.08 }
  const filled = await page.request.put(`/api/memos/${id}`, {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      subject: "Changed in Word",
      note: null,
      box,
      approvers: [
        {
          person: people[0].code,
          box: { ...box, x: 0.6 },
        },
      ],
      copied: [],
    },
  })
  expect(filled.status()).toBe(204)

  // Saved while this page is closed, and then it can't be loaded at first.
  await page.goto("/memos?list=mine")
  expect((await word("PUT", {}, changed)).status()).toBe(204)
  const noFiles = "**/api/memos/*/files/**"
  await page.route(noFiles, (route) => route.abort())
  await page.goto(`/memos/${id}/prepare`)
  await expect(page.getByText("This didn't load")).toBeVisible()
  await page.unroute(noFiles)
  // The browser reports what this test itself stopped.
  problems = problems.filter((one) => !one.includes("net::ERR_FAILED"))
  const loaded = page.waitForResponse(
    (answer) => /\/pdf\/[^/]+\/finish$/.test(answer.url()),
    { timeout: 60_000 }
  )
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByText("Ready to sign and publish")).toBeVisible({
    timeout: 60_000,
  })
  // These pages are saved a moment later. If Word saves before that, the server
  // refuses them, and the page makes new ones.
  expect((await loaded).status()).toBe(204)

  // The page asks before it goes on without Word. What Word saved a moment
  // before that still gets here, although Word can't save anymore.
  const again = await word("LOCK", {}, "<lockinfo/>")
  const next = again.headers()["lock-token"]
  const publish = page.getByRole("button", { name: "Sign and publish" })
  await publish.click()
  const question = page.getByRole("dialog", { name: /close it in Word/ })
  await expect(question).toBeVisible()
  expect((await word("PUT", { If: `(${next})` }, before)).status()).toBe(204)
  const remade = page.waitForResponse(
    (answer) => /\/pdf\/[^/]+\/finish$/.test(answer.url()),
    { timeout: 60_000 }
  )
  await question.getByRole("button", { name: "Go on without it" }).click()
  expect((await remade).status()).toBe(204)
  expect((await word("GET")).status()).toBe(404)
  await expect(page.getByText("Ready to sign and publish")).toBeVisible()
  await publish.click()
  await expect(
    page.getByRole("dialog", { name: "Sign and publish" })
  ).toBeVisible()
})
