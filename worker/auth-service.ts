/** Someone the sign-in service has confirmed. That alone gives no access. */
export type Identity = {
  id: string
  signedInAt: Date
}

export type SignedIn = Identity & {
  email: string
  /** They have proved that the email address is theirs. */
  emailVerified: boolean
}

/** What the tool needs from a sign-in service. Neon is behind it today. */
export type AuthService = {
  /** Makes an account nobody knows the password of. Fine if there is one. */
  createAccount: (email: string, name: string) => Promise<void>
  /** Emails a code that lets its owner set a password. */
  sendCode: (email: string) => Promise<void>
  /** Answers false if the code is wrong or too old. */
  setPassword: (
    email: string,
    code: string,
    password: string
  ) => Promise<boolean>
  signIn: (
    email: string,
    password: string
  ) => Promise<{ token: string; person: SignedIn } | null>
  find: (token: string) => Promise<Identity | null>
  signOut: (token: string) => Promise<void>
  /** Ends every other session of the same person. */
  signOutElsewhere: (token: string) => Promise<void>
}
