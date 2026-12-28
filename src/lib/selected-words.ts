import { joinAreas } from "@/lib/areas"
import { roundSpot } from "@/lib/memo-review"
import { mostRects, type Area } from "../../shared/memos"

export type SelectedWords = { page: number; areas: Area[] }

/**
 * Where the selected words of a PDF lie. A mark belongs to one page, so what
 * goes on to the next page is left out. Empty if there are none.
 */
export function selectedWords(
  selection: Selection | null
): SelectedWords | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null
  }
  const range = selection.getRangeAt(0)
  const layer = [...document.querySelectorAll("[data-page] .pdf-words")].find(
    (one) => range.intersectsNode(one)
  )
  const page = layer?.closest<HTMLElement>("[data-page]")
  if (!layer || !page) return null

  const edge = page.getBoundingClientRect()
  const areas: Area[] = []
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (!range.intersectsNode(node) || !node.data.trim()) continue
    const part = document.createRange()
    part.selectNodeContents(node)
    if (node === range.startContainer) part.setStart(node, range.startOffset)
    if (node === range.endContainer) part.setEnd(node, range.endOffset)
    for (const { left, top, right, bottom } of part.getClientRects()) {
      const start = roundSpot({
        x: (left - edge.left) / edge.width,
        y: (top - edge.top) / edge.height,
      })
      const end = roundSpot({
        x: (right - edge.left) / edge.width,
        y: (bottom - edge.top) / edge.height,
      })
      areas.push({
        ...start,
        width: end.x - start.x,
        height: end.y - start.y,
      })
    }
  }
  const joined = joinAreas(areas).slice(0, mostRects)
  return joined.length > 0
    ? { page: Number(page.dataset.page), areas: joined }
    : null
}
