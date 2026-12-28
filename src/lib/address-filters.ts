/**
 * One filter of a list, and how it stands in the address. Every list uses
 * these, so each filter has one name there, with its choices after each other,
 * such as "status=approved,refused".
 */
type Rule<Value> = {
  name: string
  /** When someone opens the page. It is left out of the address. */
  start: Value
  /** Hides nothing, as after Reset. */
  empty: Value
  read: (text: string) => Value
  write: (value: Value) => string
}
// Each filter of a list has its own kind of value.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Rules = Record<string, Rule<any>>
export type FiltersOf<List extends Rules> = {
  [Field in keyof List]: List[Field]["start"]
}

/** Words that someone types, or a date. */
export const text = (
  name: string,
  isValid: (text: string) => boolean = () => true
): Rule<string> => ({
  name,
  start: "",
  empty: "",
  read: (value) => (isValid(value) ? value : ""),
  write: (value) => value,
})

/** Says that nothing is chosen, where something is at the start. */
const nothing = "all"

// A name that someone gave, such as a department's, can have a comma in it.
const toPart = (value: string) =>
  value.replaceAll("%", "%25").replaceAll(",", "%2C")
const fromPart = (part: string) =>
  part.replaceAll("%2C", ",").replaceAll("%25", "%")

/** Any number of choices. */
export const choices = (
  name: string,
  {
    known,
    start = [],
  }: {
    /** Anything else in an address is left out. */
    known?: readonly string[]
    start?: string[]
  } = {}
): Rule<string[]> => ({
  name,
  start,
  empty: [],
  read: (value) =>
    value === "" || value === nothing
      ? []
      : value
          .split(",")
          .map(fromPart)
          .filter((one) => !known || known.includes(one)),
  write: (values) => values.map(toPart).join(",") || nothing,
})

const isSame = (one: unknown, other: unknown) =>
  Array.isArray(one) && Array.isArray(other)
    ? one.toSorted().join("\n") === other.toSorted().join("\n")
    : one === other

const each = <List extends Rules>(
  rules: List,
  valueOf: (rule: List[keyof List], field: keyof List) => unknown
) =>
  Object.fromEntries(
    Object.entries(rules).map(([field, rule]) => [
      field,
      valueOf(rule as List[keyof List], field),
    ])
  ) as FiltersOf<List>

export const startOf = <List extends Rules>(rules: List) =>
  each(rules, ({ start }) => start as unknown)
export const emptyOf = <List extends Rules>(rules: List) =>
  each(rules, ({ empty }) => empty as unknown)

export const readFilters = <List extends Rules>(
  rules: List,
  address: URLSearchParams
) =>
  each(rules, ({ name, start, read }) => {
    const value = address.get(name)
    return value === null ? (start as unknown) : (read(value) as unknown)
  })

/** What goes in the address. Null leaves a filter out, as at the start. */
export const writeFilters = <List extends Rules>(
  rules: List,
  filters: FiltersOf<List>
): Record<string, string | null> =>
  Object.fromEntries(
    Object.entries(rules).map(([field, { name, start, write }]) => {
      const value = filters[field] as unknown
      return [name, isSame(value, start) ? null : write(value)]
    })
  )

/** Whether anything is hidden. */
export const hasFilters = <List extends Rules>(
  rules: List,
  filters: FiltersOf<List>
) =>
  Object.entries(rules).some(
    ([field, { empty }]) => !isSame(filters[field], empty)
  )

/** Whether something in an address is a date, such as "2026-03-10". */
export const isDay = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text))

/** Whether every word is somewhere in what a row says. */
export function hasWords(
  search: string,
  ...texts: (string | null | undefined)[]
) {
  const text = texts.join(" ").toLowerCase()
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}

/** Whether a filter lets a value through. Without choices it lets all. */
export const allows = (chosen: string[], value: string | null | undefined) =>
  chosen.length === 0 || (value != null && chosen.includes(value))
