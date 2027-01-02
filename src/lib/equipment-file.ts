import type { ExportedEquipment } from "../../shared/equipment-file"
import { officeToday } from "../../shared/today"
import { download, makeExcel } from "./excel"
import { choicesFrom, dateHelp, type ImportColumn } from "./import-file"
import { statuses } from "./status"

/** Words for what is wrong in a file of equipment. */
export const equipmentProblemWords = {
  taken: "is already used by other equipment",
  unknown: "is not someone who works here",
  own: "can't be you. Leave it empty and ask someone else to record it",
}

/** `value` is what an export writes in the same column. */
const columns: (ImportColumn & {
  value: (one: ExportedEquipment) => string | number | null
})[] = [
  {
    field: "name",
    header: "Name",
    required: true,
    kind: "text",
    help: "Brand and model",
    value: ({ name }) => name,
  },
  {
    field: "type",
    header: "Type",
    required: true,
    kind: "text",
    help: "Such as Laptop. A new type is added to your list",
    value: ({ type }) => type,
  },
  {
    field: "tag",
    header: "Sticker number",
    kind: "text",
    help: "The company's own number for it, such as IT-014. Different for each thing",
    value: ({ tag }) => tag,
  },
  {
    field: "serialNumber",
    header: "Serial number",
    kind: "text",
    help: "The number from the maker. Different for each thing",
    value: ({ serialNumber }) => serialNumber,
  },
  {
    field: "location",
    header: "Location",
    kind: "text",
    help: "Floor, room or desk",
    value: ({ location }) => location,
  },
  {
    field: "shared",
    header: "Shared by the office",
    kind: "choice",
    help: "Yes or No. Something shared, such as a printer, can't be given to one person",
    choices: choicesFrom([
      ["yes", "Yes"],
      ["no", "No"],
    ]),
    value: ({ shared }) => (shared ? "Yes" : "No"),
  },
  {
    field: "holderNumber",
    header: "Given to (employee ID)",
    kind: "code",
    help: "Who has it now, such as NG-0001, or only the number",
    value: ({ holder }) => holder?.code ?? null,
  },
  {
    field: "givenOn",
    header: "Given on",
    kind: "date",
    help: `${dateHelp}, not after today. Empty means today`,
    value: ({ givenOn }) => givenOn,
  },
  {
    field: "purchasedOn",
    header: "Bought on",
    kind: "date",
    help: dateHelp,
    value: ({ purchasedOn }) => purchasedOn,
  },
  {
    field: "price",
    header: "Price in taka",
    kind: "amount",
    help: "Whole taka, such as 85000",
    value: ({ price }) => price,
  },
  {
    field: "supplier",
    header: "Supplier",
    kind: "text",
    help: "Shop or company",
    value: ({ supplier }) => supplier,
  },
  {
    field: "warrantyEndsOn",
    header: "Warranty until",
    kind: "date",
    help: dateHelp,
    value: ({ warrantyEndsOn }) => warrantyEndsOn,
  },
  {
    field: "note",
    header: "Note",
    kind: "text",
    help: "Accessories or anything to remember",
    value: ({ note }) => note,
  },
]

export const equipmentColumns: ImportColumn[] = columns

/** The columns of the template, and what only the tool knows. */
export function equipmentRows(equipment: ExportedEquipment[]) {
  return [
    [...columns.map(({ header }) => header), "Full name", "Status"],
    ...equipment.map((one) => [
      ...columns.map(({ value }) => value(one) ?? ""),
      one.holder?.fullName ?? "",
      statuses[one.status].label,
    ]),
  ]
}

export async function downloadEquipment(equipment: ExportedEquipment[]) {
  const rows = equipmentRows(equipment)
  const blob = await makeExcel([
    {
      sheet: "Equipment",
      widths: rows[0].map((header) => Math.max(18, String(header).length + 2)),
      rows,
    },
  ])
  download(blob, `equipment-${officeToday()}.xlsx`)
}
