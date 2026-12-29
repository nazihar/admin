import { useState, type ReactNode } from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toDate, toDay } from "@/lib/calendar-days"
import { formatDate, weekdays } from "@/lib/format"
import { addDays } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"

/** How many years back can be chosen. The arrows go further. */
const yearsBack = 5

/** Any day until today, one step at a time or from a calendar. */
export function DayPicker({
  date,
  onChange,
}: {
  date: string
  onChange: (date: string) => void
}) {
  const [isOpen, setIsOpen] = useState(false)
  const today = officeToday()

  return (
    <StepButtons
      unit="day"
      onBack={() => onChange(addDays(date, -1))}
      onForward={date < today ? () => onChange(addDays(date, 1)) : undefined}
    >
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              className="min-w-44 flex-1 sm:flex-none"
            />
          }
        >
          <CalendarIcon />
          {weekdays[new Date(date).getUTCDay()].slice(0, 3)}, {formatDate(date)}
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0">
          <Calendar
            mode="single"
            required
            buttonVariant="outline"
            captionLayout="dropdown"
            className="[--cell-size:--spacing(9)]"
            today={toDay(today)}
            startMonth={toDay(`${Number(today.slice(0, 4)) - yearsBack}-01-01`)}
            endMonth={toDay(today)}
            disabled={{ after: toDay(today) }}
            defaultMonth={toDay(date)}
            selected={toDay(date)}
            onSelect={(day) => {
              onChange(toDate(day))
              setIsOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
    </StepButtons>
  )
}

const monthItems = Array.from({ length: 12 }, (_, index) => {
  const value = String(index + 1).padStart(2, "0")
  return { value, label: formatDate(`2026-${value}-01`).split(" ")[1] }
})

/** Any month until this one, such as "2026-02", or until a later one. */
export function MonthPicker({
  month,
  last = officeToday().slice(0, 7),
  onChange,
}: {
  month: string
  last?: string
  onChange: (month: string) => void
}) {
  const [year, monthOfYear] = month.split("-")
  const lastYear = Number(last.slice(0, 4))
  const firstYear = Number(officeToday().slice(0, 4)) - yearsBack
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) =>
    String(lastYear - index)
  )
  // The arrows can lead to an earlier year.
  if (!years.includes(year)) years.push(year)

  const change = (next: string) => onChange(next > last ? last : next)
  const move = (days: number) => () =>
    onChange(addDays(`${month}-01`, days).slice(0, 7))

  return (
    <StepButtons
      unit="month"
      onBack={move(-1)}
      onForward={month < last ? move(31) : undefined}
    >
      <Select
        items={monthItems}
        value={monthOfYear}
        onValueChange={(chosen) => chosen && change(`${year}-${chosen}`)}
      >
        <SelectTrigger aria-label="Month" className="w-32 flex-1 sm:flex-none">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {monthItems.map(({ value, label }) => (
              <SelectItem
                key={value}
                value={value}
                disabled={`${year}-${value}` > last}
              >
                {label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <Select
        value={year}
        onValueChange={(chosen) => chosen && change(`${chosen}-${monthOfYear}`)}
      >
        <SelectTrigger aria-label="Year" className="flex-1 sm:flex-none">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {years.map((one) => (
              <SelectItem key={one} value={one}>
                {one}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </StepButtons>
  )
}

/** Any year from the first to the last. */
export function YearPicker({
  year,
  first,
  last,
  onChange,
}: {
  year: number
  first: number
  last: number
  onChange: (year: number) => void
}) {
  const years = Array.from({ length: last - first + 1 }, (_, index) =>
    String(last - index)
  )

  return (
    <StepButtons
      unit="year"
      onBack={year > first ? () => onChange(year - 1) : undefined}
      onForward={year < last ? () => onChange(year + 1) : undefined}
    >
      <Select
        value={String(year)}
        onValueChange={(chosen) => chosen && onChange(Number(chosen))}
      >
        <SelectTrigger aria-label="Year" className="flex-1 sm:flex-none">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {years.map((one) => (
              <SelectItem key={one} value={one}>
                {one}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </StepButtons>
  )
}

/** Goes one day, month or year back or forward, around the way to choose one. */
function StepButtons({
  unit,
  onBack,
  onForward,
  children,
}: {
  unit: "day" | "month" | "year"
  /** Left out when there is nothing earlier to see. */
  onBack?: () => void
  /** Left out when there is nothing later to see. */
  onForward?: () => void
  children: ReactNode
}) {
  return (
    <div className="flex w-full items-center gap-1 max-md:*:h-11! max-md:*:min-w-11 sm:w-auto">
      <Button
        variant="outline"
        size="icon"
        aria-label={`Previous ${unit}`}
        disabled={!onBack}
        onClick={onBack}
      >
        <ChevronLeftIcon />
      </Button>
      {children}
      <Button
        variant="outline"
        size="icon"
        aria-label={`Next ${unit}`}
        disabled={!onForward}
        onClick={onForward}
      >
        <ChevronRightIcon />
      </Button>
    </div>
  )
}
