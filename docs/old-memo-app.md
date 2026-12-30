# Moving from the old memo app

The company used another app for memos (`nazihar/memo`) before this one. Its people, signatures and memos move here once, after the live site is released. `db/old-memo-app.ts` reads its database and files, and `db/move-old-memo-app.ts` writes them here.

Real memos and signatures never go into this repository or into a log. They go to the test site only for the owner's trial below, and are removed again.

## What moves

| In the old app         | Here                                                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| People                 | Matched by their company email. Everyone in a memo needs a record first. Whoever has no login gets one, without an invitation email |
| Passwords              | Stay the same, except for people who signed in here already                                                                         |
| Signatures             | Everyone's own, unless they have one here. The paper of a photo is removed                                                          |
| Approved memos         | The signed PDF itself, exactly as it was, with the dates, comments and a number of this app                                         |
| Memos still waiting    | Go on where they were, with the signatures they have                                                                                |
| Returned memos, drafts | Their writer goes on with them                                                                                                      |
| Archived memos         | Cancelled, with the reason. Left out if they were never sent                                                                        |
| Attachments            | All, except types that can't be added here. The PDF of the memo shows those                                                         |

Comments on the pages, templates, meetings and tasks stay behind. Nobody gets an email or news about the move.

It moves everything or nothing, and can run again. What someone deleted here since then doesn't come back. It stops, and says why, if:

- someone in a memo has no record here;
- a file is missing, or isn't the one that people signed (a page that its writer left empty may be missing, because the signed PDF has everything);
- someone's address belongs to a login that isn't connected to their record;
- a memo that isn't finished was written as a spreadsheet, or a draft has an attachment of a type that can't be added here;
- a memo that still waits has someone who signs in more than one place, because here everyone has one. Finish it in the old app first.

## Passwords

Both apps keep passwords in the same way, so the hash can move and people sign in with the password they know. Neon doesn't promise this. [Old passwords](https://github.com/nazihar/admin/actions/workflows/old-passwords.yml) tries it on the test site with a made-up account, and worked on 30 December 2026. It also moves made-up people, signs in as them, and signs a memo that was waiting and a new one with their old password and moved signature. Run it again shortly before the real move. If it ever fails, people set a password once with an emailed code, under **First time here, or forgot your password?**

Admins need 14 characters here. An admin with a shorter one is asked for a new one.

## Trying it

Open [Old memo app](https://github.com/nazihar/admin/actions/workflows/old-memo-app.yml), choose **Run workflow** and **Try it with made-up memos on the test site**. It makes a server like the old one, fetches a copy from it in the same way, and moves its memos to the test site. All of them start with "Old memo".

## A trial with the real memos

The owner wants to see the real memos on the test site before the live site gets them (30 December 2026).

- Everyone from the old app gets a record there with their name, an address that doesn't exist, and a login that is switched off. Nobody can sign in with it or gets an email. No password moves.
- The owner signs in with their usual test login. It shows the memos that they are part of, as on the live site. If their old address isn't in any memo, one box gives them a copy of every approved memo, and another lets them take the place of whoever is part of the most memos. The login belongs to a made-up person, so that name stands in the place of theirs.
- A memo that still waits says that the next person can't sign, because of their switched-off login.

1. Make the key with `set-up.sh`, as in step 2 below, but save the line as the [repository secret](https://github.com/nazihar/admin/settings/secrets/actions) `OLD_SERVER`. If the owner has another address in the old app than on the test site, save it as `OLD_APP_EMAIL`.
2. Run [Old memo app, trial](https://github.com/nazihar/admin/actions/workflows/old-memo-trial.yml) with **Check the real memos, without a change**, then with **Move the real memos to the test site**.
3. Look at the memos, and try things with them. Don't save one as a template, because the activity log keeps the name of a template for good.
4. Run it with **Remove them from the test site**. This also removes every memo, template of a memo, signature and file that anyone added or changed there since the move, because they can have a part of a real one. Emails that were sent stay in their mailbox, and Neon can bring back a database for some hours. A real file that someone added to a task, for example, has to be removed there by hand.
5. Unless the real move follows soon, take the key away on the old server as in step 7 below. Always delete the repository secrets `OLD_SERVER` and `OLD_APP_EMAIL`. The one for the real move belongs in the environment `production`, where every use needs the owner's approval.

**Rehearse with made-up memos, and remove them** does all of it without the old server. It stops if the real ones are there, and also removes the memos of **Try it with made-up memos on the test site**.

## The real move

Before:

1. Release the live site, and add everyone from the old app under **Employees**, with the same email address.
2. Log in to the old server with SSH, as the user who runs docker there, and run:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nazihar/admin/master/scripts/old-server/set-up.sh | sh
   ```

   It makes a key that can only fetch a copy of the memos, and prints one long line. Save that line as the secret `OLD_SERVER` in the [environment](https://github.com/nazihar/admin/settings/environments) `production`, and nowhere else. The server has to accept SSH from anywhere, because GitHub's addresses change.

3. Run [Old memo app](https://github.com/nazihar/admin/actions/workflows/old-memo-app.yml) with **Check the real memos, without a change**, and approve it. It says what would come, or what is in the way. The log is public, so it has only counts.

On the day:

4. Finish memos that are nearly done in the old app, and ask people to stop using it.
5. Run it with **Move the real memos to the live site**, and approve it. It first makes a backup of the live site. It doesn't change the old app.
6. Look at some memos and signatures here.

After:

7. Take the key away again on the old server, and delete the secret:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nazihar/admin/master/scripts/old-server/set-up.sh | sh -s remove
   ```

8. Let the old address forward to this app. Keep the old server and its `backups` folder until everyone has worked here for some weeks.

None of this code is part of the app: nobody who uses it loads it. It stays in the repository after the move, for reference (the owner's decision, 30 December 2026).
