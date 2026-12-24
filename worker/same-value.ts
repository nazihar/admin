/** Text that is equal for equal values, whatever the order of the keys. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).sort().join()}]`
  if (value !== null && typeof value === "object") {
    const parts = Object.entries(value)
      .sort(([one], [other]) => (one < other ? -1 : 1))
      .map(([key, part]) => `${JSON.stringify(key)}:${canonical(part)}`)
    return `{${parts.join()}}`
  }
  return JSON.stringify(value ?? null)
}

/**
 * Compares values of a record. The database keeps the keys of saved lists in
 * another order, and the order of the entries has no meaning.
 */
export const isSameValue = (one: unknown, other: unknown) =>
  canonical(one) === canonical(other)
