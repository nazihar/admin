import { expect, it } from "vitest"

import { largestFile } from "../shared/files"
import { newFile } from "./files"

it("takes only files whose name fits what they are", () => {
  const file = {
    name: "a.pdf",
    type: "application/pdf",
    size: largestFile,
    fingerprint: "0".repeat(64),
  }
  const isFine = (change: object) =>
    newFile.safeParse({ ...file, ...change }).success

  expect(isFine({})).toBe(true)
  expect(isFine({ name: "a.docx" })).toBe(false)
  expect(isFine({ type: "text/html", name: "a.html" })).toBe(false)
  expect(isFine({ size: largestFile + 1 })).toBe(false)
  expect(isFine({ fingerprint: "none" })).toBe(false)
})
