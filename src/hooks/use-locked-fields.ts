import { useLayoutEffect, type RefObject } from "react"

/**
 * While a button waits for the server, nobody can change the rest of its form.
 * The fields look the same, and what stands next to the button, such as Cancel,
 * still works. Whoever was typing is back in their field after that, except on
 * a phone, where its keyboard would come up again.
 */
export function useLockedFields(
  button: RefObject<HTMLElement | null>,
  isLocked: boolean
) {
  useLayoutEffect(() => {
    const form = isLocked && button.current?.closest("form")
    if (!form) return
    const before = document.activeElement
    const self = button.current
    const locked: Element[] = []
    for (let part: Element | null = self; part && part !== form;) {
      for (const beside of part.parentElement?.children ?? []) {
        const isField = beside.matches("[data-field], :has([data-field])")
        // In a small form, the fields stand next to the button too.
        if (beside !== part && (part !== self || isField)) locked.push(beside)
      }
      part = part.parentElement
    }
    for (const one of locked) one.setAttribute("inert", "")
    const isInside = locked.some((one) => one.contains(before))
    if (isInside) self?.focus({ preventScroll: true })

    return () => {
      for (const one of locked) one.removeAttribute("inert")
      const isPhone = window.matchMedia("(pointer: coarse)").matches
      // They may have gone to another button meanwhile, such as Cancel.
      const now = document.activeElement
      const hasMoved = now !== self && now?.matches("button, a, input")
      if (!isInside || isPhone || hasMoved) return
      if (!(before instanceof HTMLElement)) return
      // React first puts the focus back to where it was before its change.
      queueMicrotask(() => before.focus({ preventScroll: true }))
    }
  }, [button, isLocked])
}
