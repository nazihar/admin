# Releases

The live site is separate from the test site: its own address, database, sign-in and backups. Nothing reaches it until the owner starts a release and approves it.

## Making a release

1. Try the changes on the test site.
2. Open [Release](https://github.com/nazihar/admin/actions/workflows/release.yml), choose **Run workflow**, and leave **undo** off.
3. GitHub checks that all tests passed, lists what is new, and waits. Read the list, then choose **Review deployments** and approve.

It then copies the database, proves the copy can be restored, updates the database, publishes the app and checks that it answers. If a step fails, the ones after it don't run.

## Undoing a release

Run the same workflow with **undo** on. The previous version of the app comes back within a minute. The data stays as it is, because every database change must also work with the version before it. For lost or damaged data, see [backups.md](backups.md).

## Rules for database changes

- Add first, remove later: a column or table is removed only in a release after the one that stopped using it.
- A new required column gets a default, or is filled in the same migration.

## Setting it up, once

Do this only when the first release is ready. Everything fits the free plans.

1. **Neon:** create a second project named `admin-production` in **AWS Asia Pacific (Singapore)** and enable **Auth**. Under Auth, add the live address as a trusted domain and turn off localhost. Neon counts the free limits for each project separately.
2. **Resend:** verify the subdomain that sends the emails, then create a key that can only send.
3. **GitHub:** open [Environments](https://github.com/nazihar/admin/settings/environments) and create `production`:
   - **Required reviewers:** yourself. Without this the release refuses to run.
   - **Deployment branches:** only `master`.
   - Add the environment secrets below. Never use the test site's values here.

| Name             | Value                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| `DATABASE_URL`   | The `admin-production` connection string                                                       |
| `NEON_AUTH_URL`  | Its Auth base URL                                                                              |
| `ID_KEY`         | A new long random password. Keep it in two places: without it, ID numbers and backups are lost |
| `ADMIN_EMAIL`    | The owner's email address, for the first login                                                 |
| `RESEND_API_KEY` | The Resend key                                                                                 |
| `EMAIL_FROM`     | Such as `Admin <admin@hr.company.com>`                                                         |
| `SITE_ADDRESS`   | Such as `https://hr.company.com`                                                               |

4. **Nightly backups:** create a second environment, `production-nightly`, that allows only `master` and has no reviewer, because nobody can approve it at night. Add `DATABASE_URL` and `ID_KEY` with the same values, and `NEON_API_KEY`, a project-scoped key for `admin-production`. After the first release, add the [repository variable](https://github.com/nazihar/admin/settings/variables/actions) `LIVE` with the value `true`.

The first login has the HR and admin roles, so that someone can add the first people. Add yourself as an employee with the same email address, then choose **Give a login** for that person under **Users**. The two become one, with the same password and roles.
