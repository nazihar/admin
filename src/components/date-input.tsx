import { useRef, useState, type ChangeEvent } from "react"
import { cn } from "cn"
import { CalendarIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useMediaQuery } from "@/hooks/use-media-query"
import { toDate, toDay } from "@/lib/calendar-days"
import { formatDate } from "@/lib/format"
import { officeToday } from "../../shared/today"

/** How far the list of years goes where the field has no limit of its own. */
const yearsBack = 100
const yearsAhead = 20

/** A field for a date: a calendar on a computer, the phone's own on a phone. */
export function DateInput({
  id,
  name,
  value,
  defaultValue = "",
  min,
  max,
  required,
  disabled,
  className,
  onChange,
}: {
  id: string
  name?: string
  /** Such as "2026-02-28", like everything else here. */
  value?: string
  defaultValue?: string
  min?: string
  max?: string
  required?: boolean
  disabled?: boolean
  className?: string
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void
}) {
  const isPhone = useMediaQuery("(max-width: 767px)")
  const [own, setOwn] = useState(defaultValue)
  const [isOpen, setIsOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const given = value ?? own
  // An address that someone changed can hold a day that doesn't exist.
  const date = toDate(toDay(given)) === given ? given : ""

  const shared = {
    name,
    type: "date",
    value: date,
    min,
    max,
    required,
    disabled,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      setOwn(event.target.value)
      onChange?.(event)
    },
  }
  if (isPhone) return <Input id={id} className={className} {...shared} />

  /** Goes through the input, so the form around it hears about the change. */
  function choose(next: string) {
    setIsOpen(false)
    if (!input.current) return
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input.current, next)
    input.current.dispatchEvent(new Event("input", { bubbles: true }))
  }

  const today = officeToday()
  const thisYear = Number(today.slice(0, 4))
  const first = min || `${thisYear - yearsBack}-01-01`
  const last = max || `${thisYear + yearsAhead}-12-31`
  const start = date || (today < first ? first : today > last ? last : today)

  return (
    <div className={cn("relative w-full", className)}>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger
          id={id}
          // A plain button with a label would hide its date from screen readers.
          role="combobox"
          disabled={disabled}
          render={
            <Button
              variant="outline"
              className={cn(
                "w-full justify-start font-normal",
                !date && "text-muted-foreground"
              )}
            />
          }
        >
          <CalendarIcon />
          {date ? formatDate(date) : "Pick a date"}
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-auto gap-0 p-0"
          // Going to another month or year does not change the form.
          onChange={(event) => event.stopPropagation()}
        >
          <Calendar
            mode="single"
            required
            buttonVariant="outline"
            captionLayout="dropdown"
            className="[--cell-size:--spacing(9)]"
            today={toDay(today)}
            // A value from before can lie outside the limits.
            startMonth={toDay(start < first ? start : first)}
            endMonth={toDay(start > last ? start : last)}
            disabled={[{ before: toDay(first) }, { after: toDay(last) }]}
            defaultMonth={toDay(start)}
            selected={date ? toDay(date) : undefined}
            onSelect={(day) => choose(toDate(day))}
          />
          {date && !required && (
            <div className="p-2 pt-0">
              <Button
                variant="outline"
                className="w-full"
                onClick={() => choose("")}
              >
                Clear
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
      {/* Keeps the value and the rules of the field for the form. */}
      <input
        ref={input}
        aria-hidden="true"
        tabIndex={-1}
        className="pointer-events-none sr-only bottom-0 left-0"
        {...shared}
      />
    </div>
  )
}
