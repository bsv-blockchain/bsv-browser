/**
 * Asking again before secrets (desktop's services/reauth.ts, after 1Password's and Bitwarden's
 * "re-prompt"): showing the recovery phrase or key, creating backup shares, printing the
 * emergency kit and removing the wallet first ask for Face ID, Touch ID or the phone's passcode.
 *
 * Once confirmed, the app doesn't ask again for five minutes. That moment lives only in memory
 * (never stored), and locking forgets it (securityStore.lock / endSession), so whoever picks up
 * the phone after it locked is asked again.
 *
 * With nothing to check on this phone (no passcode set), nothing is asked: there is no way to
 * confirm it's you, and a secret must never be stuck behind a prompt that cannot pass.
 *
 * Pure apart from the default clock, so the timing is tested directly (__tests__/reauth.test.ts).
 */

/** How long a confirmation lasts. */
export const REAUTH_WINDOW_MS = 5 * 60_000

/** Whether a confirmation at `confirmedAt` still covers `now` (a clock set back doesn't count). */
export function isReauthFresh(confirmedAt: number | null, now: number, windowMs = REAUTH_WINDOW_MS): boolean {
  if (confirmedAt === null || !Number.isFinite(confirmedAt)) return false
  const age = now - confirmedAt
  return age >= 0 && age < windowMs
}

export interface ReauthMemory {
  /** the person just confirmed it's them */
  confirm(): void
  /** within five minutes of the last confirmation */
  isFresh(): boolean
  /** forget it (on lock) */
  clear(): void
}

export function createReauthMemory(now: () => number = Date.now, windowMs = REAUTH_WINDOW_MS): ReauthMemory {
  let confirmedAt: number | null = null
  return {
    confirm: () => {
      confirmedAt = now()
    },
    isFresh: () => isReauthFresh(confirmedAt, now(), windowMs),
    clear: () => {
      confirmedAt = null
    }
  }
}

/** The app's one memory of the last confirmation. */
export const reauthMemory = createReauthMemory()

export interface ReauthDeps {
  memory: ReauthMemory
  /** is there a passcode, Face ID or Touch ID to check with? */
  available: () => Promise<boolean>
  /** the system prompt; true when it passed */
  authenticate: (prompt: string) => Promise<boolean>
}

/**
 * Confirm it's you before a secret: straight on within five minutes of the last confirmation
 * or with nothing to check on this phone, otherwise the system prompt (which, passed, starts a
 * new five minutes).
 */
export async function reauthenticate(prompt: string, deps: ReauthDeps): Promise<boolean> {
  if (deps.memory.isFresh()) return true
  if (!(await deps.available())) return true
  const ok = await deps.authenticate(prompt)
  if (ok) deps.memory.confirm()
  return ok
}
