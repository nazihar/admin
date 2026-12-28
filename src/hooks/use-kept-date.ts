import { useKept } from "@/hooks/use-kept"
import { isDay } from "@/lib/address-filters"
import { officeToday } from "../../shared/today"

/** The day that a page shows, in its address. Without one it is today. */
export function useKeptDay() {
  const today = officeToday()
  return useKept(
    (address) => {
      const day = address.get("date") ?? ""
      return isDay(day) && day <= today ? day : today
    },
    (day) => ({ date: day === today ? null : day })
  )
}

/** The month that a page shows, such as "2026-02". Without one it is this one. */
export function useKeptMonth() {
  const now = officeToday().slice(0, 7)
  return useKept(
    (address) => {
      const month = address.get("month") ?? ""
      return isDay(`${month}-01`) && month <= now ? month : now
    },
    (month) => ({ month: month === now ? null : month })
  )
}
