import { PersonName } from "@/components/person"
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox"
import type { PersonLink } from "../../shared/employees"

/** Chooses any number of people. */
export function PeopleSelect({
  id,
  people,
  selected,
  onChange,
}: {
  id: string
  people: PersonLink[]
  selected: PersonLink[]
  onChange: (selected: PersonLink[]) => void
}) {
  const anchor = useComboboxAnchor()

  return (
    <Combobox
      multiple
      autoHighlight
      items={people}
      value={selected}
      onValueChange={onChange}
      itemToStringLabel={({ fullName }: PersonLink) => fullName}
      isItemEqualToValue={(one: PersonLink, other: PersonLink) =>
        one.code === other.code
      }
    >
      <ComboboxChips ref={anchor}>
        <ComboboxValue>
          {(chosen: PersonLink[]) => (
            <>
              {chosen.map(({ code, fullName }) => (
                <ComboboxChip key={code} aria-label={fullName}>
                  {fullName}
                </ComboboxChip>
              ))}
              <ComboboxChipsInput
                id={id}
                placeholder={chosen.length === 0 ? "Search employees" : ""}
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>No results found.</ComboboxEmpty>
        <ComboboxList>
          {(person: PersonLink) => (
            <ComboboxItem key={person.code} value={person}>
              <PersonName name={person.fullName} code={person.code} />
              <span className="shrink-0 text-xs text-muted-foreground">
                {person.code}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
