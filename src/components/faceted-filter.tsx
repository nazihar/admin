import { createContext, use, useState } from "react"
import { CheckIcon, CirclePlusIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"

type Option = {
  value: string
  label: string
  /** How many rows the option would show, when that is known. */
  count?: number
  /** Colors for the badge, when the option has its own. */
  badgeClassName?: string
}

/** A phone shows all filters of a list at once, in one drawer. */
export const InFilterDrawer = createContext(false)

/** A longer list of choices needs a search there. */
const mostWithoutSearch = 8

/**
 * The filter from shadcn/ui's Tasks table example. One or two choices show as
 * badges, on phones too. From the third on, it says how many are selected.
 */
export function FacetedFilter({
  title,
  options,
  selected,
  onChange,
}: {
  title: string
  options: Option[]
  selected: string[]
  onChange: (selected: string[]) => void
}) {
  const chosen = options.filter((option) => selected.includes(option.value))

  function toggle(value: string) {
    onChange(
      selected.includes(value)
        ? selected.filter((other) => other !== value)
        : [...selected, value]
    )
  }

  if (use(InFilterDrawer)) {
    return (
      <CheckList
        title={title}
        options={options}
        selected={selected}
        toggle={toggle}
      />
    )
  }

  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="outline" className="border-dashed" />}
      >
        <CirclePlusIcon />
        {title}
        {chosen.length > 0 && (
          <>
            <Separator orientation="vertical" className="mx-1 my-auto h-4" />
            {chosen.length > 2 ? (
              <Badge variant="outline" className="bg-background">
                {chosen.length} selected
              </Badge>
            ) : (
              chosen.map((option) => (
                <Badge
                  key={option.value}
                  variant="outline"
                  className={cn(
                    "max-w-24 bg-background sm:max-w-40",
                    option.badgeClassName
                  )}
                >
                  <span className="truncate">{option.label}</span>
                </Badge>
              ))
            )}
          </>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-56 p-0" align="start">
        <Command>
          <CommandInput placeholder={title} aria-label={title} />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => {
                const isSelected = selected.includes(option.value)
                return (
                  <CommandItem
                    key={option.value}
                    value={option.label}
                    aria-checked={isSelected}
                    // The box on the left replaces the standard check mark.
                    className="[&>svg:last-child]:hidden"
                    onSelect={() => toggle(option.value)}
                  >
                    <span
                      className={cn(
                        "flex size-4 items-center justify-center rounded-[4px] border",
                        isSelected
                          ? "border-primary bg-primary"
                          : "border-input [&_svg]:invisible"
                      )}
                    >
                      <CheckIcon className="size-3.5 text-primary-foreground!" />
                    </span>
                    <OptionWords option={option} />
                  </CommandItem>
                )
              })}
            </CommandGroup>
            {chosen.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    className="justify-center [&>svg:last-child]:hidden"
                    onSelect={() => onChange([])}
                  >
                    Clear filters
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** The option as both screen sizes show it: its badge or name, and the count. */
const OptionWords = ({ option }: { option: Option }) => (
  <>
    {option.badgeClassName ? (
      <Badge className={option.badgeClassName}>{option.label}</Badge>
    ) : (
      option.label
    )}
    <span className="ml-auto font-mono text-xs text-muted-foreground">
      {option.count}
    </span>
  </>
)

/** All choices at once, for the drawer of a phone. */
function CheckList({
  title,
  options,
  selected,
  toggle,
}: {
  title: string
  options: Option[]
  selected: string[]
  toggle: (value: string) => void
}) {
  const [words, setWords] = useState("")
  const found = options.filter(({ label }) =>
    label.toLowerCase().includes(words.trim().toLowerCase())
  )

  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {options.length > mostWithoutSearch && (
        <Input
          type="search"
          aria-label={title}
          placeholder={title}
          className="h-11"
          value={words}
          onChange={(event) => setWords(event.target.value)}
        />
      )}
      <div className="max-h-72 overflow-y-auto rounded-xl border p-1">
        {found.map((option) => (
          <label
            key={option.value}
            className="flex min-h-10 items-center gap-2 px-2 text-sm"
          >
            <Checkbox
              checked={selected.includes(option.value)}
              onCheckedChange={() => toggle(option.value)}
            />
            <OptionWords option={option} />
          </label>
        ))}
        {found.length === 0 && (
          <p className="py-6 text-center text-sm">No results found.</p>
        )}
      </div>
    </section>
  )
}
