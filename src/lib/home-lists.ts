/** The home page is a summary, so its cards show no more than this. */
export const shownOnHome = 5

/** Lists without a page of their own. All of one opens in a drawer. */
export const homeLists = {
  joining: "Joining and leaving soon",
  warranties: "Warranties that end soon",
  dates: "Upcoming dates",
  missing: "Records with missing details",
} as const
export type HomeList = keyof typeof homeLists

export const homeListPath = (list: HomeList) => `/home/${list}`
