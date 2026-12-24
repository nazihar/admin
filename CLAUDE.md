# Working on this repository

- The repository is public. No real employee data, secrets, exports or backups in code, tests, logs, screenshots or pull requests.
- Work on a branch and open a small pull request. Never push to `master`. Checks must pass before a merge.
- Run `npm run check` before pushing, and `npm run build && npm run test:e2e` when screens change.
- Enforce every permission on the server. Hiding something on a screen is not protection.
- Use shadcn/ui (Nova style) with its default behavior and transitions. Ask the owner before changing a component or building a custom one. Add components with `npx shadcn@latest add <name>`.
- Follow the owner's rules for screens in `docs/screens.md`.
- Every screen must work at 360 pixels wide without sideways scrolling.
- Stay inside free plans. Ask the owner before adding a service or anything that could cost money.
- Change the database only through versioned migrations.
- Record important decisions in `docs/decisions.md`.
