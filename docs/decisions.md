# Decisions

| Date       | Decision                                                                           | Why                                                                                                                            |
| ---------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-24 | React, Vite, Tailwind and shadcn/ui, with Hono on Cloudflare Workers               | One address serves the screens and the server, on a free plan                                                                  |
| 2026-12-24 | Neon Postgres, with Neon sign-in to be tested first; Clerk is the fallback         | One provider for data and sign-in, on a free plan                                                                              |
| 2026-12-24 | The repository stays public                                                        | GitHub enforces checks and release approvals for free on public repositories. No sensitive data may enter it                   |
| 2026-12-24 | Employee IDs look like `NZ-0001`                                                   | Owner's choice                                                                                                                 |
| 2026-12-24 | The stricter login applies to admins only                                          | Owner's choice. HR accounts are covered by logged views and exports, and alerts to admins                                      |
| 2026-12-24 | shadcn/ui's compact Nova style, unchanged; the owner approves any custom component | Owner's choice of a compact, standard look                                                                                     |
| 2026-12-24 | `wrangler.jsonc` points to the test site unless production is chosen by name       | A forgotten setting can't reach production                                                                                     |
| 2026-12-24 | Cloudflare's Vite plugin stays on version 1, with Wrangler                         | Version 2 needs Cloudflare's new `cf` tool and settings format. Version 1 does what we need; moving later is a separate change |
