import { afterEach, expect, it, vi } from "vitest"

import { neonFiles } from "./file-store"

const store = neonFiles({
  address: "https://br-made-up.storage.example.com/",
  keyId: "made-up-id",
  key: "made-up-key",
})
const answer = (status: number, headers?: Record<string, string>) => {
  const fetched = vi.fn(() =>
    Promise.resolve(new Response(null, { status, headers }))
  )
  vi.stubGlobal("fetch", fetched)
  return fetched
}
afterEach(() => vi.unstubAllGlobals())

it("signs an upload for one file of one size, for ten minutes", async () => {
  const address = new URL(await store.uploadAddress("some-id", 123))
  expect(address.origin + address.pathname).toBe(
    "https://br-made-up.storage.example.com/files/some-id"
  )
  expect(address.searchParams.get("X-Amz-Expires")).toBe("600")
  expect(address.searchParams.get("X-Amz-SignedHeaders")).toBe(
    "content-length;host"
  )
  expect(address.href).not.toContain("made-up-key")

  const larger = new URL(await store.uploadAddress("some-id", 124))
  expect(larger.searchParams.get("X-Amz-Signature")).not.toBe(
    address.searchParams.get("X-Amz-Signature")
  )
})

it("signs an address to open a file, for a minute", async () => {
  const { searchParams } = new URL(await store.openAddress("some-id"))
  expect(searchParams.get("X-Amz-Expires")).toBe("60")
  expect(searchParams.get("X-Amz-SignedHeaders")).toBe("host")
})

it("tells the size of a file, or that it isn't there", async () => {
  answer(200, { "Content-Length": "123" })
  expect(await store.sizeOf("some-id")).toBe(123)
  answer(404)
  expect(await store.sizeOf("some-id")).toBeNull()
  answer(403)
  await expect(store.sizeOf("some-id")).rejects.toThrow("403")
})

it("removes a file, also when it is already gone", async () => {
  for (const status of [204, 404]) {
    answer(status)
    await store.remove("some-id")
  }
  answer(403)
  await expect(store.remove("some-id")).rejects.toThrow("403")
})
