import type { TaskEventKind, TaskPriority, TaskStatus } from "../shared/tasks"
import type {
  OfficeEvent,
  OfficeKind,
  OfficeStatus,
} from "../shared/office-requests"
import type { employmentTypeEnum } from "./schema"

type EmploymentType = (typeof employmentTypeEnum.enumValues)[number]

export type MorePerson = {
  name: string
  department: string
  designation: string
  /** The number of one of the first made-up people. See db/sample-data.ts. */
  manager: number
  /** A date, or the days from today for someone who joins about now. */
  joined: string | number
  type?: EmploymentType
  location?: string
  /** On probation until this many days from today. Otherwise confirmed. */
  probationEndsIn?: number
  contractEndsIn?: number
  /** They have resigned, and their last day is this many days from today. */
  leavesIn?: number
  /** Works without the attendance device. */
  noDevice?: true
  earlyShift?: true
  noLogin?: true
}

/** More made-up people for the test site. Never add a real one. */
export const morePeople: MorePerson[] = [
  {
    name: "Imran Mockname",
    department: "IT",
    designation: "Software Engineer",
    manager: 5,
    joined: "2023-03-05",
  },
  {
    name: "Jui Testdata",
    department: "HR",
    designation: "HR Executive",
    manager: 1,
    joined: "2024-02-04",
  },
  {
    name: "Kamal Inventedperson",
    department: "Sales",
    designation: "Sales Executive",
    manager: 8,
    joined: "2022-08-01",
    location: "Chattogram office",
  },
  {
    name: "Lubna Fictional",
    department: "Accounts",
    designation: "Accountant",
    manager: 1,
    joined: "2021-11-14",
  },
  {
    name: "Mahin Sampleton",
    department: "Operations",
    designation: "Store Keeper",
    manager: 5,
    joined: "2020-01-12",
    earlyShift: true,
  },
  {
    name: "Nasrin Notreal",
    department: "Administration",
    designation: "Receptionist",
    manager: 1,
    joined: "2024-07-07",
    earlyShift: true,
  },
  {
    name: "Omar Exampleson",
    department: "Sales",
    designation: "Sales Executive",
    manager: 8,
    joined: "2023-06-04",
    leavesIn: 12,
  },
  {
    name: "Parvin Madeup",
    department: "IT",
    designation: "Support Engineer",
    manager: 5,
    joined: "2025-04-06",
    type: "contract",
    contractEndsIn: 19,
  },
  {
    name: "Quazi Newperson",
    department: "Administration",
    designation: "Office Assistant",
    manager: 1,
    joined: 7,
    noLogin: true,
  },
  {
    name: "Rima Placeholder",
    department: "Accounts",
    designation: "Junior Accountant",
    manager: 1,
    joined: -20,
    probationEndsIn: 160,
  },
  {
    name: "Sohel Pretend",
    department: "Sales",
    designation: "Sales Executive",
    manager: 8,
    joined: 11,
    noLogin: true,
  },
  {
    name: "Tania Dummy",
    department: "Sales",
    designation: "Sales Coordinator",
    manager: 8,
    joined: "2022-02-13",
    location: "Chattogram office",
  },
  {
    name: "Uzzal Imaginary",
    department: "Operations",
    designation: "Driver",
    manager: 5,
    joined: "2019-09-01",
    noDevice: true,
    noLogin: true,
  },
  {
    name: "Wasim Demoson",
    department: "IT",
    designation: "Software Engineer",
    manager: 5,
    joined: -170,
    probationEndsIn: 11,
  },
  {
    name: "Yasmin Specimen",
    department: "Administration",
    designation: "Administration Officer",
    manager: 1,
    joined: "2021-05-02",
  },
  {
    name: "Zahid Testperson",
    department: "Operations",
    designation: "Intern",
    manager: 5,
    joined: -75,
    type: "intern",
    contractEndsIn: 45,
  },
]

export type Outcome =
  | "approved"
  | "refused"
  | "withdrawn"
  | "cancelled"
  | "entered"
  /** Waits for the manager, or for HR after the manager's approval. */
  | "waits"

type SampleRequest = {
  /** A number of the first made-up people, or the name of another one. */
  who: number | string
  /** The first working day, counted from today. Below zero is in the past. */
  from: number
  /** Working days. */
  days?: number
  outcome: Outcome
  note?: string
}

export type SampleLeave = SampleRequest & {
  type: "Casual leave" | "Sick leave" | "Annual leave" | "Leave without pay"
  half?: "morning" | "afternoon"
}

