import { degrees, PDFDocument } from "@cantoo/pdf-lib"
import { expect, it } from "vitest"

import type { MemoDetails, MemoStep, MemoVersion } from "../../shared/memos"
import { printMemo, printName, warningFor } from "./memo-print"

const point =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="

const step = (position: number, changes: Partial<MemoStep> = {}): MemoStep => ({
  id: String(position),
  position,
  person: { code: `NG-${position}`, fullName: "Ayesha Sample" },
  designation: "Accounts Officer",
  box: { page: 1, x: 0.1, y: 0.8, width: 0.2, height: 0.1 },
  status: "signed",
  answeredAt: "2026-12-27T06:00:00.000Z",
  reason: null,
  awayUntil: null,
  isGone: false,
  ...changes,
})
const versionWith = (changes: Partial<MemoVersion>): MemoVersion => ({
  id: "v",
  version: 2,
  subject: "Two printers",
  note: null,
  publishedAt: "2026-12-27T05:00:00.000Z",
  outcome: "approved",
  kind: "sign",
  paper: null,
  word: null,
  pdf: null,
  attachments: [],
  steps: [step(0), step(1)],
  ...changes,
})
const memo = {
  number: "NG/MEMO/2026/0001",
  events: [],
} as unknown as MemoDetails

async function print(version: MemoVersion) {
  const document = await PDFDocument.create()
  document.addPage([600, 800])
  document.addPage([600, 800]).setRotation(degrees(90))
  const printed = await printMemo({
    memo,
    version,
    pdf: new Blob([(await document.save()) as Uint8Array<ArrayBuffer>]),
    signatures: Object.fromEntries(version.steps.map(({ id }) => [id, point])),
    link: "https://example.com/memos/1",
  })
  return PDFDocument.load(await printed.arrayBuffer())
}

it("adds a page with everyone who signed, once it is approved", async () => {
  expect((await print(versionWith({}))).getPageCount()).toBe(3)
  const many = Array.from({ length: 16 }, (_, index) => step(index))
  expect((await print(versionWith({ steps: many }))).getPageCount()).toBe(4)
})

it("adds no such page before that", async () => {
  const waiting = versionWith({
    outcome: null,
    steps: [step(0), step(1, { status: "waiting", answeredAt: null })],
  })
  expect((await print(waiting)).getPageCount()).toBe(2)
})

it("says on every page that a memo isn't approved", () => {
  expect(warningFor(versionWith({}))).toBeNull()
  expect(warningFor(versionWith({ outcome: null }))).toBe("Not approved yet")
  expect(warningFor(versionWith({ outcome: "returned" }))).toContain(
    "not approved"
  )
})

it("prints what is signed on paper without a warning or a list", async () => {
  const steps = [step(0, { box: null }), step(1, { box: null })]
  const ready = versionWith({ kind: "paper", outcome: null, steps })
  expect(warningFor(ready)).toBeNull()
  expect((await print(ready)).getPageCount()).toBe(2)
  const complete = versionWith({ kind: "paper", steps })
  expect((await print(complete)).getPageCount()).toBe(2)
  const [own, next] = steps
  const early = versionWith({
    kind: "paper",
    outcome: null,
    steps: [own, { ...next, status: "waiting", answeredAt: null }],
  })
  expect(warningFor(early)).toBe("Not approved yet")
})

it("lists who approved without a signature", async () => {
  const steps = [step(0, { box: null }), step(1, { box: null })]
  const approved = versionWith({ kind: "approve", steps })
  expect((await print(approved)).getPageCount()).toBe(3)
})

it("refuses to leave out a signature", async () => {
  await expect(
    printMemo({
      memo,
      version: versionWith({}),
      pdf: new Blob([
        (await (await onePage()).save()) as Uint8Array<ArrayBuffer>,
      ]),
      signatures: {},
      link: "",
    })
  ).rejects.toThrow("A signature is missing")
})

async function onePage() {
  const document = await PDFDocument.create()
  document.addPage()
  return document
}

it("names the file after the memo", () => {
  expect(printName(memo, versionWith({}))).toBe(
    "NG-MEMO-2026-0001 version 2.pdf"
  )
})
