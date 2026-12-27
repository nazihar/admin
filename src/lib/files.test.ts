import { expect, it } from "vitest"

import { encryptedSize, typeOfName } from "../../shared/files"
import { decryptFile, encryptFile } from "../../shared/file-encryption"
import { formatFileSize } from "./files"

const key = btoa("k".repeat(32))
const content = new TextEncoder().encode("a made-up contract").buffer

it("only the right key opens an encrypted file", async () => {
  const stored = await encryptFile(key, content)
  expect(stored.length).toBe(encryptedSize(content.byteLength))
  expect(new TextDecoder().decode(stored)).not.toContain("contract")
  expect(await decryptFile(key, stored.buffer)).toEqual(content)

  const other = btoa("x".repeat(32))
  await expect(decryptFile(other, stored.buffer)).rejects.toThrow()
  stored[stored.length - 1] ^= 1
  await expect(decryptFile(key, stored.buffer)).rejects.toThrow()
})

it("knows the type from the name, and refuses what could be a program", () => {
  expect(typeOfName("Scan.of.NID.JPEG")).toBe("image/jpeg")
  expect(typeOfName("Contract.pdf")).toBe("application/pdf")
  for (const name of ["a.docm", "a.exe", "a.html", "a.svg", "pdf", "a."]) {
    expect(typeOfName(name)).toBeNull()
  }
})

it("writes sizes in a short way", () => {
  expect(formatFileSize(10)).toBe("1 KB")
  expect(formatFileSize(50_000)).toBe("49 KB")
  expect(formatFileSize(1_572_864)).toBe("1.5 MB")
})
