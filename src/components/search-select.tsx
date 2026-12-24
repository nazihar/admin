import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"

/** For lists that are long or can grow. Short fixed lists use Select. */
export function SearchSelect({
  id,
  options,
  placeholder,
  required,
}: {
  id: string
  options: string[]
  placeholder: string
  required?: boolean
}) {
  return (
    <Combobox items={options} name={id} required={required}>
      <ComboboxInput id={id} placeholder={placeholder} className="w-full" />
      <ComboboxContent>
        <ComboboxEmpty>No results found.</ComboboxEmpty>
        <ComboboxList>
          {(option: string) => (
            <ComboboxItem key={option} value={option}>
              {option}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
