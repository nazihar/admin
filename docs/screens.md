# Rules for every screen

Set by the owner on 24 to 26 December 2026.

- **Components:** shadcn/ui in its compact Nova style, with its default behavior and transitions. Ask the owner before changing a component or building a custom one.
- **Phones:** every screen works at 360 pixels wide without sideways scrolling. Tables become short cards.
- **Width:** every page uses the full width. Lists are tables on a computer (`DataTable`), and cards of the same kind stand in two columns (`CardColumns`), so nothing gets stretched. In Settings, different sections stand under each other, and only lists of the same kind stand side by side. Only the text of a letter stays as wide as on paper.
- **Page header:** every page starts with `PageHeader`: its title on the left, with a short line under it only where it helps (such as "42 people"), and the page's buttons on the right of the same row, the main one last. On a phone the buttons go under the title if they don't fit. On someone's record their photo and name are the title, and nothing below repeats them. `RecordHeader` and `SettingsHeader` add the way back. Buttons that answer something, such as Approve, stay under what they answer.
- **Breadcrumbs:** `PageHeader` writes them in the top bar. A phone shows the page and an arrow back.
- **Loading:** a page shows stand-ins with its own shape (`skeletons.tsx`), never one gray block. Titles, filters and column names that are known already are shown at once.
- **Filters:** use `FacetedFilter`, which follows the filter in shadcn/ui's Tasks table example, with a Reset button. One or two choices show as badges, in the status's color for statuses. From the third on it says "3 selected", on phones too.
- **Rows:** if a row has a details page, the whole row opens it. Stretch a real link over the row, so the keyboard and "open in new tab" work.
- **Top right:** theme switcher, notifications and user menu, on every screen after sign-in.
- **Statuses:** each status has its own color in `src/lib/status.ts`. Show it with `StatusBadge`. A button that leads to a status uses that status's color from `buttonTones`.
- **Forms:** each section is a separate card on a page, or a titled part in a drawer (`FormSection`), and the submit button is at the bottom right. In a pair of buttons, the main one is on the right. In a drawer the fields and the buttons stand under each other at full width, with the main button first, as in shadcn/ui's own example. The sign-in button is the exception and fills its card.
- **Errors:** every form uses `Form`, which shows what is wrong in red under each field, never in the browser's own bubbles. The rules stay on the inputs, such as `required` and `max`. The submit button stays on, so people can find out what is missing.
- **People:** show a person with their avatar next to the name, never the name alone. Use `PersonName`, or `PersonAvatar` where the name has its own place.
- **Placeholders:** every input has one. Date inputs show the browser's own.
- **Choices:** a list that is long or can grow uses `SearchSelect`. A short, fixed list uses shadcn/ui's Select.
- **Employee IDs:** `NZ-` is fixed. HR types the number, the next one is suggested, and a used number is refused.
- **Drawer, dialog or page:** a form or a few details open over the page they belong to, in shadcn/ui's Drawer: from the right on a computer, from the bottom on a phone. A dialog is only for a question or one or two short fields. A page of its own is for lists, records, long forms (a new employee, background, letters), imports, and requests, which emails link to. The drawer looks and moves like the one in shadcn/ui's documentation: it floats beside the edges, has no X, and one that only shows details has a Close button. What opens from a drawer opens over it, as a nested route. Use `Modal`, and give the drawer an address under its page in `App.tsx`, so links, reloading and the back button work. Once something is filled in, only its buttons or Escape close it.
- **Editing:** a record is shown in cards, and each card's button opens its own form in a drawer over the record. An employee's cards are split into tabs, and the address names the tab, so a saved form leads back to it. Only changed fields are saved.
- **Sidebar:** only the places people start from: Home, Requests, Employees, Leave, Attendance, for HR also Checklists and Equipment, and Settings. Anything that belongs to one of these is a button or link on its page. It is one list without groups, because most of these belong to HR's work.
- **Settings:** each part has a page of its own in `SettingsLayout`, with a sidebar of its own on a computer and a list of the parts on a phone. A part shows cards with rows, and adding or changing something always opens a drawer or dialog, never a form in the page.
- **Brand:** the tool is called by `appName` from `shared/brand.ts`, never "Admin". Use `LogoMark` where it is small, and the whole `Logo` before sign-in. In the dark theme the logo is white.
