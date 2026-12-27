import { CheckIcon, CirclePlusIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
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
                    {option.badgeClassName ? (
                      <Badge className={option.badgeClassName}>
                        {option.label}
                      </Badge>
                    ) : (
                      option.label
                    )}
                    <span className="ml-auto font-mono text-xs text-muted-foreground">
                      {option.count}
                    </span>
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
