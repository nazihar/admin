import { dateHelp, type ImportColumn } from "./import-file"

export const holidayColumns: ImportColumn[] = [
  {
    field: "name",
    header: "Name",
    required: true,
    kind: "text",
    help: "Name of the holiday",
  },
  {
    field: "startsOn",
    header: "First day",
    required: true,
    kind: "date",
    help: dateHelp,
  },
  {
    field: "endsOn",
    header: "Last day",
    kind: "date",
    help: "Empty for a single day. At most 14 days with the first",
  },
]

export const holidayProblemWords = {
  taken: "or a day after it is already a holiday",
  repeated: "or a day after it is in the file twice",
}
