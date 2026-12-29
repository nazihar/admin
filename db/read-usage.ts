import { gte, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Client } from "pg"

import {
  freeLimits,
  shareToWarnAbout,
  shareUsed,
  usageLevels,
} from "../shared/limits"
import type { LimitName } from "../shared/limits"
import { spaceUsed } from "../worker/files"
import { backups, emails, usageReadings } from "./schema"

const env = (name: string) => (process.env[name] ?? "").trim()

/**
 * Reads how much of each free limit is used, and saves it for the admins. Runs
 * every night. The log is public: only the names and shares may be printed.
 */
async function readUsage() {
  const client = new Client({ connectionString: env("DATABASE_URL") })
  await client.connect()
  const db = drizzle({ client })

  const readings: Partial<Record<LimitName, number>> = {}
  const read = async (from: string, work: () => Promise<void>) => {
    try {
      await work()
    } catch (error) {
      console.log(`::warning::${from} could not be read: ${String(error)}`)
    }
  }

  const databaseProject = async () => {
    const { rows } = await db.execute<{ id: string }>(
      sql`select current_setting('neon.project_id') as id`
    )
    return rows[0].id
  }

  try {
    await read("The database size", async () => {
      const { rows } = await db.execute<{ size: string }>(
        sql`select pg_database_size(current_database()) as size`
      )
      readings.neon_database = Number(rows[0].size)
    })
    await read("The size of the files", async () => {
      readings.neon_files = await spaceUsed(db)
    })
    await read("The size of the backups", async () => {
      const month = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
      // About a year of monthly copies stays too, and they are smaller.
      const [{ daily, largest }] = await db
        .select({
          daily: sql<string>`coalesce(sum(${backups.size}), 0)`,
          largest: sql<string>`coalesce(max(${backups.size}), 0)`,
        })
        .from(backups)
        .where(gte(backups.at, month))
      readings.cloudflare_backups = Number(daily) + 12 * Number(largest)
    })
    await read("The number of emails", async () => {
      const { rows } = await db.execute<{ most: string | null }>(sql`
        select max(sent) as most from (
          select count(*) as sent from ${emails}
          where ${emails.sentAt} > now() - interval '7 days'
          group by date_trunc('day', ${emails.sentAt}, 'UTC')
        ) as days`)
      readings.emails = Number(rows[0].most ?? 0)
    })
    if (env("NEON_API_KEY")) {
      await read("Neon's use", async () => {
        const project = await neonProject(
          await databaseProject(),
          env("NEON_API_KEY")
        )
        readings.neon_hours = project.compute_time_seconds / 3600
        readings.neon_transfer = project.data_transfer_bytes
      })
    } else {
      console.log("::notice::TEST_NEON_API_KEY is not set. See docs/setup.md.")
    }
    // The live site's files have a project of their own.
    const filesProject = env("FILES_PROJECT")
    if (filesProject && env("FILES_NEON_API_KEY")) {
      await read("The data sent by file storage", async () => {
        const project = await neonProject(
          filesProject === "shared" ? await databaseProject() : filesProject,
          env("FILES_NEON_API_KEY")
        )
        readings.neon_files_transfer = project.data_transfer_bytes
      })
    } else {
      console.log(
        "::notice::The Neon project for files can't be read. See docs/releases.md."
      )
    }
    await read("Cloudflare's use", async () => {
      readings.cloudflare_requests = await busiestDay()
    })
    await read("Cloudflare's running time", async () => {
      const days = await objectDays()
      readings.cloudflare_running = days.duration
      readings.cloudflare_objects = days.requests
    })
    await read("Cloudflare's computing time", async () => {
      const time = await computingTime(env("WORKER"))
      // Nobody used a new site yet.
      if (time !== null) readings.cloudflare_time = time
      readings.cloudflare_stopped = await stoppedRequests(env("WORKER"))
    })

    for (const [name, used] of Object.entries(readings)) {
      const share = shareUsed(name as LimitName, used)
      const level =
        shareToWarnAbout(name as LimitName, used) >= usageLevels.warn
          ? "::warning::"
          : ""
      const { most, unit } = freeLimits[name as LimitName]
      console.log(
        `${level}${name}: ${(share * 100).toFixed(2)}% of ${most} ${unit}`
      )
    }
    if (env("RECORD") === "true") {
      await db
        .insert(usageReadings)
        .values(
          Object.entries(readings).map(([name, used]) => ({ name, used }))
        )
    }
  } finally {
    await client.end()
  }
}

/** Its use in this month. Neon counts what files send together with the rest. */
async function neonProject(id: string, key: string) {
  const { project } = (await answerOf(
    `https://console.neon.tech/api/v2/projects/${id}`,
    key
  )) as {
    project: { compute_time_seconds: number; data_transfer_bytes: number }
  }
  return project
}

async function answerOf(url: string, key: string, body?: unknown) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error(`status ${response.status}`)
  return (await response.json()) as unknown
}

type Invocations = {
  sum: { requests: number }
  dimensions: { date: string; status: string }
  quantiles: { cpuTimeP99: number }
}

