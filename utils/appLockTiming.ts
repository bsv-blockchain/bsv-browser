// utils/appLockTiming.ts
/**
 * Settings → Security → Lock after. Pure timing rules for the app lock, kept
 * free of React Native imports so they can be unit-tested on their own.
 */

export type AppLockTimeout = 'immediately' | '1m' | '5m' | '15m'

export const APP_LOCK_TIMEOUTS: AppLockTimeout[] = ['immediately', '1m', '5m', '15m']

export const APP_LOCK_TIMEOUT_MS: Record<AppLockTimeout, number> = {
  immediately: 0,
  '1m': 60 * 1000,
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000
}

export function isAppLockTimeout(value: unknown): value is AppLockTimeout {
  return typeof value === 'string' && (APP_LOCK_TIMEOUTS as string[]).includes(value)
}

/**
 * Should the app lock when it comes back to the foreground?
 *
 * `backgroundedAt` is when the app went to the background (ms since epoch), or
 * null if it never did since the last check. Only time spent in the background
 * counts: the 'inactive' state (Control Centre, the Face ID prompt itself) is
 * never passed in here.
 *
 * If the clock went backwards while away (the person changed the time), lock:
 * failing closed is the safe answer when the elapsed time can't be trusted.
 */
export function shouldLockOnResume(backgroundedAt: number | null, now: number, timeout: AppLockTimeout): boolean {
  if (backgroundedAt == null || !Number.isFinite(backgroundedAt)) return false
  const elapsed = now - backgroundedAt
  if (elapsed < 0) return true
  const limit = APP_LOCK_TIMEOUT_MS[timeout] ?? APP_LOCK_TIMEOUT_MS['1m']
  return elapsed >= limit
}
