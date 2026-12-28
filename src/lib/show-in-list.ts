/** The part of the side that scrolls, around something in it. */
export const listAround = (inside: Element) =>
  inside.closest<HTMLElement>("[data-slot=scroll-area-viewport]")

/** Moves only the list, never the page beside it. */
export function showInList(card: HTMLElement) {
  const list = listAround(card)
  if (!list) return card.scrollIntoView({ block: "nearest" })
  const { top, bottom } = list.getBoundingClientRect()
  const place = card.getBoundingClientRect()
  if (place.top >= top && place.bottom <= bottom) return
  const middle = (top + bottom - Math.min(place.height, bottom - top)) / 2
  list.scrollBy({ top: place.top - middle, behavior: "smooth" })
}
