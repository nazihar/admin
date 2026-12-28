import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react"

import { markAt } from "@/lib/memo-review"
import type { MemoMark } from "../../shared/memos"

/**
 * Makes the highlights and drawings of a page something to click. They lie
 * under the pointer without catching it, so people can still select the words
 * in them. Gives the one that the mouse is on.
 */
export function useMarkUnderPointer(
  /** Anything that lies right on the page. */
  inside: RefObject<HTMLElement | null>,
  marks: MemoMark[],
  isOn: boolean,
  onOpen: (mark: MemoMark) => void
): string | null {
  const [hovered, setHovered] = useState<string | null>(null)
  const latest = useRef({ marks, onOpen })
  useLayoutEffect(() => {
    latest.current = { marks, onOpen }
  })

  useEffect(() => {
    const page = inside.current?.parentElement
    if (!isOn || !page) return

    const find = ({ target, clientX, clientY }: MouseEvent, reach: number) => {
      // The numbers and the buttons on the page have their own job.
      if (target instanceof Element && target.closest("button")) return
      const { left, top, width, height } = page.getBoundingClientRect()
      const spot = {
        x: (clientX - left) / width,
        y: (clientY - top) / height,
      }
      return markAt(latest.current.marks, spot, { width, height, reach })
    }
    const show = (mark: MemoMark | undefined) => {
      page.toggleAttribute("data-on-mark", mark !== undefined)
      setHovered(mark?.id ?? null)
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return
      // With the button down, someone selects words.
      show(event.buttons === 0 ? find(event, 6) : undefined)
    }
    const leave = () => show(undefined)
    const click = (event: MouseEvent) => {
      if (window.getSelection()?.isCollapsed === false) return
      const isFinger = window.matchMedia("(pointer: coarse)").matches
      const mark = find(event, isFinger ? 14 : 6)
      if (!mark) return
      // Otherwise the page would take it for a click on an empty place.
      event.preventDefault()
      latest.current.onOpen(mark)
    }
    page.addEventListener("pointermove", move)
    page.addEventListener("pointerleave", leave)
    page.addEventListener("click", click)
    return () => {
      page.removeEventListener("pointermove", move)
      page.removeEventListener("pointerleave", leave)
      page.removeEventListener("click", click)
      show(undefined)
    }
  }, [inside, isOn])

  return hovered
}
