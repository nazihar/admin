# How a day is judged

Agreed with the owner on 28 December 2026, and part of a day outside the office on 30 December. `shared/attendance.ts` holds these rules in one place, and `worker/attendance.ts` works the days out again each time from the punches, shifts, leave and approved changes. Nothing about a day is saved.

HR sets three things for each shift. The usual shift has these:

- **Start and end:** 9:00 am to 6:00 pm
- **Late limit:** 10 minutes
- **Hours for a full day:** 6

**A working day**

| What happened          | Result                              |
| ---------------------- | ----------------------------------- |
| Worked 6 hours or more | Full day                            |
| Worked less than that  | Half day                            |
| Only one punch         | Punch missing, until it's corrected |
| No punch               | Absent                              |

Hours are counted from the first punch to the last. Punches less than 5 minutes apart are one visit to the device.

**With half a day of leave**

| What happened  | Result                         |
| -------------- | ------------------------------ |
| Came to work   | Half leave, half present       |
| Only one punch | Half leave, half punch missing |
| No punch       | Half leave, half absent        |

The hours for a full day don't matter here, because there was only half a day to work.

**With part of a day outside the office**

Work from home and office visits are for a whole day, or for part of one day with a start and an end. Once a part is approved, its hours count together with those in the office. Time that is in both counts once.

| Example                            | Result                               |
| ---------------------------------- | ------------------------------------ |
| Meeting 9 to 11, office 11 to 6    | 9 hours, full day, not late          |
| Office 9 to 4, meeting 4 to 6      | 9 hours, full day                    |
| Office 9 to 1, home 4 to 8         | 8 hours, full day                    |
| Office 9 to 1, office again 3 to 6 | 9 hours, full day, no request needed |
| Meeting 9 to 11, and no punch      | 2 hours, half day                    |

- A break between two punches counts as work, however long it is. The device can't tell a private break from work outside.
- The day can start outside: someone is late if both the first punch and the first part come after the late limit. Someone whose part has started today isn't "Not in yet".
- With only one punch, the punch is still missing, unless the parts alone make a full day.
- With half a day of leave, an approved part counts like coming to work.
- A day can have several parts. If a later approved part overlaps an earlier one, it takes its place, so a wrong time can be corrected.
- An approved whole day outside the office counts more than parts of it.
- Hours beyond a full day are shown, and change nothing.

**On every day**

- **Late:** the first punch came after the start and the late limit, so after 9:10 am. It is only a mark and never changes the result. People on morning leave are never late.
- **Never absent or late:** weekends, holidays, a full day of leave, a whole day of approved work from home or field work, and people who don't use the device.
- **Months:** a half day counts as 0.5 present and 0.5 absent.
- **Today:** it is judged once a later day has punches. Until then it can show "Late" and "Not in yet", for whoever has no punch after the late limit. Someone on morning leave is never "Not in yet". This needs punches that arrive today, so a site that imports files doesn't show it.
- **Asking for a change of today:** the end can be left out, because the day isn't over. The last punch counts then.
