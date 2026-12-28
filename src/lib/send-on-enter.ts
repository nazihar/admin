import type { KeyboardEvent } from "react"

/**
 * Sends the form of a comment with Enter, as in a chat. Shift and Enter starts
 * a new line. Phones have no such key, so there Enter always starts a new line.
 */
export function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== "Enter" || event.shiftKey) return
  // Enter also ends a word that a keyboard still puts together, as in Bangla.
  // Safari has ended it by then, and only tells it by the old key code.
  if (event.nativeEvent.isComposing || event.keyCode === 229) return
  if (window.matchMedia("(pointer: coarse)").matches) return
  event.preventDefault()
  // Not while the key is held down, which would send the next one too.
  if (!event.repeat) event.currentTarget.form?.requestSubmit()
}
