# Rules for every screen

Set by the owner on 24 and 25 December 2026.

- **Components:** shadcn/ui in its compact Nova style, with its default behavior and transitions. Ask the owner before changing a component or building a custom one.
- **Phones:** every screen works at 360 pixels wide without sideways scrolling. Tables become short cards.
- **Filters:** use `FacetedFilter`, which follows the filter in shadcn/ui's Tasks table example, with a Reset button.
- **Rows:** if a row has a details page, the whole row opens it. Stretch a real link over the row, so the keyboard and "open in new tab" work.
- **Top right:** theme switcher, notifications and user menu, on every screen after sign-in.
- **Statuses:** each status has its own color in `src/lib/status.ts`. Show it with `StatusBadge`. A button that leads to a status uses that status's color from `buttonTones`.
- **Placeholders:** every input has one. Date inputs show the browser's own.
- **Choices:** a list that is long or can grow uses `SearchSelect`. A short, fixed list uses shadcn/ui's Select.
- **Employee IDs:** `NZ-` is fixed. HR types the number, the next one is suggested, and a used number is refused.
