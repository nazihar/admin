type Named = { code: string; fullName: string }

/** What someone is typing after an "@", right before the cursor. */
export function nameBeingTyped(
  text: string,
  cursor: number
): { start: number; search: string } | null {
  const match = /(?:^|\s)@([^@\n]{0,40})$/.exec(text.slice(0, cursor))
  if (!match) return null
  return { start: cursor - match[1].length - 1, search: match[1] }
}

/** The people whose name could follow, at most five. */
export function findNamed<T extends Named>(people: T[], search: string): T[] {
  const wanted = search.toLowerCase()
  return people
    .filter(({ fullName }) => {
      const name = fullName.toLowerCase()
      return name.startsWith(wanted) || name.includes(` ${wanted}`)
    })
    .slice(0, 5)
}

/**
 * The employee IDs of everyone a text names with "@". When two people have the
 * same name, it is the one that was chosen from the list, or else both.
 */
export function mentionsIn(
  text: string,
  people: Named[],
  chosen: string[]
): string[] {
  // Longer names first, so that they don't also count as a shorter one.
  const names = [...new Set(people.map(({ fullName }) => fullName))].sort(
    (one, other) => other.length - one.length
  )
  let rest = text
  return names.flatMap((name) => {
    // Only where the name ends, so "@Abdul Karimov" isn't Abdul Karim.
    const pattern = new RegExp(
      `@${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`,
      "giu"
    )
    const without = rest.replace(pattern, " ")
    if (without === rest) return []
    rest = without
    const codes = people
      .filter(({ fullName }) => fullName === name)
      .map(({ code }) => code)
    const picked = codes.filter((code) => chosen.includes(code))
    return picked.length > 0 ? picked : codes
  })
}