// Number 1 is the owner's own login on the test site, so it gets some of each.
// Requests wait only for that login. Ones that wait for another manager would
// become late, and then the owner gets a real email about them.
export const sampleLeave: SampleLeave[] = [
  { who: 1, type: "Casual leave", from: -24, days: 2, outcome: "approved" },
  {
    who: 1,
    type: "Sick leave",
    from: -11,
    outcome: "approved",
    note: "Fever",
  },
  {
    who: 1,
    type: "Casual leave",
    from: -5,
    half: "afternoon",
    outcome: "approved",
    note: "Bank work",
  },
  { who: 1, type: "Casual leave", from: 9, days: 2, outcome: "waits" },
  { who: 1, type: "Annual leave", from: 30, days: 5, outcome: "withdrawn" },
  { who: 2, type: "Casual leave", from: -15, days: 1, outcome: "approved" },
  {
    who: 2,
    type: "Annual leave",
    from: 6,
    days: 4,
    outcome: "waits",
    note: "Family visit to Sylhet",
  },
  { who: 3, type: "Sick leave", from: -8, days: 2, outcome: "approved" },
  { who: 3, type: "Casual leave", from: 5, outcome: "waits" },
  { who: 4, type: "Casual leave", from: -19, days: 2, outcome: "approved" },
  { who: 4, type: "Annual leave", from: 12, days: 5, outcome: "approved" },
  { who: 5, type: "Casual leave", from: -21, outcome: "cancelled" },
  { who: 5, type: "Casual leave", from: 14, days: 2, outcome: "approved" },
  { who: 6, type: "Sick leave", from: -13, outcome: "approved" },
  { who: 8, type: "Annual leave", from: 8, days: 3, outcome: "waits" },
  {
    who: "Imran Mockname",
    type: "Annual leave",
    from: -2,
    days: 5,
    outcome: "approved",
  },
  {
    who: "Jui Testdata",
    type: "Casual leave",
    from: 4,
    half: "morning",
    outcome: "waits",
    note: "Doctor's appointment",
  },
  {
    who: "Kamal Inventedperson",
    type: "Casual leave",
    from: 3,
    days: 2,
    outcome: "waits",
  },
  {
    who: "Lubna Fictional",
    type: "Sick leave",
    from: -1,
    days: 3,
    outcome: "entered",
    note: "She called in the morning",
  },
  {
    who: "Lubna Fictional",
    type: "Annual leave",
    from: 20,
    days: 8,
    outcome: "approved",
  },
  {
    who: "Mahin Sampleton",
    type: "Annual leave",
    from: -28,
    days: 4,
    outcome: "approved",
  },
  {
    who: "Nasrin Notreal",
    type: "Casual leave",
    from: 2,
    outcome: "approved",
  },
  {
    who: "Omar Exampleson",
    type: "Annual leave",
    from: 4,
    days: 5,
    outcome: "refused",
    note: "Before my last day",
  },
  {
    who: "Tania Dummy",
    type: "Casual leave",
    from: 6,
    days: 2,
    outcome: "approved",
  },
  {
    who: "Parvin Madeup",
    type: "Leave without pay",
    from: -17,
    outcome: "approved",
  },
  {
    who: "Yasmin Specimen",
    type: "Annual leave",
    from: 15,
    days: 6,
    outcome: "waits",
  },
]

export type SampleCorrection = SampleRequest & {
  kind: "times" | "home" | "visit"
  note: string
}

export const sampleCorrections: SampleCorrection[] = [
  {
    who: 1,
    kind: "times",
    from: -9,
    outcome: "approved",
    note: "Forgot to punch when I left",
  },
  {
    who: 1,
    kind: "home",
    from: -3,
    outcome: "waits",
    note: "Worked on the salary sheet from home",
  },
  {
    who: 2,
    kind: "times",
    from: -4,
    outcome: "waits",
    note: "The device did not read my finger",
  },
  {
    who: 4,
    kind: "visit",
    from: -7,
    days: 2,
    outcome: "approved",
    note: "Visits to clients in Gazipur",
  },
  {
    who: 8,
    kind: "visit",
    from: 1,
    days: 2,
    outcome: "waits",
    note: "Meeting dealers in Khulna",
  },
  {
    who: "Imran Mockname",
    kind: "home",
    from: -12,
    days: 2,
    outcome: "approved",
    note: "Waiting for the electrician",
  },
  {
    who: "Wasim Demoson",
    kind: "times",
    from: -6,
    outcome: "waits",
    note: "Forgot to punch in the evening",
  },
  {
    who: "Tania Dummy",
    kind: "home",
    from: -10,
    outcome: "refused",
    note: "Heavy rain",
  },
  {
    who: "Yasmin Specimen",
    kind: "times",
    from: -14,
    outcome: "entered",
    note: "Electricity was off, so the device did not work",
  },
]

