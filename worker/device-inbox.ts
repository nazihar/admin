import { DurableObject } from "cloudflare:workers"

import type {
  AttendanceDevice,
  DeviceConnection,
} from "../shared/attendance-device"
import { readPunches } from "../shared/punch-file"
import { officeTime, officeToday } from "../shared/today"
import type { OpenDatabase } from "./database"
import {
  deviceSettings,
  type DeviceAnswer,
  type DeviceCall,
} from "./device-calls"
import { moveWaiting, type WaitingPunches } from "./waiting-punches"

const minute = 60 * 1000
/** So that the database wakes up at most a few times a day for this. */
const untilMoved = 4 * 60 * minute
const untilNextTry = 60 * minute

/**
 * Keeps what the attendance device sends until it is copied to the database.
 * One small store at Cloudflare, so the database can sleep. Each part a device
 * sends is one row, because the free plan counts written rows.
 */
export abstract class DeviceInbox extends DurableObject<Env> {
  protected abstract openDatabase(): Promise<OpenDatabase>

  private readonly sql = this.ctx.storage.sql

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.storage.sql.exec(`
      create table if not exists settings (
        name text primary key, value text not null
      ) without rowid;
      create table if not exists devices (
        serial text primary key,
        seenAt text not null,
        punchedAt text,
        problemAt text,
        stamp text
      ) without rowid;
      create table if not exists waiting (
        id integer primary key autoincrement, punches text not null
      );
    `)
  }

  private read(name: "key" | "refusedAt"): string | null {
    const [row] = this.sql
      .exec<{ value: string }>(
        "select value from settings where name = ?",
        name
      )
      .toArray()
    return row?.value ?? null
  }

  private write(name: "key" | "refusedAt", value: string) {
    this.sql.exec(
      "insert or replace into settings (name, value) values (?, ?)",
      name,
      value
    )
  }

  async receive(call: DeviceCall): Promise<DeviceAnswer> {
    const now = new Date()
    const key = this.read("key")
    if (!key || call.key !== key) {
      const last = this.read("refusedAt")
      if (!last || now.getTime() - Date.parse(last) > minute) {
        this.write("refusedAt", now.toISOString())
      }
      return { status: 403, text: "Forbidden" }
    }

    const { serial } = call
    const stamp = this.noteCall(serial, now)
    if (call.kind === "settings") {
      return { status: 200, text: deviceSettings(serial, stamp ?? "0") }
    }
    if (call.kind === "other") return { status: 200, text: "OK" }

    const { punches, unreadable } = readPunches(call.body, officeToday(now))
    // Kept as the device wrote it, but HR should look at the device's clock.
    const latest = officeTime(new Date(now.getTime() + 5 * minute))
    const hasProblem = unreadable > 0 || punches.some(([, at]) => at > latest)
    if (punches.length > 0) {
      this.sql.exec(
        "insert into waiting (punches) values (?)",
        JSON.stringify(punches)
      )
      if ((await this.ctx.storage.getAlarm()) === null) {
        await this.ctx.storage.setAlarm(now.getTime() + untilMoved)
      }
    }
    this.sql.exec(
      `update devices set
        punchedAt = coalesce(?, punchedAt),
        problemAt = coalesce(?, problemAt),
        stamp = coalesce(?, stamp)
      where serial = ?`,
      punches.length > 0 ? now.toISOString() : null,
      hasProblem ? now.toISOString() : null,
      call.stamp,
      serial
    )
    // Only this answer lets the device forget that it still has to send them.
    return { status: 200, text: `OK: ${punches.length + unreadable}` }
  }

  /** Written every few minutes only. Answers where the device's list was. */
  private noteCall(serial: string, now: Date): string | null {
    const [device] = this.sql
      .exec<{ seenAt: string; stamp: string | null }>(
        "select seenAt, stamp from devices where serial = ?",
        serial
      )
      .toArray()
    if (!device || now.getTime() - Date.parse(device.seenAt) > 5 * minute) {
      this.sql.exec(
        `insert into devices (serial, seenAt) values (?, ?)
        on conflict (serial) do update set seenAt = excluded.seenAt`,
        serial,
        now.toISOString()
      )
    }
    return device?.stamp ?? null
  }

  connection(): DeviceConnection {
    return {
      key: this.read("key"),
      refusedAt: this.read("refusedAt"),
      devices: this.sql
        .exec<AttendanceDevice>(
          `select serial, seenAt, punchedAt, problemAt from devices
          order by seenAt desc`
        )
        .toArray(),
    }
  }

  /**
   * The old address stops working at once. Does nothing if someone else was
   * first, so that a page from before can't cut off a connected device.
   */
  replaceKey(old: string | null): boolean {
    if (this.read("key") !== old) return false
    // Digits only, because the device may have nothing but number keys.
    const digits = crypto.getRandomValues(new Uint32Array(12))
    this.write("key", Array.from(digits, (digit) => digit % 10).join(""))
    this.sql.exec("delete from devices")
    this.sql.exec("delete from settings where name = 'refusedAt'")
    return true
  }

  /** The oldest first, and not more than a request can handle at once. */
  waiting(): WaitingPunches[] {
    const parts: WaitingPunches[] = []
    let length = 0
    for (const part of this.sql.exec<WaitingPunches>(
      "select id, punches from waiting order by id limit 500"
    )) {
      parts.push(part)
      length += part.punches.length
      // About 1,500 punches.
      if (length >= 50_000) break
    }
    return parts
  }

  /** Everything up to this one was copied. */
  forget(lastId: number): void {
    this.sql.exec("delete from waiting where id <= ?", lastId)
  }

  /** The next time the device asks for its settings, it starts from the first. */
  sendAgain(): void {
    this.sql.exec("update devices set stamp = null")
  }

  /** Copies what waits when nobody opened a page that did. */
  async alarm(): Promise<void> {
    if (this.waiting().length === 0) return
    let wait = minute
    try {
      const { db, close } = await this.openDatabase()
      try {
        if (await moveWaiting(this, db, 10)) return
      } finally {
        await close()
      }
    } catch (error) {
      console.error("Punches could not be copied", {
        name: (error as Error).name,
      })
      wait = untilNextTry
    }
    await this.ctx.storage.setAlarm(Date.now() + wait)
  }
}
