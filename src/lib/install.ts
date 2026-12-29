import { useSyncExternalStore } from "react"

/** Chrome's own event. Other browsers don't have it, nor do their types. */
type InstallEvent = Event & {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>
}

const closedKey = "install-offer"

/** The browser gives this when the tool can be installed and isn't yet. */
let offer: InstallEvent | null = null
let isClosed = localStorage.getItem(closedKey) === "closed"
const listeners = new Set<() => void>()

function change(next: InstallEvent | null) {
  offer = next
  listeners.forEach((listener) => listener())
}

/** The event comes once, and can come before the first screen is there. */
export function listenForInstall() {
  window.addEventListener("beforeinstallprompt", (event) => {
    // On a phone our own offer takes the place of the browser's.
    if (window.matchMedia("(max-width: 767px)").matches) event.preventDefault()
    change(event as InstallEvent)
  })
  window.addEventListener("appinstalled", () => change(null))
}

/** The offer doesn't come back on this phone. The menu still has it. */
export function closeInstallOffer() {
  localStorage.setItem(closedKey, "closed")
  isClosed = true
  change(offer)
}

/** Opens the browser's question. It can be asked only once per event. */
async function install() {
  const event = offer
  if (!event) return
  change(null)
  const { outcome } = await event.prompt()
  // Perhaps by accident, so only this visit goes on without the offer.
  if (outcome === "dismissed") isClosed = true
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useInstall = () => ({
  /** Null where it can't be installed, or already is. */
  install: useSyncExternalStore(subscribe, () => offer) && install,
  isOffered: useSyncExternalStore(subscribe, () => offer !== null && !isClosed),
})
