# Connecting the accounts

Do these steps once. They connect the **test site** only. Production is connected later, before the first release.

Never paste a key or a connection string into a chat, an issue or a pull request. They go only into [GitHub's secrets](https://github.com/nazihar/admin/settings/secrets/actions).

## 1. Cloudflare

1. In the [Cloudflare dashboard](https://dash.cloudflare.com), open **Workers & Pages**. If it asks you to choose a `workers.dev` name, choose one. It becomes part of the test site's address.
2. Copy the **Account ID** shown there.
3. Open **Account settings**, **Access management**, **Account API tokens**, then **Create token**.
4. Name it `github-test`. Give it the **Editor** role for **Specified Workers**, and choose only `admin-test`. If you can, also allow **Account Analytics**: read, which shows how many requests were used.
5. Create the token and copy it. It is shown once.

A key for one Worker can't create that Worker. In an empty account, first publish once with a key that has **Workers Scripts**: read and write for the whole account, then replace it with this one. The live site has its own key, see [releases.md](releases.md#setting-it-up-once).

## 2. Neon

1. In the [Neon console](https://console.neon.tech), create a project named `admin-test` in **AWS Asia Pacific (Singapore)**.
2. In that project, open **Auth** (it may be called **Better Auth**) and enable it. Copy the **Base URL**. If Neon says sign-in isn't available in Singapore, stop and say so before choosing another region.
3. Open **Connect** and copy the connection string.
4. Go to your organization's **Settings**, then **API keys**, and create a **project-scoped** key for `admin-test`. It can't touch other projects.
5. Open **Connect** again, choose the **Storage** tab, then **Parameters only** and **Reveal credential**. These three values are for files. If Neon asks for a bucket first, create a **Private** one named `files`. Otherwise the first publish creates it.

## 3. GitHub

Add these eleven [repository secrets](https://github.com/nazihar/admin/settings/secrets/actions) with **New repository secret**:

| Name                    | Value                                                        |
| ----------------------- | ------------------------------------------------------------ |
| `CLOUDFLARE_ACCOUNT_ID` | The Cloudflare account ID                                    |
| `CLOUDFLARE_API_TOKEN`  | The Cloudflare token `github-test`, never the live site's    |
| `TEST_DATABASE_URL`     | The `admin-test` connection string                           |
| `TEST_NEON_AUTH_URL`    | The `admin-test` Auth base URL                               |
| `TEST_ADMIN_EMAIL`      | Your email address, for the first login                      |
| `TEST_NEON_API_KEY`     | The project-scoped Neon key                                  |
| `TEST_RESEND_API_KEY`   | A Resend key that can only send, for `naziharitsolution.com` |
| `TEST_FILES_ADDRESS`    | `AWS_ENDPOINT_URL_S3` from the Storage tab                   |
| `TEST_FILES_KEY_ID`     | `AWS_ACCESS_KEY_ID` from there                               |
| `TEST_FILES_KEY`        | `AWS_SECRET_ACCESS_KEY` from there                           |
| `TEST_ID_KEY`           | A long random password of at least 40 characters             |

`TEST_ID_KEY` encrypts NID, passport and TIN numbers. Let your password manager create it, and keep a copy there. **If it is lost, those numbers can't be read again.** Never replace it once numbers are saved.

If a Cloudflare or Neon key is ever exposed, delete it in Cloudflare or reset it in Neon, then save the new one here.

## 4. First sign-in

Open the test site, choose **First time here, or forgot your password?**, and type the address from `TEST_ADMIN_EMAIL`. It gets a code to set a password with. That login belongs to the made-up HR manager and is also an admin.

To see the tool as someone else, change that person's company email in their record to another address you can read, such as `you+colleague@company.com`. Then set their password the same way. This works until their first sign-in; after that a login keeps its address.

## 5. Require passing checks

This makes GitHub refuse a merge into `master` until the automated checks pass.

1. Download [branch-rules.json](../.github/branch-rules.json).
2. Open [the repository's rulesets](https://github.com/nazihar/admin/settings/rules), then **New ruleset**, **Import a ruleset**, and choose the file.
3. Check that it says **Active**, then **Create**.
