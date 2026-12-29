# Moving from the old memo app

The company used another app for memos (`nazihar/memo`) before this one. Its people, signatures and memos move here once, after the live site is released. Nobody has to do anything themselves.

## Passwords

Both apps keep passwords in the same way, so the hash can move and people sign in with the password they know. Neon doesn't promise this. [Old passwords](https://github.com/nazihar/admin/actions/workflows/old-passwords.yml) tries it on the test site with a made-up account. Run it again shortly before the real move. If it ever fails, people set a password once with an emailed code, under **First time here, or forgot your password?**
