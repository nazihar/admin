import { expect, it, vi } from "vitest"

import { answerDevice, isDeviceCall, type DeviceCall } from "./device-calls"

const key = "123456789012"
const site = "https://example.com"

function ask(path: string, body?: string) {
  const receive = vi.fn((call: DeviceCall) =>
    Promise.resolve({ status: 200 as const, text: `got ${call.kind}` })
  )
  const request = new Request(`${site}${path}`, {
    method: body === undefined ? "GET" : "POST",
    body,
  })
  return { receive, answer: answerDevice(request, { receive }) }
}

it("knows a device's calls from all others", () => {
  for (const [path, expected] of [
    [`/d/${key}/iclock/cdata`, true],
    ["/iclock/cdata", true],
    [`//d/${key}//iclock/cdata`, true],
    ["/api/employees", false],
    ["/", false],
  ] as const) {
    expect(isDeviceCall(new Request(site + path))).toBe(expected)
  }
})

it("reads the address, also with extra slashes or without the secret", async () => {
  const start = ask(`/d/${key}//iclock/cdata?SN=A1&options=all`)
  expect(await (await start.answer).text()).toBe("got settings")
  expect(start.receive.mock.calls[0][0]).toMatchObject({ key, serial: "A1" })

  const without = ask("/iclock/getrequest?SN=A1")
  await without.answer
  expect(without.receive.mock.calls[0][0]).toMatchObject({
    key: "",
    kind: "other",
  })

  const wrong = ask("/d/12/iclock/cdata?SN=A1&table=ATTLOG", "not read")
  await wrong.answer
  expect(wrong.receive.mock.calls[0][0]).toMatchObject({ key: "12", body: "" })
})

it("passes punches on, and never what is personal", async () => {
  const punches = ask(
    `/d/${key}/iclock/cdata?SN=A1&table=ATTLOG&Stamp=77`,
    "1\t2026-01-04 09:00:00\t0\t15"
  )
  await punches.answer
  expect(punches.receive.mock.calls[0][0]).toMatchObject({
    kind: "punches",
    stamp: "77",
    body: "1\t2026-01-04 09:00:00\t0\t15",
  })

  for (const table of ["OPERLOG", "BIODATA", "ATTPHOTO"]) {
    const other = ask(
      `/d/${key}/iclock/cdata?SN=A1&table=${table}`,
      "USER PIN=1\tName=Sample"
    )
    await other.answer
    expect(other.receive.mock.calls[0][0]).toMatchObject({
      kind: "other",
      body: "",
    })
  }
})

it("refuses what no device sends", async () => {
  for (const path of [
    `/d/${key}/iclock/cdata`,
    `/d/${key}/iclock/cdata?SN=<script>`,
    `/d/${key}/iclock/shell?SN=A1`,
    `/d/${key}?SN=A1`,
  ]) {
    const { answer, receive } = ask(path)
    expect((await answer).status).toBe(404)
    expect(receive).not.toHaveBeenCalled()
  }
  const large = ask(
    `/d/${key}/iclock/cdata?SN=A1&table=ATTLOG`,
    "1".repeat(1024 * 1024 + 1)
  )
  expect((await large.answer).status).toBe(413)
  expect(large.receive).not.toHaveBeenCalled()
})
