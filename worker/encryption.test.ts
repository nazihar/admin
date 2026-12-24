import { expect, it } from "vitest"

import { decrypt, encrypt } from "./encryption"

const key = "made-up key for tests, long enough to be accepted"

it("gives the text back, and never stores it readable", async () => {
  const stored = await encrypt(key, "person-1:nid", "1234567890")
  expect(new TextDecoder().decode(stored)).not.toContain("1234567890")
  expect(await decrypt(key, "person-1:nid", stored)).toBe("1234567890")
})

it("looks different each time", async () => {
  const first = await encrypt(key, "person-1:nid", "1234567890")
  const second = await encrypt(key, "person-1:nid", "1234567890")
  expect(first).not.toEqual(second)
})

it("refuses another key, another place and changed bytes", async () => {
  const stored = await encrypt(key, "person-1:nid", "1234567890")
  await expect(decrypt(`${key}!`, "person-1:nid", stored)).rejects.toThrow()
  await expect(decrypt(key, "person-2:nid", stored)).rejects.toThrow()

  stored[stored.length - 1] ^= 1
  await expect(decrypt(key, "person-1:nid", stored)).rejects.toThrow()
})

it("refuses to work without a proper key", async () => {
  await expect(encrypt(undefined, "place", "text")).rejects.toThrow(
    "ID_ENCRYPTION_KEY"
  )
  await expect(encrypt("short", "place", "text")).rejects.toThrow(
    "ID_ENCRYPTION_KEY"
  )
})
