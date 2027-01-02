import { expect, it } from "vitest"

import type { ExportedEquipment } from "../../shared/equipment-file"
import { importedEquipment } from "../../shared/equipment-file"
import { equipmentColumns, equipmentRows } from "./equipment-file"
import { readRows } from "./import-file"

const laptop: ExportedEquipment = {
  id: "1",
  name: "Sample laptop",
  type: "Laptop",
  tag: "014",
  serialNumber: null,
  status: "given",
  holder: { code: "NG-0003", fullName: "Champa Testwala" },
  location: null,
  shared: false,
  givenOn: "2026-01-05",
  purchasedOn: null,
  price: 85000,
  supplier: null,
  warrantyEndsOn: "2027-01-05",
  note: null,
}

it("reads an exported file back as it was", () => {
  const { values, missingHeaders, ignoredHeaders } = readRows(
    equipmentRows([laptop]),
    equipmentColumns
  )
  expect(missingHeaders).toEqual([])
  expect(ignoredHeaders).toEqual(["Full name", "Status"])
  expect(importedEquipment.parse(values[0])).toMatchObject({
    name: "Sample laptop",
    type: "Laptop",
    tag: "014",
    shared: "no",
    holderNumber: 3,
    givenOn: "2026-01-05",
    price: 85000,
    warrantyEndsOn: "2027-01-05",
  })
})

it("reads prices with commas and answers in any capitals", () => {
  const { values } = readRows(
    [
      ["Name", "Type", "Price in taka", "Shared by the office"],
      ["Printer", "Printer", "1,25,000", "YES"],
      ["Chair", "Furniture", "cheap", "maybe"],
    ],
    equipmentColumns
  )
  expect(values).toEqual([
    { name: "Printer", type: "Printer", price: 125000, shared: "yes" },
    { name: "Chair", type: "Furniture", price: "cheap", shared: "maybe" },
  ])
})