export const sampleEquipment: {
  type: string
  name: string
  tag: string
  serial?: string
  /** Who has it, and who had it before. */
  holder?: number | string
  before?: number | string
  note?: string
  broken?: true
}[] = [
  {
    type: "Laptop",
    name: "Dell Latitude 5440",
    tag: "SAMPLE-LT-01",
    serial: "SAMPLE0001",
    holder: 1,
  },
  { type: "Phone", name: "Samsung Galaxy A15", tag: "SAMPLE-PH-01", holder: 1 },
  {
    type: "Laptop",
    name: "Lenovo ThinkPad E14",
    tag: "SAMPLE-LT-02",
    serial: "SAMPLE0002",
    holder: "Imran Mockname",
    before: 7,
  },
  {
    type: "Laptop",
    name: "HP ProBook 450",
    tag: "SAMPLE-LT-03",
    serial: "SAMPLE0003",
    holder: "Omar Exampleson",
  },
  {
    type: "Laptop",
    name: "Dell Latitude 5440",
    tag: "SAMPLE-LT-04",
    serial: "SAMPLE0004",
    note: "Ready for a new person",
  },
  {
    type: "Laptop",
    name: "HP ProBook 440",
    tag: "SAMPLE-LT-05",
    serial: "SAMPLE0005",
    before: "Tania Dummy",
    note: "The screen is broken",
    broken: true,
  },
  {
    type: "Desktop computer",
    name: "Dell OptiPlex 3000",
    tag: "SAMPLE-PC-01",
    holder: 2,
  },
  {
    type: "Desktop computer",
    name: "Dell OptiPlex 3000",
    tag: "SAMPLE-PC-02",
    holder: "Lubna Fictional",
  },
  {
    type: "Monitor",
    name: "LG 24 inch",
    tag: "SAMPLE-MN-01",
    holder: "Wasim Demoson",
  },
  { type: "Monitor", name: "LG 24 inch", tag: "SAMPLE-MN-02" },
  {
    type: "SIM card",
    name: "Grameenphone SIM",
    tag: "SAMPLE-SIM-01",
    holder: 8,
  },
  {
    type: "SIM card",
    name: "Robi SIM",
    tag: "SAMPLE-SIM-02",
    holder: "Omar Exampleson",
  },
  {
    type: "Key",
    name: "Main door key",
    tag: "SAMPLE-KEY-01",
    holder: "Nasrin Notreal",
  },
  {
    type: "Key",
    name: "Store room key",
    tag: "SAMPLE-KEY-02",
    holder: "Mahin Sampleton",
  },
]

/** What was not on the list yet when the first equipment was added. */
export const sampleSharedEquipment: {
  type: string
  name: string
  tag: string
  location: string
  price: number
  /** Days from the day it is added, like the days of the repairs. */
  bought: number
  warrantyEnds: number
  repair: {
    problem: string
    started: number
    ended?: number
    work?: string
    cost?: number
  }
}[] = [
  {
    type: "Printer",
    name: "HP LaserJet M404",
    tag: "SAMPLE-PR-01",
    location: "2nd floor, next to Accounts",
    price: 38000,
    bought: -345,
    warrantyEnds: 20,
    repair: {
      problem: "Paper gets stuck",
      started: -50,
      ended: -46,
      work: "New rollers",
      cost: 2500,
    },
  },
  {
    type: "Air conditioner",
    name: "General 1.5 ton",
    tag: "SAMPLE-AC-01",
    location: "Meeting room",
    price: 72000,
    bought: -700,
    warrantyEnds: 395,
    repair: { problem: "It drips water", started: -2 },
  },
]

