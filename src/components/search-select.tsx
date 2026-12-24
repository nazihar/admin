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
  /** Shown in gray after the label. */
  detail?: string
}

/** For lists that are long or can grow. Short fixed lists use Select. */
export function SearchSelect({
  id,
  options,
  placeholder,
  required,
  people = false,
}: {
  id: string
  options: Option[]
  placeholder: string
  required?: boolean
  /** The options are people, so show their avatars. */
  people?: boolean
}) {
  const [selected, setSelected] = useState<Option | null>(null)

  return (
    <Combobox
      items={options}
      value={selected}
      onValueChange={setSelected}
      name={id}
      required={required}
    >
      <ComboboxInput id={id} placeholder={placeholder} className="w-full">
        {people && selected && (
          <InputGroupAddon>
            <PersonAvatar name={selected.label} size="sm" />
          </InputGroupAddon>
        )}
      </ComboboxInput>
      <ComboboxContent>
        <ComboboxEmpty>No results found.</ComboboxEmpty>
        <ComboboxList>
          {(option: Option) => (
            <ComboboxItem key={option.value} value={option}>
              {people ? <PersonName name={option.label} /> : option.label}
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
