import { expect, it, vi } from "vitest"

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }))
const { passOn } = await import("./server")

const env = (fetch: (request: Request) => Promise<Response>) => ({
  VERSION: { id: "made-up" },
  SERVER: {
    idFromName: (name: string) => name,
    get: () => ({ fetch }),
  },
})
const request = (method: string) =>
  new Request("https://office.test/api/me", { method })
const here = () => new Response("here")

it("passes requests on", async () => {
  const there = env(() => Promise.resolve(new Response("there")))
  const response = await passOn(request("POST"), there, here)
  expect(await response.text()).toBe("there")
})

it("answers here on a site without one", async () => {
  const response = await passOn(request("POST"), {}, here)
  expect(await response.text()).toBe("here")
})

it("answers here only what changes nothing", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const broken = env(() => Promise.reject(new Error("reset")))
  const response = await passOn(request("GET"), broken, here)
  expect(await response.text()).toBe("here")
  await expect(passOn(request("POST"), broken, here)).rejects.toThrow("reset")
})
