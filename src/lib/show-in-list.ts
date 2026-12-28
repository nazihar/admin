/** Moves only the list, never the page beside it. */
export function showInList(card: HTMLElement) {
  const list = card.closest("[data-slot=scroll-area-viewport]")
  if (!list) return card.scrollIntoView({ block: "nearest" })
  const { top, bottom } = list.getBoundingClientRect()
  const place = card.getBoundingClientRect()
  if (place.top >= top && place.bottom <= bottom) return
  const middle = (top + bottom - Math.min(place.height, bottom - top)) / 2
  list.scrollBy({ top: place.top - middle, behavior: "smooth" })
}
