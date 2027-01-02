import { expect, it } from "vitest"

import type { EquipmentSummary } from "../../shared/equipment"
import { findEquipment } from "./find-equipment"

const laptop: EquipmentSummary = {
  id: "1",
  name: "Sample Book 14",
  type: "Laptop",
  tag: "IT-014",
  serialNumber: "XYZ987",
  status: "given",
  holder: { code: "NG-0003", fullName: "Champa Testwala" },
  location: null,
}
const phone: EquipmentSummary = {
  id: "2",
  name: "Sample Phone",
  type: "Phone",
  tag: null,
  serialNumber: null,
  status: "available",
  holder: null,
  location: "Store room",
}
const none = { search: "", types: [], statuses: [] }
const find = (filters: Partial<typeof none>) =>
  findEquipment([laptop, phone], { ...none, ...filters })

it("searches the name, numbers holder and location, in any order", () => {
  expect(find({})).toEqual([laptop, phone])
  expect(find({ search: "sample" })).toEqual([laptop, phone])
  expect(find({ search: "it-014" })).toEqual([laptop])
  expect(find({ search: "xyz987" })).toEqual([laptop])
  expect(find({ search: "testwala book" })).toEqual([laptop])
  expect(find({ search: "store phone" })).toEqual([phone])
  expect(find({ search: "tablet" })).toEqual([])
})

it("filters by type and status together", () => {
  const filters: Record<"types" | "statuses", string[]> = {
    types: ["Phone"],
    statuses: ["given"],
  }
  expect(findEquipment([laptop, phone], { ...none, ...filters })).toEqual([])
  filters.statuses = ["given", "available"]
  expect(findEquipment([laptop, phone], { ...none, ...filters })).toEqual([
    phone,
  ])
})
