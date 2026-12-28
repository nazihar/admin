# How a day is judged

Agreed with the owner on 28 December 2026. `shared/attendance.ts` holds these rules in one place, and `worker/attendance.ts` works the days out again each time from the punches, shifts, leave and approved changes. Nothing about a day is saved.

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

- **Late:** the first punch came after the start and the late limit, so after 9:10 am. It is only a mark and never changes the result. People on morning leave are never late.
- **Never absent or late:** weekends, holidays, a full day of leave, approved work from home or field work, and people who don't use the device.
- **Months:** a half day counts as 0.5 present and 0.5 absent.
- **Today:** it is judged once a later day has punches. Until then it can show "Late" and "Not in yet", for whoever has no punch after the late limit. Someone on morning leave is never "Not in yet". This needs punches that arrive today, so a site that imports files doesn't show it.
- **Asking for a change of today:** the end can be left out, because the day isn't over. The last punch counts then.
