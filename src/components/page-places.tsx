import { createContext } from "react"

/**
 * Where a page puts what belongs to it outside its own content: its name in
 * the top bar, and on a phone also its rarer buttons there, and the main ones
 * at the bottom of the screen.
 */
export const PagePlaces = createContext<{
  title: HTMLElement | null
  more: HTMLElement | null
  bottom: HTMLElement | null
}>({ title: null, more: null, bottom: null })
