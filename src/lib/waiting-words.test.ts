import { expect, it } from "vitest"

import { waitingWords } from "./waiting-words"

it("says what a button is doing", () => {
  expect(waitingWords("Send request")).toBe("Sending…")
  expect(waitingWords("Sign in")).toBe("Signing in…")
  expect(waitingWords("Sign and publish")).toBe("Signing…")
  expect(waitingWords("Remove holiday")).toBe("Removing…")
  expect(waitingWords("Save changes")).toBe("Saving…")
  expect(waitingWords("Approve")).toBe("Saving…")
  expect(waitingWords(undefined)).toBe("Saving…")
})
