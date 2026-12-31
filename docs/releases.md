# Releases

The live site is separate from the test site: its own address, database, sign-in and backups. Nothing reaches it until the owner starts a release and approves it.

## Making a release

1. Try the changes on the test site.
2. Open [Release](https://github.com/nazihar/admin/actions/workflows/release.yml), choose **Run workflow**, and leave **undo** off.
3. GitHub checks that all tests passed, lists what is new, and waits. Read the list, then choose **Review deployments** and approve.

It then copies the database, proves the copy can be restored, updates the database, publishes the app and checks that it answers. If a step fails, the ones after it don't run.

## Undoing a release

Run the same workflow with **undo** on. The previous version of the app comes back within a minute. The data stays as it is, because every database change must also work with the version before it. For lost or damaged data, see [backups.md](backups.md).

## The live address

People open `admin.naziharitsolution.com`. Its DNS stays at GoDaddy, and Cloudflare accepts such an address only for a Pages project, not for a Worker. So the Pages project in [address/](../address) serves the screens and passes `/api`, and `/d` and `/iclock` for the attendance device, on to the Worker, which can't be reached in any other way. Opening screens is free without a limit, and only what is passed on counts toward the 100,000 requests a day.

## Rules for database changes

- Add first, remove later: a column or table is removed only in a release after the one that stopped using it.
- A new required column gets a default, or is filled in the same migration.

## Setting it up, once

Do this only when the first release is ready. Everything fits the free plans.

1. **Address:** do step 4 first, at least the environment with its reviewer and the Cloudflare key. Run [Address](https://github.com/nazihar/admin/actions/workflows/address.yml) and approve it, then add the CNAME record it shows at GoDaddy, where the DNS of `naziharitsolution.com` is. Always run it before adding the record. Run it again later: the state changes to `active`.
2. **Resend:** `naziharitsolution.com` sends the emails. Create two keys that can only send: one for the tool, and one for Neon in the next step.
3. **Neon:** create a second project named `admin-production` in **AWS Asia Pacific (Singapore)** and enable **Auth**. Under Auth, add `https://admin.naziharitsolution.com` as a trusted domain and turn off localhost. Neon counts the free limits for each project separately.
   - **Keep it small:** under **Postgres database**, **Computes**, choose **Edit** and set the largest size to **0.25 CU**, the same as the smallest. The 100 free hours count for that size, so they last 400 hours. Neon can grow to 2 CU by itself, which uses them up eight times as fast. Do the same on the project's **Postgres** tab, under **Compute defaults**, for computes that are made later.

   In the project's **Settings**, **Better Auth**:
   - Replace the shared email sender, which is only for testing, with a **custom SMTP provider**: host `smtp.resend.com`, port `465`, username `resend`, and Neon's Resend key as the password. Use `no-reply@naziharitsolution.com` as the sender, and `Nazihar Group` as its name. Then send a test email.
   - Set the application name to `Nazihar Group`, because it shows in the emails with the codes.
     Create a third project named `admin-files` in Singapore too, only for files, so that many downloads can never stop the tool. Create a storage key there as in [setup.md](setup.md).

4. **GitHub:** open [Environments](https://github.com/nazihar/admin/settings/environments) and create `production`:
   - **Required reviewers:** yourself. Without this the release refuses to run.
   - **Deployment branches:** only `master`.
   - In Cloudflare, under **Account API tokens**, create a key named `github-live`. Start from scratch with an **Account policy**, and allow only **Workers Scripts**, **Workers KV Storage** and **Pages** (read and write), and **Account Analytics** (read). Save it only here and in the environment of the next step, never as a repository secret.
   - Add the environment secrets below. Never use the test site's values here.

| Name                   | Value                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN` | The Cloudflare token `github-live`                                                             |
| `DATABASE_URL`         | The `admin-production` connection string                                                       |
| `NEON_AUTH_URL`        | Its Auth base URL                                                                              |
| `ID_KEY`               | A new long random password. Keep it in two places: without it, ID numbers and backups are lost |
| `ADMIN_EMAIL`          | The owner's email address, for the first login                                                 |
| `RESEND_API_KEY`       | The Resend key                                                                                 |
| `FILES_ADDRESS`        | `AWS_ENDPOINT_URL_S3` from the Storage tab of `admin-files`                                    |
| `FILES_KEY_ID`         | `AWS_ACCESS_KEY_ID` from there                                                                 |
| `FILES_KEY`            | `AWS_SECRET_ACCESS_KEY` from there                                                             |

5. **Nightly backups:** create a second environment, `production-nightly`, that allows only `master` and has no reviewer, because nobody can approve it at night. Add `CLOUDFLARE_API_TOKEN`, `DATABASE_URL`, `ID_KEY` and the three `FILES_` secrets with the same values, and `NEON_API_KEY`, a project-scoped key for `admin-production`. Also add `FILES_NEON_API_KEY`, a project-scoped key for `admin-files`, and `FILES_PROJECT`, that project's id from its **Settings**. They show how much data the files sent this month. After the first release, add the [repository variable](https://github.com/nazihar/admin/settings/variables/actions) `LIVE` with the value `true`.

The first login has every role, so that someone can do all of the work until there are other people for it. Once its roles have been changed, a release leaves them alone. If it belongs to one person, add yourself as an employee with the same email address, then choose **Give a login** for that person under **Users**. The two become one, with the same password and roles.

## Before moving the live site into a Durable Object

On the test site, a Durable Object runs the app. The live site has no `SERVER` in `wrangler.jsonc`, so its Worker runs the app itself, and no release changes that. Before adding `SERVER` and `VERSION` there, find out how often the real attendance device calls. The free plan allows Durable Objects 13,000 GB-s and 100,000 requests a day, for both sites together. If a device that calls every 3 seconds instead of once a minute kept its own store awake all day, that alone would use 11,059 GB-s. On 29 December 2026 Cloudflare counted only the time of the requests themselves, 2.2 GB-s for 587 of them, so it should be far less. Only a real device can show it. Connect the device to the test site, and look at **Server running time** and **Requests inside the server** on the usage page after a full office day. New figures can take half an hour to appear.

## Inviting everyone

Resend's free plan sends 100 emails a day, and the test site shares them. So the live site sends at most 90 (`EMAILS_A_DAY` in `wrangler.jsonc`). Each invited person needs two: the invitation, and the code to set a password. So the tool sends at most 40 invitations a day and the rest on the following mornings. Inviting 200 people takes five days.
