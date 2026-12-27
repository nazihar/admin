import type { Role } from "./access"

export const roles = ["hr", "it", "admin"] as const satisfies readonly Role[]

export const loginStates = ["active", "invited", "disabled", "none"] as const
export type LoginState = (typeof loginStates)[number]

/** Someone who did something. An admin who is not an employee has no ID. */
export type UserName = { name: string; code: string | null }

/** Someone who has a login, or an employee who could get one. */
export type UserEntry = {
  /** The employee's ID, or the login's for an admin who is not an employee. */
  id: string
  /** The employee's name, or the email if they are not an employee. */
  name: string
  /** What they sign in with. */
  email: string
  /** On their record. HR can change it there without changing the login. */
  companyEmail: string | null
  code: string | null
  login: LoginState
  roles: Role[]
  /** Nobody can change their own login or roles. */
  isMe: boolean
}
