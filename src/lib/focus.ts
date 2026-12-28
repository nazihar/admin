/**
 * For the ref of a field that someone wants to write in right away. The page
 * stays where it is, because they look at something on it meanwhile.
 */
export const focusInPlace = (field: HTMLElement | null) =>
  field?.focus({ preventScroll: true })
