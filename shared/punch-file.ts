import { isRealTime, type Punch } from "./punches"

// The number, the date and the time come first on each line. What follows
// differs between devices, and isn't needed.
const line =
  /^\W*([0-9A-Za-z]{1,24})[\s,;]+(20\d{2}-\d{2}-\d{2})[ T,;\t]+(\d{2}:\d{2}:\d{2})/

/** Reads what an attendance device sends, or saves on a USB stick. */
export function readPunches(text: string, today: string) {
  const punches: Punch[] = []
  let unreadable = 0
  for (const row of text.split(/\r?\n/)) {
    if (row.trim() === "") continue
    const [, number, date, time] = line.exec(row) ?? []
    const at = `${date} ${time}`
    // A device with a wrong clock can write days that haven't come yet.
    if (number && date <= today && isRealTime(at)) punches.push([number, at])
    else unreadable++
  }
  return { punches, unreadable }
}
