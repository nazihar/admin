import { z } from "zod"

import {
  highestAmount,
  type EquipmentDetails,
  type EquipmentSummary,
} from "./equipment"
import type { ImportProblem } from "./import-result"
import { optionalText } from "./profile"

/** One thing from an Excel file, with names instead of IDs. */
export const importedEquipment = z
  .strictObject({
    name: z.string().trim().min(1).max(150),
    type: z.string().trim().min(1).max(100),
    tag: optionalText(50).default(null),
    serialNumber: optionalText(100).default(null),
    location: optionalText(100).default(null),
    shared: z.enum(["yes", "no"]).default("no"),
    /** Who has it now. */
    holderNumber: z.int().min(1).max(999_999_999).nullable().default(null),
    /** Without it, they have it from today on. */
    givenOn: z.iso.date().nullable().default(null),
    purchasedOn: z.iso.date().nullable().default(null),
    price: z.int().min(0).max(highestAmount).nullable().default(null),
    supplier: optionalText(150).default(null),
    warrantyEndsOn: z.iso.date().nullable().default(null),
    note: optionalText(1000).default(null),
  })
  .refine(({ shared, holderNumber }) => shared === "no" || !holderNumber, {
    path: ["shared"],
  })
export type ImportedEquipment = z.output<typeof importedEquipment>

export type EquipmentImportResult = {
  problems: ImportProblem[]
  /** Types that are not in the list yet. Importing adds them. */
  newTypes: string[]
  added: boolean
}

export type ExportedEquipment = EquipmentSummary &
  Pick<
    EquipmentDetails,
    "shared" | "purchasedOn" | "price" | "supplier" | "warrantyEndsOn" | "note"
  > & { givenOn: string | null }
