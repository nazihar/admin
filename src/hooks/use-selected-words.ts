import { useEffect, useState } from "react"

import { selectedWords, type SelectedWords } from "@/lib/selected-words"

/**
 * The words on a page that someone has selected, with a mouse or by holding a
 * finger on them. It waits until they let go, so nothing jumps meanwhile.
 */
export function useSelectedWords(isOn: boolean) {
  const [words, setWords] = useState<SelectedWords | null>(null)

  useEffect(() => {
    if (!isOn) return
    let timer: number | undefined
    let isPressed = false
    const readSoon = () => {
      window.clearTimeout(timer)
      if (isPressed) return
      timer = window.setTimeout(
        () => setWords(selectedWords(window.getSelection())),
        150
      )
    }
    const press = (event: PointerEvent) => {
      // A finger moves the ends of a selection without any such event.
      isPressed = event.pointerType === "mouse"
      window.clearTimeout(timer)
    }
    const letGo = () => {
      isPressed = false
      readSoon()
    }
    document.addEventListener("selectionchange", readSoon)
    document.addEventListener("pointerdown", press)
    document.addEventListener("pointerup", letGo)
    document.addEventListener("pointercancel", letGo)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("selectionchange", readSoon)
      document.removeEventListener("pointerdown", press)
      document.removeEventListener("pointerup", letGo)
      document.removeEventListener("pointercancel", letGo)
      setWords(null)
    }
  }, [isOn])

  return {
    words: isOn ? words : null,
    /** Answers how to select the same words again. */
    clear: () => {
      const selection = window.getSelection()
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null
      selection?.removeAllRanges()
      setWords(null)
      return () => {
        // Not while they already select or write something else.
        if (window.getSelection()?.isCollapsed === false) return
        setWords((next) => next ?? words)
        const isWriting = document.activeElement?.matches("input, textarea")
        if (range && !isWriting) selection?.addRange(range)
      }
    },
  }
}
