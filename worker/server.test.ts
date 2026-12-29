import { expect, it, vi } from "vitest"

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }))
const { passOn } = await import("./server")

const servers = (fetch: (request: Request) => Promise<Response>) => ({
  idFromName: (name: string) => name,
  get: () => ({ fetch }),
})
const request = (method: string) =>
  new Request("https://office.test/api/me", { method })
const here = () => new Response("here")

it("passes requests on", async () => {
  const there = servers(() => Promise.resolve(new Response("there")))
  const response = await passOn(request("POST"), there, here)
  expect(await response.text()).toBe("there")
})

it("answers here only what changes nothing", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const broken = servers(() => Promise.reject(new Error("reset")))
  const response = await passOn(request("GET"), broken, here)
  expect(await response.text()).toBe("here")
  await expect(passOn(request("POST"), broken, here)).rejects.toThrow("reset")
})
