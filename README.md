# Admin

An internal admin and HR tool: employee records first, then leave, attendance, and joining and leaving.

**This repository is public.** Never add real employee data, passwords, keys, exports or backups, and never print them in logs. Use made-up people only.

## How changes reach people

1. A change is made on a branch and opened as a pull request.
2. GitHub checks types, code style, tests, and the screens at phone and computer widths.
3. Merged changes go to the test site, which holds only made-up people. This starts once Cloudflare is connected.
4. Going live always needs the owner's approval.

To connect the accounts, see [docs/setup.md](docs/setup.md). Decisions are recorded in [docs/decisions.md](docs/decisions.md).

## Commands

| Command            | What it does                                        |
| ------------------ | --------------------------------------------------- |
| `npm ci`           | Install packages                                    |
| `npm run dev`      | Run the app and its server                          |
| `npm run check`    | Types, lint, formatting and tests                   |
| `npm run build`    | Build for the test site                             |
| `npm run test:e2e` | Open the built screens at phone and computer widths |

## Layout

| Folder   | Contents                                 |
| -------- | ---------------------------------------- |
| `src`    | Screens (React, shadcn/ui in Nova style) |
| `worker` | Server (Hono on Cloudflare Workers)      |
| `e2e`    | Browser tests                            |
| `docs`   | Decisions and setup steps                |
