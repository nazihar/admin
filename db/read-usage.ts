import { gte, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { Client } from "pg"

import { freeLimits, shareUsed, usageLevels } from "../shared/limits"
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
    await read("Cloudflare's computing time", async () => {
      for (const fields of [
        "sum { requests errors } quantiles { cpuTimeP50 cpuTimeP75 cpuTimeP90 cpuTimeP99 cpuTimeP999 } dimensions { status }",
        "sum { requests errors } quantiles { cpuTimeP50 cpuTimeP90 cpuTimeP99 wallTimeP50 } dimensions { date status }",
        "sum { requests } quantiles { cpuTimeP50 cpuTimeP99 } dimensions { datetimeHour }",
      ])
        await lastWeek(fields, env("WORKER")).then(
          (rows) =>
            rows.forEach((row) => console.log("CPU", JSON.stringify(row))),
          (error: unknown) => console.log("CPU", String(error))
        )
      const time = await computingTime(env("WORKER"))
      // Nobody used a new site yet.
      if (time !== null) readings.cloudflare_time = time
    })

    for (const [name, used] of Object.entries(readings)) {
      const share = shareUsed(name as LimitName, used)
      const level = share >= usageLevels.warn ? "::warning::" : ""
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
  dimensions: { date: string }
  quantiles: { cpuTimeP99: number }
}

/** What Cloudflare counted in the last week. */
async function lastWeek(fields: string, worker?: string) {
  const day = (daysAgo: number) =>
    new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
  const { data, errors } = (await answerOf(
    "https://api.cloudflare.com/client/v4/graphql",
    env("CLOUDFLARE_API_TOKEN"),
    {
      query: `query ($account: string!, $filter: AccountWorkersInvocationsAdaptiveFilter_InputObject!) {
        viewer { accounts(filter: { accountTag: $account }) {
          workersInvocationsAdaptive(limit: 100, filter: $filter) { ${fields} }
        } }
      }`,
      variables: {
        account: env("CLOUDFLARE_ACCOUNT_ID"),
        filter: {
          date_geq: day(6),
          date_leq: day(0),
          ...(worker && { scriptName: worker }),
        },
      },
    }
  )) as {
    data?: {
      viewer: { accounts: { workersInvocationsAdaptive: Invocations[] }[] }
    }
    errors?: { message: string }[]
  }
  if (!data || errors?.length) {
    const account = env("CLOUDFLARE_ACCOUNT_ID")
    throw new Error(errors?.[0]?.message.replaceAll(account, "") ?? "no answer")
  }
  return data.viewer.accounts.flatMap((one) => one.workersInvocationsAdaptive)
}

/** The most requests on one day, for the whole account. */
async function busiestDay(): Promise<number> {
  const days = new Map<string, number>()
  const rows = await lastWeek("sum { requests } dimensions { date }")
  for (const { sum, dimensions } of rows) {
    const requests = days.get(dimensions.date) ?? 0
    days.set(dimensions.date, requests + sum.requests)
  }
  return Math.max(0, ...days.values())
}

/** Milliseconds that 99 in 100 requests to this site stay within. */
async function computingTime(worker: string): Promise<number | null> {
  const [week] = await lastWeek("quantiles { cpuTimeP99 }", worker)
  // Cloudflare answers in microseconds.
  return week ? week.quantiles.cpuTimeP99 / 1000 : null
}

readUsage().catch((error: unknown) => {
  console.error("The use could not be read.", { name: (error as Error).name })
  process.exitCode = 1
})
