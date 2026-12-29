# The attendance device

What the punches mean for a day is in [attendance-rules.md](attendance-rules.md).

The office has a ZKTeco uFace800 Plus. It can send its punches to the tool by itself, with ZKTeco's push protocol (called ADMS or Cloud Server on the device). Importing its file with Import on the Attendance page still works, and nothing is saved twice.

## Connecting it

1. In the tool, open Settings, Attendance, then Attendance device, and make the address.
2. On the device, open Menu, Comm., Cloud Server Setting (or ADMS). Switch on Enable Domain Name, and HTTPS if it is there. Enter the address, with port 443.
3. Restart the device. The tool shows it as connected within a few minutes.

If it doesn't connect:

- "A device called with a wrong address" means that it reached the tool. Check the digits. If the device drops everything after the domain name, the tool needs another way to recognize it.
- Nothing at all means that it didn't reach the tool. Check its network, DNS and clock. HTTPS needs a correct clock.
- Without HTTPS on the device, use `http://` and port 80. People on the office network could then read the address, so prefer HTTPS. This works on the test site. The live address sends every `http://` call on to `https://`, so there the device needs HTTPS.

Only one site can have the device. Use the test site first, then make an address on the live site and enter that one.

## How it works

- The device calls about once a minute, and at once after a punch. `worker/device-calls.ts` answers without asking the database, which would otherwise never sleep and use up Neon's free hours.
- Punches wait in a small store at Cloudflare (`worker/device-inbox.ts`, a Durable Object). They are copied to the database when someone opens a page that shows punches, and otherwise about four hours after the first one arrived. They are forgotten only after they were saved.
- The device gets its "OK" only after its punches are stored. Without it, it keeps them and sends them again.
- The tool asks for punches only. If the device sends names, faces or fingerprints anyway, they are never read or saved.
- A punch with a time later today shows once that time comes.
- Home shows attendance only while a device calls. The test site has none, so there `SAMPLE_DEVICE` in `wrangler.jsonc` lets the made-up punches count as one, and the workflow "Test site day" adds them each night. The owner's made-up person never punches today, and only once on the last working day, to show both on Home. A real device takes the place of all this as soon as it calls the test site.
- Punches from before attendance is counted are left out, and so are days that haven't come yet. A time later today is kept, and the tool asks HR to check the device's clock.
- After the start of attendance moves to an earlier day, the tool asks the device for everything again the next time it starts. If older days stay empty, import the device's file.

## Free limits

Read on 26 December 2026, for Cloudflare's free plan:

| Limit                                 | Free each day | Our use                                             |
| ------------------------------------- | ------------- | --------------------------------------------------- |
| Requests to the site                  | 100,000       | About 1,500, or 29,000 if it calls every 3 seconds  |
| Requests to Durable Objects           | 100,000       | The same, and one for each page that shows punches  |
| Running time of Durable Objects       | 13,000 GB-s   | Under 1 so far, without a real device               |
| Rows written by Durable Objects       | 100,000       | About 2,000 for 200 people with 4 punches each      |
| Neon's running time (100 hours/month) |               | At most 4 hours a month more, from six copies a day |

Over a limit, or after an error in the server, the device gets an error (429 or 500) and never an "OK", so it keeps its punches and sends them later.

The nightly readings of requests and running time include the device, so admins are warned at 70%. Read the running time after its first full day: [releases.md](releases.md) says why.
