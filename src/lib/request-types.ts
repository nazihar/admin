import {
  CalendarDaysIcon,
  CircleEllipsisIcon,
  ClockIcon,
  HouseWifiIcon,
  LaptopIcon,
  LifeBuoyIcon,
  MapPinIcon,
  PaperclipIcon,
  UserPenIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react"

import { correctionLabels, officeKindLabels } from "@/lib/labels"
import { recordPath } from "@/lib/record-tabs"
import type { Me } from "../../shared/employees"
import { officeKinds, type OfficeKind } from "../../shared/office-requests"
import type { CorrectionKind } from "../../shared/requests"

type Form =
  | { form: "leave" }
  | { form: "attendance"; kind: CorrectionKind }
  | { form: "office"; kind: OfficeKind }

type Shared = {
  /** Names it in the address. */
  id: string
  label: string
  icon: LucideIcon
  /** Who answers it. */
  answeredBy: string
}

export type RequestType = Shared &
  // Too long for this drawer, so it is on a page of its own.
  (Form | { form: null; page: string })

const officeIcons: Record<OfficeKind, LucideIcon> = {
  equipment: LaptopIcon,
  repair: WrenchIcon,
  it_help: LifeBuoyIcon,
  stationery: PaperclipIcon,
  other: CircleEllipsisIcon,
}

/** Everything that an employee can ask for, in the order of the lists. */
export function requestTypesFor({
  roles,
  employee,
}: Pick<Me, "roles" | "employee">): { label: string; types: RequestType[] }[] {
  if (!employee) return []
  // For people in HR, their manager's approval is enough.
  const answeredBy = roles.includes("hr")
    ? "Goes to your manager"
    : "Goes to your manager, then HR"

  return [
    {
      label: "Time off and attendance",
      types: [
        {
          id: "leave",
          label: "Leave",
          icon: CalendarDaysIcon,
          answeredBy,
          form: "leave",
        },
        {
          id: "times",
          label: "Attendance correction",
          icon: ClockIcon,
          answeredBy,
          form: "attendance",
          kind: "times",
        },
        {
          id: "home",
          label: correctionLabels.home,
          icon: HouseWifiIcon,
          answeredBy,
          form: "attendance",
          kind: "home",
        },
        {
          id: "visit",
          label: correctionLabels.visit,
          icon: MapPinIcon,
          answeredBy,
          form: "attendance",
          kind: "visit",
        },
      ],
    },
    {
      label: "Office",
      types: officeKinds.map((kind) => ({
        id: kind,
        label: officeKindLabels[kind],
        icon: officeIcons[kind],
        answeredBy:
          kind === "equipment" ? "Goes to your manager, then IT" : "Goes to IT",
        form: "office",
        kind,
      })),
    },
    {
      label: "My details",
      types: [
        {
          id: "details",
          label: "Change to my details",
          icon: UserPenIcon,
          answeredBy: "Opens your record. HR approves some changes",
          form: null,
          page: recordPath(employee.code),
        },
      ],
    },
  ]
}
