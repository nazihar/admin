# Admin

An internal admin and HR tool: employee records first, then leave, attendance, and joining and leaving.

**This repository is public.** Never add real employee data, passwords, keys, exports or backups, and never print them in logs. Use made-up people only.

## How changes reach people

1. A change is made on a branch and opened as a pull request.
2. GitHub checks types, code style, tests, and the screens at phone and computer widths.
3. Merged changes go to the test site, which holds only made-up people.
4. Going live always needs the owner's approval.

To connect the accounts, see [docs/setup.md](docs/setup.md). To go live or undo a release, see [docs/releases.md](docs/releases.md). Decisions are recorded in [docs/decisions.md](docs/decisions.md).

## Commands

| Command               | What it does                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------ |
| `npm ci`              | Install packages                                                                           |
| `npm run dev`         | Run the app with made-up people and no sign-in. Needs `TEST_DATABASE_URL`                  |
| `npm run check`       | Types, lint, formatting and tests                                                          |
| `npm run test:db`     | Database tests. Needs `TEST_DATABASE_URL` for an empty local database                      |
| `npm run db:generate` | Write a versioned change after editing `db/schema.ts`                                      |
| `npm run build`       | Build for the test site                                                                    |
| `npm run test:e2e`    | Fill that database with made-up people, then test the screens at phone and computer widths |

## Layout

| Folder   | Contents                                         |
| -------- | ------------------------------------------------ |
| `src`    | Screens (React, shadcn/ui in Nova style)         |
| `shared` | Access rules, used by the server and the screens |
| `db`     | Database tables and versioned changes            |
| `worker` | Server (Hono on Cloudflare Workers)              |
| `e2e`    | Browser tests                                    |
| `docs`   | Decisions and setup steps                        |