type OfficeStep = {
  /** "it" is the owner. */
  by: "it" | "asker" | "manager"
  kind: OfficeEvent["kind"]
  message?: string
  /** Days before the day it is added. */
  daysAgo: number
}
export const sampleOfficeRequests: {
  who: number | string
  kind: OfficeKind
  subject: string
  details?: string
  /** The sticker number of what they have. */
  tag?: string
  status: OfficeStatus
  sent: number
  steps?: OfficeStep[]
}[] = [
  {
    who: 2,
    kind: "equipment",
    subject: "A second monitor",
    details: "I compare long lists all day.",
    status: "pending",
    sent: 1,
  },
  {
    who: "Mahin Sampleton",
    kind: "equipment",
    subject: "A laptop for field work",
    details: "I visit clients three days a week.",
    status: "new",
    sent: 3,
    steps: [{ by: "manager", kind: "approved", daysAgo: 2 }],
  },
  {
    who: "Imran Mockname",
    kind: "repair",
    subject: "The keyboard misses letters",
    tag: "SAMPLE-LT-02",
    status: "new",
    sent: 1,
  },
  {
    who: "Tania Dummy",
    kind: "it_help",
    subject: "I can't open the shared drive",
    status: "in_progress",
    sent: 2,
    steps: [
      { by: "it", kind: "started", daysAgo: 1 },
      {
        by: "it",
        kind: "message",
        message: "Does it also happen on another computer?",
        daysAgo: 1,
      },
      {
        by: "asker",
        kind: "message",
        message: "Yes, on both.",
        daysAgo: 0,
      },
    ],
  },
  {
    who: 8,
    kind: "stationery",
    subject: "Two boxes of A4 paper",
    status: "done",
    sent: 9,
    steps: [
      {
        by: "it",
        kind: "done",
        message: "They are in the store room.",
        daysAgo: 8,
      },
    ],
  },
  {
    who: "Wasim Demoson",
    kind: "other",
    subject: "A coffee machine for our floor",
    status: "refused",
    sent: 12,
    steps: [
      {
        by: "it",
        kind: "refused",
        message: "There is one on the 2nd floor that everyone can use.",
        daysAgo: 10,
      },
    ],
  },
  {
    who: 1,
    kind: "it_help",
    subject: "The projector shows no picture",
    status: "in_progress",
    sent: 1,
    steps: [{ by: "it", kind: "started", daysAgo: 0 }],
  },
]

/** Days are counted from the day they are added. */
export const sampleNotices: {
  title: string
  body: string
  written: number
  shownUntil: number
}[] = [
  {
    title: "Annual picnic",
    body: "Thank you all for coming. The photos are on the shared drive.",
    written: -40,
    shownUntil: -20,
  },
  {
    title: "New ID cards",
    body: "New ID cards are ready.\nPlease collect yours from HR and bring the old one back.",
    written: -3,
    shownUntil: 14,
  },
  {
    title: "Office hours next week",
    body: "The office closes at 4 pm from Sunday to Thursday next week, because of work on the power lines.\n\nPlease finish calls with clients before then.",
    written: -1,
    shownUntil: 10,
  },
]

export const sampleNotes: [who: number | string, note: string][] = [
  [2, "Asked about moving to the Chattogram office next year."],
  ["Omar Exampleson", "Resigned for higher studies. Left on good terms."],
  ["Parvin Madeup", "Decide about a new contract before the end of the month."],
  ["Wasim Demoson", "Good progress. Talk to the manager about confirmation."],
]

/** The same dates every year. HR adds the ones that follow the moon. */
export const sampleHolidays: [date: string, name: string][] = [
  ["02-21", "Shaheed Day"],
  ["03-26", "Independence Day"],
  ["04-14", "Bangla New Year"],
  ["05-01", "May Day"],
  ["12-16", "Victory Day"],
  ["12-25", "Christmas Day"],
]

type TaskWho = number | string | "hr" | "it"

/** Days count from today, so some of these are always late or due. */
export type SampleTask = {
  title: string
  details?: string
  by: number | string
  /** Whoever does it, or a team where nobody took it yet. */
  who: TaskWho
  given: number
  due?: number
  priority?: TaskPriority
  status?: TaskStatus
  needsCheck?: boolean
  isPrivate?: boolean
  steps?: { title: string; isDone?: boolean }[]
  followers?: (number | string)[]
  events?: {
    by: number | string
    kind: TaskEventKind
    message?: string
    daysAgo: number
  }[]
}

