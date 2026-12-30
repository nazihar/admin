import { expect, it } from "vitest"

import { listWords, missingIn, subjectFrom, type Signer } from "./memo-draft"

const box = { page: 2, x: 0.1, y: 0.1, width: 0.2, height: 0.1 }
const signer = (changes: Partial<Signer>): Signer => ({
  key: "1",
  person: "NZ-0002",
  name: "Babul Example",
  designation: "Accounts Officer",
  box,
  isOwn: false,
  isGone: false,
  ...changes,
})
const own = signer({ key: "own", name: "Champa Testwala", isOwn: true })
const ready = {
  hasWord: true,
  pages: 2,
  subject: "Two printers",
  note: null,
  signers: [own, signer({})],
}
const words = (changes: Partial<Parameters<typeof missingIn>[0]>) =>
  missingIn({ ...ready, ...changes }).map((one) => one.words)

it("needs nothing else once everything is there", () => {
  expect(words({})).toEqual([])
})

it("names everything that a new memo needs", () => {
  expect(
    words({
      hasWord: false,
      pages: null,
      subject: " ",
      signers: [{ ...own, box: null }],
    })
  ).toEqual(["the Word file", "the subject", "an approver"])
})

it("asks for the PDF, and for what changed in a later version", () => {
  expect(words({ pages: null, note: "" })).toEqual(["the PDF", "what changed"])
})

it("doesn't count a place on a page that is gone", () => {
  expect(words({ pages: 1 })).toEqual([
    "your place on the page",
    "a place for Babul Example",
  ])
})

it("needs no places where nobody signs in the app", () => {
  const signers = [{ ...own, box: null }, signer({ box: null })]
  expect(words({ kind: "approve", signers })).toEqual([])
  expect(words({ kind: "paper", signers })).toEqual([])
  expect(words({ kind: "sign", signers })).toHaveLength(2)
})

it("asks for someone else instead of who can't sign", () => {
  expect(
    words({ signers: [own, signer({ isGone: true, box: null })] })
  ).toEqual(["someone else for Babul Example"])
})

it("joins words as people say them", () => {
  expect(listWords(["one"])).toBe("one")
  expect(listWords(["one", "two", "three"])).toBe("one, two and three")
})

it("takes the subject from the name of a file", () => {
  expect(subjectFrom("Printers_for the  front desk.v2.docx")).toBe(
    "Printers for the front desk.v2"
  )
  expect(subjectFrom(`${"a".repeat(300)}.docx`).length).toBeLessThan(300)
})