/** What Cloudflare counted for the account in the last week. */
async function lastWeek<Row>(ask: string): Promise<Row[]> {
  const day = (daysAgo: number) =>
    new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
  const dates = `date_geq: "${day(6)}", date_leq: "${day(0)}"`
  const { data, errors } = (await answerOf(
    "https://api.cloudflare.com/client/v4/graphql",
    env("CLOUDFLARE_API_TOKEN"),
    {
      query: `query ($account: string!) {
        viewer { accounts(filter: { accountTag: $account }) {
          rows: ${ask.replace("DATES", dates)}
        } }
      }`,
      variables: { account: env("CLOUDFLARE_ACCOUNT_ID") },
    }
  )) as {
    data?: { viewer: { accounts: { rows: Row[] }[] } }
    errors?: { message: string }[]
  }
  if (!data || errors?.length) {
    const account = env("CLOUDFLARE_ACCOUNT_ID")
    throw new Error(errors?.[0]?.message.replaceAll(account, "") ?? "no answer")
  }
  return data.viewer.accounts.flatMap(({ rows }) => rows)
}

const requestsOf = (worker: string | null, fields: string) =>
  lastWeek<Invocations>(
    `workersInvocationsAdaptive(limit: 100, filter: { DATES${
      worker === null ? "" : `, scriptName: ${JSON.stringify(worker)}`
    } }) { ${fields} }`
  )

function busiest(days: { date: string; used: number }[]): number {
  const totals = new Map<string, number>()
  for (const { date, used } of days) {
    totals.set(date, (totals.get(date) ?? 0) + used)
  }
  return Math.max(0, ...totals.values())
}

/** The most requests on one day, for the whole account. */
async function busiestDay(): Promise<number> {
  const rows = await requestsOf(null, "sum { requests } dimensions { date }")
  return busiest(
    rows.map(({ sum, dimensions: { date } }) => ({ date, used: sum.requests }))
  )
}

/** The busiest days of all Durable Objects, for the whole account. */
async function objectDays() {
  const most = async (name: "duration" | "requests", group: string) => {
    const rows = await lastWeek<{
      sum: Record<string, number>
      dimensions: { date: string }
    }>(
      `${group}(limit: 1000, filter: { DATES }) {
        sum { ${name} } dimensions { date }
      }`
    )
    return busiest(
      rows.map(({ sum, dimensions: { date } }) => ({ date, used: sum[name] }))
    )
  }
  return {
    duration: await most("duration", "durableObjectsPeriodicGroups"),
    requests: await most("requests", "durableObjectsInvocationsAdaptiveGroups"),
  }
}

/** Milliseconds that 99 in 100 requests to this site stay within. */
async function computingTime(worker: string): Promise<number | null> {
  const [week] = await requestsOf(worker, "quantiles { cpuTimeP99 }")
  // Cloudflare answers in microseconds.
  return week ? week.quantiles.cpuTimeP99 / 1000 : null
}

/** Too much computing time or memory, which Cloudflare names in several ways. */
async function stoppedRequests(worker: string): Promise<number> {
  const fields = "sum { requests } dimensions { status }"
  return (await requestsOf(worker, fields))
    .filter(({ dimensions }) => dimensions.status.startsWith("exceeded"))
    .reduce((total, { sum }) => total + sum.requests, 0)
}

readUsage().catch((error: unknown) => {
  console.error("The use could not be read.", { name: (error as Error).name })
  process.exitCode = 1
})

// Temporary: totals only, removed before merging.
const w = (from: string, to: string) =>
  `limit: 100, filter: { scriptName: "admin-test", datetime_geq: "${from}", datetime_leq: "${to}" }`
const asks: Record<string, string> = {
  before: `workersInvocationsAdaptive(${w("2026-12-28T09:26:00Z", "2026-12-29T09:25:00Z")}) { sum { requests } quantiles { cpuTimeP50 cpuTimeP99 wallTimeP50 } dimensions { status } }`,
  after: `workersInvocationsAdaptive(${w("2026-12-29T09:26:00Z", "2026-12-29T23:00:00Z")}) { sum { requests } quantiles { cpuTimeP50 cpuTimeP99 wallTimeP50 } dimensions { status } }`,
  objects: `durableObjectsInvocationsAdaptiveGroups(limit: 100, filter: { scriptName: "admin-test", datetime_geq: "2026-12-29T09:26:00Z", datetime_leq: "2026-12-29T23:00:00Z" }) { sum { requests errors } quantiles { wallTimeP50 wallTimeP99 } dimensions { status } }`,
  running: `durableObjectsPeriodicGroups(limit: 100, filter: { datetimeHour_geq: "2026-12-29T09:00:00Z", datetimeHour_leq: "2026-12-29T23:00:00Z" }) { sum { cpuTime duration activeTime exceededCpuErrors } dimensions { datetimeHour } }`,
}
for (const [name, ask] of Object.entries(asks)) {
  try {
    console.log("TEMP", name, JSON.stringify(await lastWeek<unknown>(ask)))
  } catch (error) {
    console.log("TEMP", name, (error as Error).message)
  }
}
