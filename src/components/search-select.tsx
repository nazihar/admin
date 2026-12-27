import { useState } from "react"

import { PersonAvatar, PersonName } from "@/components/person"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { InputGroupAddon } from "@/components/ui/input-group"

type Option = {
  value: string
  label: string
  /** Shown in gray after the label. For people, their employee ID. */
  detail?: string
}

/** For lists that are long or can grow. Short fixed lists use Select. */
export function SearchSelect({
  id,
  options,
  placeholder,
  required,
  people = false,
  defaultValue,
  onChange,
}: {
  id: string
  options: Option[]
  placeholder: string
  required?: boolean
  /** Show avatars, for the options with an employee ID. */
  people?: boolean
  /** The value of the option that is chosen at the start. */
  defaultValue?: string | null
  onChange?: (value: string | null) => void
}) {
  const [selected, setSelected] = useState<Option | null>(
    () => options.find(({ value }) => value === defaultValue) ?? null
  )

  return (
    <Combobox
      items={options}
      value={selected}
      onValueChange={(option) => {
        setSelected(option)
        onChange?.(option?.value ?? null)
      }}
      name={id}
      required={required}
    >
      <ComboboxInput id={id} placeholder={placeholder} className="w-full">
        {people && selected?.detail && (
          <InputGroupAddon>
            <PersonAvatar
              name={selected.label}
              code={selected.detail}
              size="sm"
            />
          </InputGroupAddon>
        )}
      </ComboboxInput>
      <ComboboxContent>
        <ComboboxEmpty>No results found.</ComboboxEmpty>
        <ComboboxList>
          {(option: Option) => (
            <ComboboxItem key={option.value} value={option}>
              {people && option.detail ? (
                <PersonName name={option.label} code={option.detail} />
              ) : (
                option.label
              )}
              {option.detail && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {option.detail}
                </span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
