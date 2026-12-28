import { QueryClient } from "@tanstack/react-query"
import { describe, expect, it } from "vitest"

import { putBack, showAtOnce } from "./at-once"

type One = { id: number; name: string }
const one = (id: number, name = "old"): One => ({ id, name })
const before = [one(1), one(2), one(3)]

describe("putBack", () => {
  it("puts back only what was changed, removed or added", () => {
    const others = [one(1, "new"), one(3)]
    expect(putBack([one(1, "new"), one(2, "new"), one(3)], before, 2)).toEqual([
      one(1, "new"),
      one(2),
      one(3),
    ])
    expect(putBack(others, before, 2)).toEqual([one(1, "new"), one(2), one(3)])
    expect(putBack([...before, one(4)], before, 4)).toEqual(before)
  })
})

describe("showAtOnce", () => {
  const queryKey = ["ones"]
  const remove = (client: QueryClient, id: number) =>
    showAtOnce<One[]>(
      client,
      queryKey,
      (ones) => ones.filter((one) => one.id !== id),
      (now, old) => putBack(now, old, id)
    )

  it("takes back one change and keeps the others", async () => {
    const client = new QueryClient()
    client.setQueryData(queryKey, before)
    const undo = await remove(client, 1)
    await remove(client, 3)
    expect(client.getQueryData(queryKey)).toEqual([one(2)])
    undo()
    expect(client.getQueryData(queryKey)).toEqual([one(1), one(2)])
  })

  it("lets an answer that is still coming not hide the change", async () => {
    const client = new QueryClient()
    client.setQueryData(queryKey, before)
    let answer: (ones: One[]) => void = () => {}
    const loading = client
      .fetchQuery({
        queryKey,
        queryFn: () => new Promise<One[]>((resolve) => (answer = resolve)),
      })
      .catch(() => {})
    await remove(client, 2)
    answer(before)
    await loading
    expect(client.getQueryData(queryKey)).toEqual([one(1), one(3)])
  })

  it("leaves alone what loads for the first time", async () => {
    const client = new QueryClient()
    const loading = client.fetchQuery({
      queryKey,
      queryFn: () => Promise.resolve(before),
    })
    await remove(client, 2)
    expect(await loading).toEqual(before)
  })
})
