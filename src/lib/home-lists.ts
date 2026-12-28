/** The home page is a summary, so Urgent starts with no more than this. */
export const shownUrgent = 5
/** And the cards at the bottom have no more than this. */
export const shownOnHome = 3

/** Lists without a page of their own. All of one opens in a drawer. */
export const homeLists = {
  joining: "Joining and leaving soon",
  warranties: "Warranties that end soon",
  dates: "Upcoming dates",
  missing: "Records with missing details",
} as const
export type HomeList = keyof typeof homeLists

export const homeListPath = (list: HomeList) => `/home/${list}`
