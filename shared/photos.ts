/** Photos are made this small in the browser, before they are sent. */
export const photoSide = 256
export const largestPhoto = 100_000

/** For each employee ID with a photo, which photo. A new photo gets a new one. */
export type Photos = Record<string, string>
