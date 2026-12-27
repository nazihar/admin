# Backups

Every night, shortly after midnight in Dhaka, GitHub copies the database, encrypts the copy and stores it in Cloudflare KV. It then fetches that copy, restores it into a temporary database and compares the two. Only then does the backup count.

- **Kept:** each night for 30 days, and the first of each month for a year. Cloudflare removes older ones by itself.
- **Key:** made from the same password as the encrypted ID numbers, `TEST_ID_KEY`. If that password is lost, neither can be read again, so keep it in two places.
- **Missed:** admins see a warning on the home page 30 hours after the last good backup. GitHub stops nightly jobs after 60 days without any change to the repository, and this shows it.
- **Try one now:** open [Backup](https://github.com/nazihar/admin/actions/workflows/backup.yml) and choose **Run workflow**.

Files, such as documents of employees, are not in the copy. They are only at Neon. The same nightly job deletes files that were removed 30 days ago, and uploads that never finished.

## Restoring

Neon can go back up to 6 hours by itself, without losing a day. Try that first, in the Neon console under **Backup & Restore**.

For anything older:

1. Create a new, empty Neon project, and save its connection string as the GitHub secret `RESTORE_DATABASE_URL`. A database that isn't empty is refused, so a restore can't overwrite one.
2. Open [Backup](https://github.com/nazihar/admin/actions/workflows/backup.yml), choose **Run workflow**, type the name of the copy, such as `daily-2026-12-25`, and choose the site.
3. Check the people and the latest entries in the activity log.
4. Put the new connection string in `TEST_DATABASE_URL`, and the new project's Auth base URL in `TEST_NEON_AUTH_URL`. For the live site, change `DATABASE_URL` and `NEON_AUTH_URL` in both of its environments instead. Then publish again and delete `RESTORE_DATABASE_URL`.
5. Import the attendance device's file, with the day of the copy as the first day. The device doesn't know that its newer punches are gone.

The copies of the test site and the live site are kept apart. Each release of the live site also makes a copy, such as `release-12`.