export const sampleTasks: SampleTask[] = [
  {
    title: "Order new chairs for the meeting room",
    details:
      "Six chairs, at most 40,000 taka. Two shops: https://example.com/chairs and https://example.com/office",
    by: 1,
    who: 2,
    given: 4,
    due: 0,
    status: "in_progress",
    needsCheck: true,
    steps: [
      { title: "Ask two shops for a price", isDone: true },
      { title: "Choose one with the manager" },
      { title: "Order and pay" },
    ],
    events: [
      { by: 2, kind: "started", daysAgo: 3 },
      {
        by: 2,
        kind: "comment",
        message: "The first shop can deliver within a week.",
        daysAgo: 1,
      },
    ],
  },
  {
    title: "Check the list of fire extinguishers",
    by: 5,
    who: 1,
    given: 9,
    due: -2,
    priority: "high",
  },
  {
    title: "Send the office rent papers to the owner",
    by: 8,
    who: 1,
    given: 2,
    due: 0,
    priority: "urgent",
  },
  {
    title: "Prepare the monthly meeting",
    by: 1,
    who: 1,
    given: 3,
    due: 3,
    isPrivate: true,
    steps: [
      { title: "Collect the numbers of each team", isDone: true },
      { title: "Book the meeting room", isDone: true },
      { title: "Send the agenda" },
    ],
  },
  {
    title: "Read the new leave rules",
    by: 1,
    who: 1,
    given: 5,
  },
  {
    title: "Write down how the shared printer works",
    by: 1,
    who: 5,
    given: 6,
    due: 1,
    status: "to_check",
    needsCheck: true,
    events: [
      { by: 5, kind: "started", daysAgo: 4 },
      {
        by: 5,
        kind: "sent_to_check",
        message: "The page is on the wall next to it.",
        daysAgo: 1,
      },
    ],
  },
  {
    title: "Update the phone list",
    by: 2,
    who: "hr",
    given: 1,
    due: 5,
  },
  {
    title: "Set up the meeting room screen",
    by: 8,
    who: "it",
    given: 1,
    due: 2,
    priority: "high",
  },
  {
    title: "Visit the three largest clients",
    by: 1,
    who: 8,
    given: 12,
    due: -1,
    status: "in_progress",
    followers: [5],
    events: [{ by: 8, kind: "started", daysAgo: 10 }],
  },
  {
    title: "Clean up the shared drive",
    by: 5,
    who: 3,
    given: 14,
    due: -4,
    status: "done",
    followers: [1],
    events: [
      { by: 3, kind: "started", daysAgo: 8 },
      {
        by: 3,
        kind: "done",
        message: "Old files are in the archive folder.",
        daysAgo: 5,
      },
    ],
  },
]

export const sampleProjects: {
  name: string
  description: string
  owner: number
  members: number[]
  isOpen: boolean
  /** Days from today. */
  ends: number
  tasks: SampleTask[]
}[] = [
  {
    name: "Move to the second floor",
    description:
      "Everything that has to happen before the sales team sits upstairs.",
    owner: 1,
    members: [2, 3, 5, 8],
    isOpen: true,
    ends: 24,
    tasks: [
      {
        title: "Measure the rooms",
        by: 1,
        who: 5,
        given: 12,
        due: -6,
        status: "done",
        events: [
          { by: 5, kind: "started", daysAgo: 9 },
          { by: 5, kind: "done", daysAgo: 7 },
        ],
      },
      {
        title: "Ask three painters for a price",
        by: 1,
        who: 8,
        given: 10,
        due: 2,
        status: "in_progress",
        steps: [
          { title: "First price", isDone: true },
          { title: "Second price", isDone: true },
          { title: "Third price" },
        ],
        events: [{ by: 8, kind: "started", daysAgo: 6 }],
      },
      {
        title: "Plan the network sockets",
        by: 1,
        who: 2,
        given: 8,
        due: -1,
        priority: "high",
        status: "to_check",
        needsCheck: true,
        events: [
          { by: 2, kind: "started", daysAgo: 5 },
          {
            by: 2,
            kind: "sent_to_check",
            message: "The drawing is at https://example.com/sockets",
            daysAgo: 1,
          },
        ],
      },
      { title: "Order the desks", by: 1, who: 1, given: 5, due: 6 },
      { title: "Tell the clients the new room", by: 8, who: 8, given: 3 },
      {
        title: "Book the movers",
        by: 1,
        who: 3,
        given: 3,
        due: 14,
        priority: "urgent",
      },
    ],
  },
  {
    name: "New price list",
    description: "Prices for next year, checked with Accounts.",
    owner: 8,
    members: [1, 6],
    isOpen: false,
    ends: 9,
    tasks: [
      {
        title: "Collect the costs of each product",
        by: 8,
        who: 6,
        given: 7,
        due: 1,
        status: "in_progress",
        events: [{ by: 6, kind: "started", daysAgo: 4 }],
      },
      { title: "Read the draft", by: 8, who: 1, given: 2, due: 5 },
    ],
  },
]
