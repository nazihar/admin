import type { Page } from "@playwright/test"

/**
 * Holds what the page saves, so a test can see what it shows meanwhile. Then
 * the connection is lost.
 */
export async function holdSaving(page: Page, url: string, method = "POST") {
  let lose = () => {}
  const isLost = new Promise<void>((resolve) => (lose = resolve))
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback()
    await isLost
    await route.abort()
  })
  return { lose, reconnect: () => page.unroute(url) }
}
